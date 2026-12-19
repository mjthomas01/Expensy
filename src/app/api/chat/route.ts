import { NextResponse, type NextRequest } from "next/server";
import { FunctionCallingConfigMode, GoogleGenAI, type Content } from "@google/genai";
import { z } from "zod";
import type {
  ChatBalanceSnapshot,
  ChatReceiptData,
} from "@/components/chat/LoggedExpenseReceiptCard";
import {
  buildChatSystemInstruction,
  EXPENSY_CHAT_TOOL_DECLARATIONS,
  isMonthlySummaryRequest,
  MONTHLY_SUMMARY_REFUSAL_TEXT,
  validatePaidForMeInput,
  validatePetrolSplitInput,
  validateSalaryOrTransferInput,
  validateStandardOrSplitExpenseInput,
  type ChatPetrolContextItem,
} from "@/lib/chat/tools";
import { getDublinToday, getMonthKey } from "@/lib/dates";
import { formatCents, sumCents } from "@/lib/money";
import { fetchDerivedAccounts } from "@/lib/queries/accounts";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { resolveOrCreatePerson } from "@/lib/supabase/people";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AccountId,
  Category,
  CurrencyCode,
  Person,
  UpsertExpenseResult,
  UpsertPetrolSplitResult,
  UpsertSalaryResult,
  UpsertTransferResult,
} from "@/types/database";

export const dynamic = "force-dynamic";

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, "Enter a message.").max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(1500),
      }),
    )
    .max(12)
    .optional(),
});

function formatBalancesSnapshot(
  derived: Awaited<ReturnType<typeof fetchDerivedAccounts>>,
): ChatBalanceSnapshot[] {
  return derived.accounts.map((item) => ({
    accountId: item.account.id,
    name: item.account.name,
    isInitialized: item.account.is_initialized,
    balanceCents: item.balance_cents,
  }));
}

function accountDisplayName(accountId: AccountId): string {
  return accountId === "aib" ? "AIB" : "Revolut";
}

async function loadRecentPetrolContext(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
  categories: readonly Category[],
): Promise<ChatPetrolContextItem[]> {
  const petrolCategory = categories.find((c) => c.slug === "petrol");
  if (!petrolCategory) {
    return [];
  }

  const { data: petrolRows } = await supabase
    .from("expenses")
    .select("id, date, total_amount_cents, user_share_cents, account_id, note")
    .eq("user_id", userId)
    .eq("category_id", petrolCategory.id)
    .eq("entry_type", "standard")
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(12);

  const expenses = (petrolRows ?? []) as Array<{
    id: string;
    date: string;
    total_amount_cents: number | string;
    user_share_cents: number | string;
    account_id: AccountId | null;
    note: string | null;
  }>;

  if (expenses.length === 0) {
    return [];
  }

  const ids = expenses.map((e) => e.id);
  const { data: splitDebtRows } = await supabase
    .from("debt_items")
    .select("linked_expense_id, original_amount_cents")
    .eq("user_id", userId)
    .eq("source_type", "petrol_split")
    .in("linked_expense_id", ids);

  const splitSumByExpense = new Map<string, number[]>();
  for (const row of (splitDebtRows ?? []) as Array<{
    linked_expense_id: string | null;
    original_amount_cents: number | string;
  }>) {
    if (!row.linked_expense_id) {
      continue;
    }
    const bucket = splitSumByExpense.get(row.linked_expense_id);
    if (bucket) {
      bucket.push(Number(row.original_amount_cents));
    } else {
      splitSumByExpense.set(row.linked_expense_id, [
        Number(row.original_amount_cents),
      ]);
    }
  }

  return expenses.map((exp) => {
    const totalAmountCents = Number(exp.total_amount_cents);
    const userShareCents = Number(exp.user_share_cents);
    const alreadySplitCents = sumCents(splitSumByExpense.get(exp.id) ?? []);
    return {
      id: exp.id,
      date: exp.date,
      totalAmountCents,
      userShareCents,
      availableToSplitCents: Math.max(0, totalAmountCents - alreadySplitCents),
      accountId: exp.account_id,
      note: exp.note,
    };
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsedBody = chatRequestSchema.safeParse(bodyJson);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message ?? "Invalid message." },
      { status: 400 },
    );
  }

  const { message, history = [] } = parsedBody.data;

  // Hard deterministic refusal — never send monthly summaries via chat.
  if (isMonthlySummaryRequest(message)) {
    return NextResponse.json({
      role: "assistant",
      text: MONTHLY_SUMMARY_REFUSAL_TEXT,
      receipt: null,
      summaryRedirect: true,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not configured yet on the server. Add it to your environment variables to enable AI chat logging.",
      },
      { status: 503 },
    );
  }

  const todayDublin = getDublinToday();

  const [settingsResult, categoriesResult, peopleResult, derivedAccounts] =
    await Promise.all([
      supabase
        .from("user_settings")
        .select("currency_code")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("categories")
        .select(
          "id, user_id, slug, name, planned_amount_cents, sort_order, is_system_default, first_log_plan_prompt_pending, created_at",
        )
        .eq("user_id", user.id)
        .order("sort_order", { ascending: true }),
      supabase
        .from("people")
        .select("id, user_id, name, created_at")
        .eq("user_id", user.id)
        .order("name", { ascending: true }),
      fetchDerivedAccounts(supabase, user.id),
    ]);

  const currencyCode =
    (settingsResult.data?.currency_code as CurrencyCode | undefined) ?? "EUR";
  const categories = (categoriesResult.data ?? []).map((cat) => ({
    ...(cat as Category),
    planned_amount_cents: Number(cat.planned_amount_cents),
  }));
  const people = (peopleResult.data ?? []) as Person[];
  const recentPetrolExpenses = await loadRecentPetrolContext(
    supabase,
    user.id,
    categories,
  );

  const systemInstruction = buildChatSystemInstruction({
    todayDublin,
    currencyCode,
    categories,
    people,
    balances: formatBalancesSnapshot(derivedAccounts),
    recentPetrolExpenses,
  });

  const contents: Content[] = [
    ...history.map((turn) => ({
      role: turn.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: turn.text }],
    })),
    {
      role: "user" as const,
      parts: [{ text: message }],
    },
  ];

  const ai = new GoogleGenAI({ apiKey });

  let response;
  try {
    response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents,
      config: {
        systemInstruction,
        temperature: 0.1,
        tools: [{ functionDeclarations: EXPENSY_CHAT_TOOL_DECLARATIONS }],
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingConfigMode.AUTO,
          },
        },
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gemini API request failed.";
    return NextResponse.json(
      { error: `Assistant temporarily unavailable: ${msg}` },
      { status: 502 },
    );
  }

  const functionCall = response.functionCalls?.[0];
  if (!functionCall || !functionCall.name) {
    const replyText =
      response.text?.trim() ||
      "Could you clarify the amount, category, and whether you paid from AIB or Revolut?";
    return NextResponse.json({
      role: "assistant",
      text: replyText,
      receipt: null,
    });
  }

  const args = (functionCall.args ?? {}) as Record<string, unknown>;
  const knownPeopleMutable = [...people];

  // -------------------------------------------------------------------------
  // 1. log_standard_or_split_expense -> rpc_upsert_expense
  // -------------------------------------------------------------------------
  if (functionCall.name === "log_standard_or_split_expense") {
    const validated = validateStandardOrSplitExpenseInput(args, categories);
    if (!validated.ok) {
      return NextResponse.json({
        role: "assistant",
        text: validated.message,
        receipt: null,
      });
    }

    const input = validated.data;
    const splitPayload: Array<{ person_id: string; amount_cents: number }> = [];
    for (const share of input.splits) {
      const resolved = await resolveOrCreatePerson(
        supabase,
        user.id,
        { mode: "new", name: share.personName },
        knownPeopleMutable,
      );
      if (!resolved.person) {
        return NextResponse.json({
          role: "assistant",
          text: resolved.error ?? `Could not save ${share.personName}.`,
          receipt: null,
        });
      }
      if (!knownPeopleMutable.some((p) => p.id === resolved.person!.id)) {
        knownPeopleMutable.push(resolved.person);
      }
      splitPayload.push({
        person_id: resolved.person.id,
        amount_cents: share.amountCents,
      });
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "rpc_upsert_expense",
      {
        p_entry_type: input.entryType,
        p_category_id: input.categoryId,
        p_date: input.date,
        p_total_amount_cents: input.totalAmountCents,
        p_user_share_cents: input.userShareCents,
        p_expense_id: null,
        p_account_id: input.accountId,
        p_paid_by_person_id: null,
        p_split_mode: input.splitMode,
        p_personal_amount_cents: input.personalAmountCents,
        p_common_amount_cents: input.commonAmountCents,
        p_note: input.note,
        p_splits: input.entryType === "split" ? splitPayload : null,
      },
    );

    if (rpcError || !rpcData) {
      return NextResponse.json({
        role: "assistant",
        text: mapSupabaseError(rpcError, "Could not save this expense.").message,
        receipt: null,
      });
    }

    const result = rpcData as UpsertExpenseResult;
    const freshBalances = await fetchDerivedAccounts(supabase, user.id);
    const monthKey = getMonthKey(input.date);

    const details = input.splits.map(
      (s) => `${s.personName} owes you ${formatCents(s.amountCents, currencyCode)}`,
    );

    const receipt: ChatReceiptData = {
      entityType: "expense",
      id: result.expense_id,
      monthKey,
      editHref: `/?month=${monthKey}&editExpense=${result.expense_id}`,
      badgeLabel: input.entryType === "split" ? "Split expense" : "Expense logged",
      title: input.categoryName,
      date: input.date,
      totalAmountCents: input.totalAmountCents,
      userShareCents: input.userShareCents,
      accountLabel: accountDisplayName(input.accountId),
      note: input.note,
      details,
      firstLogPlanPrompt: result.trigger_first_log_plan_prompt
        ? {
            categoryName: input.categoryName,
            newPlanTotalCents:
              result.new_plan_total_if_adopted_cents ?? input.userShareCents,
          }
        : null,
      balances: formatBalancesSnapshot(freshBalances),
    };

    const replyText =
      input.entryType === "split"
        ? `Logged ${formatCents(input.totalAmountCents, currencyCode)} ${input.categoryName} from ${accountDisplayName(input.accountId)} (your share: ${formatCents(input.userShareCents, currencyCode)}).`
        : `Logged ${formatCents(input.totalAmountCents, currencyCode)} ${input.categoryName} from ${accountDisplayName(input.accountId)}.`;

    return NextResponse.json({ role: "assistant", text: replyText, receipt });
  }

  // -------------------------------------------------------------------------
  // 2. log_petrol_split -> rpc_upsert_petrol_split (zero account movement)
  // -------------------------------------------------------------------------
  if (functionCall.name === "log_petrol_split") {
    const validated = validatePetrolSplitInput(
      args,
      recentPetrolExpenses,
      currencyCode,
    );
    if (!validated.ok) {
      return NextResponse.json({
        role: "assistant",
        text: validated.message,
        receipt: null,
      });
    }

    const input = validated.data;
    const splitPayload: Array<{ person_id: string; amount_cents: number }> = [];
    for (const share of input.shares) {
      const resolved = await resolveOrCreatePerson(
        supabase,
        user.id,
        { mode: "new", name: share.personName },
        knownPeopleMutable,
      );
      if (!resolved.person) {
        return NextResponse.json({
          role: "assistant",
          text: resolved.error ?? `Could not save ${share.personName}.`,
          receipt: null,
        });
      }
      if (!knownPeopleMutable.some((p) => p.id === resolved.person!.id)) {
        knownPeopleMutable.push(resolved.person);
      }
      splitPayload.push({
        person_id: resolved.person.id,
        amount_cents: share.amountCents,
      });
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "rpc_upsert_petrol_split",
      {
        p_petrol_expense_id: input.petrolExpenseId,
        p_date: input.date,
        p_splits: splitPayload,
        p_petrol_split_id: null,
        p_note: input.note,
      },
    );

    if (rpcError || !rpcData) {
      return NextResponse.json({
        role: "assistant",
        text: mapSupabaseError(rpcError, "Could not save this petrol split.")
          .message,
        receipt: null,
      });
    }

    const result = rpcData as UpsertPetrolSplitResult;
    const freshBalances = await fetchDerivedAccounts(supabase, user.id);
    const petrolMonthKey = getMonthKey(input.petrolExpenseDate);

    const receipt: ChatReceiptData = {
      entityType: "petrol_split",
      id: result.petrol_split_id,
      monthKey: petrolMonthKey,
      editHref: `/?month=${petrolMonthKey}&editPetrolSplit=${result.petrol_split_id}`,
      badgeLabel: "Petrol split",
      title: `Linked to ${input.petrolExpenseDate} fill-up`,
      date: input.date,
      totalAmountCents: result.split_total_cents,
      accountLabel: "No account charged",
      note: input.note,
      details: [
        ...input.shares.map(
          (s) => `${s.personName} owes you ${formatCents(s.amountCents, currencyCode)}`,
        ),
        `Fill-up share now: ${formatCents(result.petrol_expense_user_share_cents, currencyCode)} (paid ${formatCents(input.petrolExpenseTotalCents, currencyCode)})`,
      ],
      balances: formatBalancesSnapshot(freshBalances),
    };

    return NextResponse.json({
      role: "assistant",
      text: `Logged petrol split of ${formatCents(result.split_total_cents, currencyCode)} linked to your ${input.petrolExpenseDate} fill-up. AIB and Revolut were not charged again.`,
      receipt,
    });
  }

  // -------------------------------------------------------------------------
  // 3. log_someone_paid_for_me -> rpc_upsert_expense ('paid_for_me')
  // -------------------------------------------------------------------------
  if (functionCall.name === "log_someone_paid_for_me") {
    const validated = validatePaidForMeInput(args, categories);
    if (!validated.ok) {
      return NextResponse.json({
        role: "assistant",
        text: validated.message,
        receipt: null,
      });
    }

    const input = validated.data;
    const resolvedPerson = await resolveOrCreatePerson(
      supabase,
      user.id,
      { mode: "new", name: input.personName },
      knownPeopleMutable,
    );
    if (!resolvedPerson.person) {
      return NextResponse.json({
        role: "assistant",
        text: resolvedPerson.error ?? `Could not save ${input.personName}.`,
        receipt: null,
      });
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "rpc_upsert_expense",
      {
        p_entry_type: "paid_for_me",
        p_category_id: input.categoryId,
        p_date: input.date,
        p_total_amount_cents: input.amountCents,
        p_user_share_cents: input.amountCents,
        p_expense_id: null,
        p_account_id: null,
        p_paid_by_person_id: resolvedPerson.person.id,
        p_split_mode: null,
        p_personal_amount_cents: null,
        p_common_amount_cents: null,
        p_note: input.note,
        p_splits: null,
      },
    );

    if (rpcError || !rpcData) {
      return NextResponse.json({
        role: "assistant",
        text: mapSupabaseError(rpcError, "Could not save this entry.").message,
        receipt: null,
      });
    }

    const result = rpcData as UpsertExpenseResult;
    const freshBalances = await fetchDerivedAccounts(supabase, user.id);
    const monthKey = getMonthKey(input.date);

    const details: string[] = [];
    if (result.cleared_cents > 0) {
      details.push(
        `Cleared ${formatCents(result.cleared_cents, currencyCode)} that ${resolvedPerson.person.name} owed you (FIFO)`,
      );
    }
    if (result.overflow_cents > 0) {
      details.push(
        `Added ${formatCents(result.overflow_cents, currencyCode)} to You owe ${resolvedPerson.person.name}`,
      );
    }

    const receipt: ChatReceiptData = {
      entityType: "expense",
      id: result.expense_id,
      monthKey,
      editHref: `/?month=${monthKey}&editExpense=${result.expense_id}`,
      badgeLabel: "Paid for me",
      title: `${input.categoryName} (paid by ${resolvedPerson.person.name})`,
      date: input.date,
      totalAmountCents: input.amountCents,
      accountLabel: "No account changed",
      note: input.note,
      details,
      firstLogPlanPrompt: result.trigger_first_log_plan_prompt
        ? {
            categoryName: input.categoryName,
            newPlanTotalCents:
              result.new_plan_total_if_adopted_cents ?? input.amountCents,
          }
        : null,
      balances: formatBalancesSnapshot(freshBalances),
    };

    return NextResponse.json({
      role: "assistant",
      text: `Logged ${formatCents(input.amountCents, currencyCode)} ${input.categoryName} paid by ${resolvedPerson.person.name}. Your AIB and Revolut balances did not change.`,
      receipt,
    });
  }

  // -------------------------------------------------------------------------
  // 4. log_salary_or_transfer -> rpc_upsert_salary / rpc_upsert_transfer
  // -------------------------------------------------------------------------
  if (functionCall.name === "log_salary_or_transfer") {
    const validated = validateSalaryOrTransferInput(args);
    if (!validated.ok) {
      return NextResponse.json({
        role: "assistant",
        text: validated.message,
        receipt: null,
      });
    }

    const input = validated.data;
    if (input.action === "salary") {
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "rpc_upsert_salary",
        {
          p_date: input.date,
          p_amount_cents: input.amountCents,
          p_revolut_transfer_cents: input.revolutTransferCents,
          p_salary_id: null,
          p_note: input.note,
        },
      );

      if (rpcError || !rpcData) {
        return NextResponse.json({
          role: "assistant",
          text: mapSupabaseError(rpcError, "Could not save salary entry.")
            .message,
          receipt: null,
        });
      }

      const result = rpcData as UpsertSalaryResult;
      const freshBalances = await fetchDerivedAccounts(supabase, user.id);
      const monthKey = getMonthKey(input.date);

      const details: string[] = [];
      if (result.revolut_transfer_cents > 0) {
        details.push(
          `Moved ${formatCents(result.revolut_transfer_cents, currencyCode)} from AIB to Revolut`,
        );
      }

      const receipt: ChatReceiptData = {
        entityType: "salary",
        id: result.salary_id,
        monthKey,
        editHref: `/?month=${monthKey}&editSalary=${result.salary_id}`,
        badgeLabel: "Salary logged",
        title: "Salary into AIB",
        date: input.date,
        totalAmountCents: input.amountCents,
        accountLabel: "AIB",
        note: input.note,
        details,
        balances: formatBalancesSnapshot(freshBalances),
      };

      return NextResponse.json({
        role: "assistant",
        text: `Logged salary of ${formatCents(input.amountCents, currencyCode)} into AIB.`,
        receipt,
      });
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "rpc_upsert_transfer",
      {
        p_from_account_id: input.fromAccountId,
        p_to_account_id: input.toAccountId,
        p_amount_cents: input.amountCents,
        p_date: input.date,
        p_transfer_id: null,
        p_note: input.note,
      },
    );

    if (rpcError || !rpcData) {
      return NextResponse.json({
        role: "assistant",
        text: mapSupabaseError(rpcError, "Could not save transfer.").message,
        receipt: null,
      });
    }

    const result = rpcData as UpsertTransferResult;
    const freshBalances = await fetchDerivedAccounts(supabase, user.id);
    const monthKey = getMonthKey(input.date);

    const receipt: ChatReceiptData = {
      entityType: "transfer",
      id: result.transfer_id,
      monthKey,
      editHref: `/?month=${monthKey}&editTransfer=${result.transfer_id}`,
      badgeLabel: "Transfer",
      title: `${accountDisplayName(input.fromAccountId)} → ${accountDisplayName(input.toAccountId)}`,
      date: input.date,
      totalAmountCents: input.amountCents,
      accountLabel: `${accountDisplayName(input.fromAccountId)} to ${accountDisplayName(input.toAccountId)}`,
      note: input.note,
      balances: formatBalancesSnapshot(freshBalances),
    };

    return NextResponse.json({
      role: "assistant",
      text: `Transferred ${formatCents(input.amountCents, currencyCode)} from ${accountDisplayName(input.fromAccountId)} to ${accountDisplayName(input.toAccountId)}.`,
      receipt,
    });
  }

  return NextResponse.json({
    role: "assistant",
    text: "I wasn't sure which action to take. Could you rephrase that expense, split, salary, or transfer?",
    receipt: null,
  });
}
