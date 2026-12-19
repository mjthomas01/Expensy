import { Type, type FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import { isValidISODate } from "@/lib/dates";
import {
  CURRENCY_SYMBOLS,
  calculateEqualSplit,
  calculatePersonalCommonSplit,
  formatCents,
  parseAmountToCents,
  sumCents,
} from "@/lib/money";
import type {
  AccountId,
  Category,
  CurrencyCode,
  Person,
  SplitMode,
} from "@/types/database";

export interface ChatPetrolContextItem {
  id: string;
  date: string;
  totalAmountCents: number;
  userShareCents: number;
  availableToSplitCents: number;
  accountId: AccountId | null;
  note: string | null;
}

export interface ChatContextSnapshot {
  todayDublin: string;
  currencyCode: CurrencyCode;
  categories: readonly Category[];
  people: readonly Person[];
  balances: readonly {
    accountId: AccountId;
    name: string;
    isInitialized: boolean;
    balanceCents: number;
  }[];
  recentPetrolExpenses: readonly ChatPetrolContextItem[];
}

export const MONTHLY_SUMMARY_REFUSAL_TEXT =
  "Monthly summaries aren't sent in chat — open the Summary tab inside Expensy to view your spending vs. plan, comparison charts, and 6-month trend.";

/**
 * Deterministic pre-check ensuring the chat assistant never generates or sends
 * a monthly summary, while avoiding false positives on normal logging phrases.
 */
export function isMonthlySummaryRequest(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  // Direct logging verbs with currency/numbers should pass through unless explicitly asking for a summary.
  const hasExplicitSummaryPhrase =
    /\bmonthly\s+(summary|report|recap|overview|breakdown|digest|stats?)\b/.test(
      normalized,
    ) ||
    /\b(summary|recap|overview|report|digest)\s+(of|for)\s+(the\s+|this\s+|last\s+|my\s+)?(month|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\b/.test(
      normalized,
    ) ||
    /\b(give|send|show|email|write|share|generate|text)\s+(me\s+)?(a\s+|my\s+|the\s+)?(monthly\s+)?(summary|recap|report)\b/.test(
      normalized,
    ) ||
    /^(summary|monthly summary|month summary|recap|report)\??$/.test(
      normalized,
    );

  return hasExplicitSummaryPhrase;
}

// ---------------------------------------------------------------------------
// Zod validation schemas for exact-cent tool arguments
// ---------------------------------------------------------------------------

const isoDateField = z
  .string()
  .trim()
  .refine((val) => isValidISODate(val), {
    message: "Please provide a valid YYYY-MM-DD date.",
  });

const positiveAmountStringSchema = z
  .string()
  .trim()
  .refine((val) => parseAmountToCents(val) !== null, {
    message: "Amount must be a positive number with at most 2 decimal places.",
  });

const nonNegativeAmountStringSchema = z
  .string()
  .trim()
  .refine((val) => parseAmountToCents(val, { allowZero: true }) !== null, {
    message: "Amount must be zero or positive with at most 2 decimal places.",
  });

const accountIdSchema = z.enum(["aib", "revolut"]);

const personShareInputSchema = z.object({
  person_name: z.string().trim().min(1, "Person name is required.").max(60),
  amount: positiveAmountStringSchema.optional(),
});

export const standardOrSplitExpenseToolSchema = z.object({
  entry_type: z.enum(["standard", "split"]),
  category_name: z.string().trim().min(1, "Category is required."),
  amount: positiveAmountStringSchema,
  date: isoDateField,
  account_id: accountIdSchema,
  note: z.string().trim().max(240).optional(),
  split_mode: z.enum(["custom", "equal", "personal_common"]).optional(),
  personal_amount: nonNegativeAmountStringSchema.optional(),
  common_amount: positiveAmountStringSchema.optional(),
  user_share: nonNegativeAmountStringSchema.optional(),
  participants: z.array(personShareInputSchema).optional(),
});

export const petrolSplitToolSchema = z.object({
  petrol_expense_id: z.string().uuid("Select a valid Petrol expense.").optional(),
  date: isoDateField,
  note: z.string().trim().max(240).optional(),
  shares: z
    .array(
      z.object({
        person_name: z.string().trim().min(1, "Person name is required.").max(60),
        amount: positiveAmountStringSchema,
      }),
    )
    .min(1, "Provide at least one person and amount for the petrol split."),
});

export const paidForMeToolSchema = z.object({
  person_name: z.string().trim().min(1, "Who paid is required.").max(60),
  category_name: z.string().trim().min(1, "Category is required."),
  amount: positiveAmountStringSchema,
  date: isoDateField,
  note: z.string().trim().max(240).optional(),
});

export const salaryOrTransferToolSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("salary"),
    amount: positiveAmountStringSchema,
    date: isoDateField,
    revolut_transfer_amount: nonNegativeAmountStringSchema.optional(),
    note: z.string().trim().max(240).optional(),
  }),
  z.object({
    action: z.literal("transfer"),
    from_account_id: accountIdSchema,
    to_account_id: accountIdSchema,
    amount: positiveAmountStringSchema,
    date: isoDateField,
    note: z.string().trim().max(240).optional(),
  }),
]);

export interface NormalizedExpenseSplitPayload {
  entryType: "standard" | "split";
  categoryId: string;
  categoryName: string;
  date: string;
  accountId: AccountId;
  totalAmountCents: number;
  userShareCents: number;
  splitMode: SplitMode | null;
  personalAmountCents: number | null;
  commonAmountCents: number | null;
  note: string | null;
  splits: { personName: string; amountCents: number }[];
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

function findCategoryByName(
  categories: readonly Category[],
  rawName: string,
): Category | null {
  const target = rawName.trim().toLowerCase();
  if (!target) {
    return null;
  }
  const exact = categories.find(
    (c) => c.name.trim().toLowerCase() === target || c.slug.toLowerCase() === target,
  );
  if (exact) {
    return exact;
  }
  return (
    categories.find(
      (c) =>
        c.name.toLowerCase().includes(target) ||
        target.includes(c.name.toLowerCase()),
    ) ?? null
  );
}

function hasDuplicatePersonNames(names: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const name of names) {
    const key = name.trim().toLowerCase();
    if (seen.has(key)) {
      return true;
    }
    seen.add(key);
  }
  return false;
}

/**
 * Validates and computes exact integer cents for log_standard_or_split_expense.
 */
export function validateStandardOrSplitExpenseInput(
  rawArgs: unknown,
  categories: readonly Category[],
): ValidationResult<NormalizedExpenseSplitPayload> {
  const parsed = standardOrSplitExpenseToolSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Missing or invalid expense details. Please specify amount, category, and account (AIB or Revolut).",
    };
  }

  const input = parsed.data;
  const category = findCategoryByName(categories, input.category_name);
  if (!category) {
    return {
      ok: false,
      message: `I couldn't find category "${input.category_name}". Which existing category should I use?`,
    };
  }

  const totalAmountCents = parseAmountToCents(input.amount);
  if (totalAmountCents === null || totalAmountCents <= 0) {
    return { ok: false, message: "Expense amount must be greater than zero." };
  }

  if (input.entry_type === "standard") {
    return {
      ok: true,
      data: {
        entryType: "standard",
        categoryId: category.id,
        categoryName: category.name,
        date: input.date,
        accountId: input.account_id,
        totalAmountCents,
        userShareCents: totalAmountCents,
        splitMode: null,
        personalAmountCents: null,
        commonAmountCents: null,
        note: input.note?.trim() || null,
        splits: [],
      },
    };
  }

  // entry_type === "split"
  const participants = input.participants ?? [];
  if (participants.length === 0) {
    return {
      ok: false,
      message: "Who are you splitting this expense with, and how should it be divided?",
    };
  }

  const names = participants.map((p) => p.person_name);
  if (hasDuplicatePersonNames(names)) {
    return {
      ok: false,
      message: "Each person can only appear once in a split. Please clarify the amounts.",
    };
  }

  const splitMode: SplitMode = input.split_mode ?? "custom";

  if (splitMode === "equal") {
    const equal = calculateEqualSplit(totalAmountCents, participants.length + 1);
    return {
      ok: true,
      data: {
        entryType: "split",
        categoryId: category.id,
        categoryName: category.name,
        date: input.date,
        accountId: input.account_id,
        totalAmountCents,
        userShareCents: equal.userShareCents,
        splitMode: "equal",
        personalAmountCents: null,
        commonAmountCents: null,
        note: input.note?.trim() || null,
        splits: participants.map((p, idx) => ({
          personName: p.person_name.trim(),
          amountCents: equal.friendSharesCents[idx] ?? equal.baseShareCents,
        })),
      },
    };
  }

  if (splitMode === "personal_common") {
    const personalCents = input.personal_amount
      ? parseAmountToCents(input.personal_amount, { allowZero: true })
      : null;
    const commonCents = input.common_amount
      ? parseAmountToCents(input.common_amount)
      : null;
    if (personalCents === null || commonCents === null) {
      return {
        ok: false,
        message: "For a personal + common split, tell me your personal amount and the shared common amount.",
      };
    }
    if (personalCents + commonCents !== totalAmountCents) {
      return {
        ok: false,
        message: "Personal and common amounts must add up exactly to the total bill.",
      };
    }
    const computed = calculatePersonalCommonSplit(
      totalAmountCents,
      personalCents,
      commonCents,
      participants.length,
    );
    return {
      ok: true,
      data: {
        entryType: "split",
        categoryId: category.id,
        categoryName: category.name,
        date: input.date,
        accountId: input.account_id,
        totalAmountCents,
        userShareCents: computed.userShareCents,
        splitMode: "personal_common",
        personalAmountCents: personalCents,
        commonAmountCents: commonCents,
        note: input.note?.trim() || null,
        splits: participants.map((p, idx) => ({
          personName: p.person_name.trim(),
          amountCents:
            computed.friendSharesCents[idx] ?? computed.commonSplit.baseShareCents,
        })),
      },
    };
  }

  // Custom split
  const splits: { personName: string; amountCents: number }[] = [];
  for (const participant of participants) {
    if (!participant.amount) {
      return {
        ok: false,
        message: `How much does ${participant.person_name} owe for this split?`,
      };
    }
    const amountCents = parseAmountToCents(participant.amount);
    if (amountCents === null || amountCents <= 0) {
      return {
        ok: false,
        message: `Invalid split amount for ${participant.person_name}.`,
      };
    }
    splits.push({ personName: participant.person_name.trim(), amountCents });
  }

  const friendsSumCents = sumCents(splits.map((s) => s.amountCents));
  if (friendsSumCents > totalAmountCents) {
    return {
      ok: false,
      message: "The friends' shares add up to more than the full amount paid. Please double-check the split.",
    };
  }

  const derivedUserShareCents = totalAmountCents - friendsSumCents;
  if (input.user_share !== undefined) {
    const providedUserShare = parseAmountToCents(input.user_share, {
      allowZero: true,
    });
    if (
      providedUserShare !== null &&
      providedUserShare !== derivedUserShareCents
    ) {
      return {
        ok: false,
        message: "Your share plus friends' shares must equal the full amount paid. Please confirm the exact amounts.",
      };
    }
  }

  return {
    ok: true,
    data: {
      entryType: "split",
      categoryId: category.id,
      categoryName: category.name,
      date: input.date,
      accountId: input.account_id,
      totalAmountCents,
      userShareCents: derivedUserShareCents,
      splitMode: "custom",
      personalAmountCents: null,
      commonAmountCents: null,
      note: input.note?.trim() || null,
      splits,
    },
  };
}

export interface NormalizedPetrolSplitPayload {
  petrolExpenseId: string;
  petrolExpenseDate: string;
  petrolExpenseTotalCents: number;
  date: string;
  note: string | null;
  splitTotalCents: number;
  shares: { personName: string; amountCents: number }[];
}

/**
 * Validates a petrol split against a specific Petrol expense (confirmed override).
 * Defaults to the most recent Petrol expense when no petrol_expense_id is given.
 * Never charges AIB or Revolut again.
 */
export function validatePetrolSplitInput(
  rawArgs: unknown,
  recentPetrolExpenses: readonly ChatPetrolContextItem[],
  currencyCode: CurrencyCode,
): ValidationResult<NormalizedPetrolSplitPayload> {
  const parsed = petrolSplitToolSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Please specify who owes what for the petrol split.",
    };
  }

  if (recentPetrolExpenses.length === 0) {
    return {
      ok: false,
      message:
        "No Petrol expense exists yet to attach this split to. Log the full Petrol fill-up first (with AIB or Revolut).",
    };
  }

  const input = parsed.data;
  const target = input.petrol_expense_id
    ? recentPetrolExpenses.find((p) => p.id === input.petrol_expense_id)
    : recentPetrolExpenses[0];

  if (!target) {
    return {
      ok: false,
      message:
        "Which Petrol fill-up should this split deduct from? I couldn't match the requested expense.",
    };
  }

  if (hasDuplicatePersonNames(input.shares.map((s) => s.person_name))) {
    return {
      ok: false,
      message: "Each person can only appear once in a petrol split.",
    };
  }

  const shares: { personName: string; amountCents: number }[] = [];
  for (const share of input.shares) {
    const amountCents = parseAmountToCents(share.amount);
    if (amountCents === null || amountCents <= 0) {
      return {
        ok: false,
        message: `Invalid amount for ${share.person_name}.`,
      };
    }
    shares.push({ personName: share.person_name.trim(), amountCents });
  }

  const splitTotalCents = sumCents(shares.map((s) => s.amountCents));
  if (splitTotalCents > target.availableToSplitCents) {
    return {
      ok: false,
      message: `That split totals ${formatCents(splitTotalCents, currencyCode)}, but only ${formatCents(target.availableToSplitCents, currencyCode)} remains available on the ${target.date} Petrol fill-up.`,
    };
  }

  return {
    ok: true,
    data: {
      petrolExpenseId: target.id,
      petrolExpenseDate: target.date,
      petrolExpenseTotalCents: target.totalAmountCents,
      date: input.date,
      note: input.note?.trim() || null,
      splitTotalCents,
      shares,
    },
  };
}

export interface NormalizedPaidForMePayload {
  personName: string;
  categoryId: string;
  categoryName: string;
  amountCents: number;
  date: string;
  note: string | null;
}

export function validatePaidForMeInput(
  rawArgs: unknown,
  categories: readonly Category[],
): ValidationResult<NormalizedPaidForMePayload> {
  // Reject accidental account_id specification on paid_for_me (zero balance impact).
  if (
    rawArgs &&
    typeof rawArgs === "object" &&
    "account_id" in rawArgs &&
    (rawArgs as { account_id?: unknown }).account_id
  ) {
    return {
      ok: false,
      message:
        "A 'Someone paid for me' entry never changes AIB or Revolut. Please confirm who paid, the category, and the amount.",
    };
  }

  const parsed = paidForMeToolSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Please specify who paid for you, the category, and the amount.",
    };
  }

  const category = findCategoryByName(categories, parsed.data.category_name);
  if (!category) {
    return {
      ok: false,
      message: `I couldn't find category "${parsed.data.category_name}". Which category should I use?`,
    };
  }

  const amountCents = parseAmountToCents(parsed.data.amount);
  if (amountCents === null || amountCents <= 0) {
    return { ok: false, message: "Amount must be greater than zero." };
  }

  return {
    ok: true,
    data: {
      personName: parsed.data.person_name.trim(),
      categoryId: category.id,
      categoryName: category.name,
      amountCents,
      date: parsed.data.date,
      note: parsed.data.note?.trim() || null,
    },
  };
}

export type NormalizedSalaryOrTransferPayload =
  | {
      action: "salary";
      date: string;
      amountCents: number;
      revolutTransferCents: number;
      note: string | null;
    }
  | {
      action: "transfer";
      fromAccountId: AccountId;
      toAccountId: AccountId;
      amountCents: number;
      date: string;
      note: string | null;
    };

export function validateSalaryOrTransferInput(
  rawArgs: unknown,
): ValidationResult<NormalizedSalaryOrTransferPayload> {
  const parsed = salaryOrTransferToolSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Please clarify the salary or transfer amount, date, and accounts.",
    };
  }

  const input = parsed.data;
  if (input.action === "salary") {
    const amountCents = parseAmountToCents(input.amount);
    if (amountCents === null || amountCents <= 0) {
      return { ok: false, message: "Salary amount must be greater than zero." };
    }
    const revolutTransferCents = input.revolut_transfer_amount
      ? parseAmountToCents(input.revolut_transfer_amount, { allowZero: true })
      : 0;
    if (revolutTransferCents === null || revolutTransferCents < 0) {
      return { ok: false, message: "Invalid Revolut move amount." };
    }
    if (revolutTransferCents > amountCents) {
      return {
        ok: false,
        message: "The optional Revolut move cannot exceed your salary amount.",
      };
    }
    return {
      ok: true,
      data: {
        action: "salary",
        date: input.date,
        amountCents,
        revolutTransferCents,
        note: input.note?.trim() || null,
      },
    };
  }

  if (input.from_account_id === input.to_account_id) {
    return {
      ok: false,
      message: "Transfer source and destination accounts must be different (AIB ↔ Revolut).",
    };
  }
  const amountCents = parseAmountToCents(input.amount);
  if (amountCents === null || amountCents <= 0) {
    return { ok: false, message: "Transfer amount must be greater than zero." };
  }

  return {
    ok: true,
    data: {
      action: "transfer",
      fromAccountId: input.from_account_id,
      toAccountId: input.to_account_id,
      amountCents,
      date: input.date,
      note: input.note?.trim() || null,
    },
  };
}

// ---------------------------------------------------------------------------
// Gemini 2.5 Flash function declarations
// ---------------------------------------------------------------------------

export const EXPENSY_CHAT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "log_standard_or_split_expense",
    description:
      "Logs a standard personal expense or a split expense paid by Melvin from AIB or Revolut. Full amount deducts from the chosen account; only Melvin's share counts as spending; friends' shares go to Owed to you. For split expenses, ALWAYS specify split_mode ('equal', 'custom', or 'personal_common').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        entry_type: {
          type: Type.STRING,
          enum: ["standard", "split"],
          description: "'standard' if fully Melvin's expense, 'split' if shared with others at payment time.",
        },
        category_name: {
          type: Type.STRING,
          description: "Exact category name from the provided categories list (Petrol is separate from Transport).",
        },
        amount: {
          type: Type.STRING,
          description: "Exact full amount paid as a decimal string without currency symbol, e.g. '60.00'.",
        },
        date: {
          type: Type.STRING,
          description: "Expense date in YYYY-MM-DD (Europe/Dublin). Default to today if not specified.",
        },
        account_id: {
          type: Type.STRING,
          enum: ["aib", "revolut"],
          description: "Account Melvin paid from. REQUIRED — if the user didn't say AIB or Revolut, ask before calling this tool.",
        },
        note: {
          type: Type.STRING,
          description: "Optional concise description/note.",
        },
        split_mode: {
          type: Type.STRING,
          enum: ["custom", "equal", "personal_common"],
          description: "Required when entry_type='split'.",
        },
        personal_amount: {
          type: Type.STRING,
          description: "Only for split_mode='personal_common': Melvin's personal-only items amount string.",
        },
        common_amount: {
          type: Type.STRING,
          description: "Only for split_mode='personal_common': shared items split equally across Melvin + participants.",
        },
        user_share: {
          type: Type.STRING,
          description: "Optional check for split_mode='custom': Melvin's own share as decimal string.",
        },
        participants: {
          type: Type.ARRAY,
          description: "Friends sharing the bill (required for split). For custom splits, include each friend's amount.",
          items: {
            type: Type.OBJECT,
            properties: {
              person_name: { type: Type.STRING },
              amount: {
                type: Type.STRING,
                description: "Friend's owed amount (required when split_mode='custom').",
              },
            },
            required: ["person_name"],
          },
        },
      },
      required: ["entry_type", "category_name", "amount", "date", "account_id"],
    },
  },
  {
    name: "log_petrol_split",
    description:
      "Logs a petrol split linked to an EXISTING Petrol expense (confirmed override: NEVER charges AIB or Revolut again). Adds each friend's share to Owed to you and deducts the total split from the selected Petrol expense's user share (and its month).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        petrol_expense_id: {
          type: Type.STRING,
          description: "UUID of the specific Petrol expense from the context list (defaults to the most recent Petrol fill-up if user didn't specify an earlier one).",
        },
        date: {
          type: Type.STRING,
          description: "Split entry date YYYY-MM-DD (Europe/Dublin).",
        },
        note: {
          type: Type.STRING,
          description: "Optional note.",
        },
        shares: {
          type: Type.ARRAY,
          description: "Each friend's share owed to Melvin.",
          items: {
            type: Type.OBJECT,
            properties: {
              person_name: { type: Type.STRING },
              amount: {
                type: Type.STRING,
                description: "Exact decimal string without symbol, e.g. '4.00'.",
              },
            },
            required: ["person_name", "amount"],
          },
        },
      },
      required: ["date", "shares"],
    },
  },
  {
    name: "log_someone_paid_for_me",
    description:
      "Logs an expense where someone else paid for Melvin. Counts in full as Melvin's spending, does NOT move AIB or Revolut, clears what that person owes Melvin oldest-first (FIFO), and tracks any remainder in You owe.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        person_name: {
          type: Type.STRING,
          description: "Name of the person who paid for Melvin.",
        },
        category_name: {
          type: Type.STRING,
          description: "Exact category name from the provided categories list.",
        },
        amount: {
          type: Type.STRING,
          description: "Exact decimal string without currency symbol, e.g. '15.00'.",
        },
        date: {
          type: Type.STRING,
          description: "Expense date YYYY-MM-DD (Europe/Dublin).",
        },
        note: {
          type: Type.STRING,
          description: "Optional concise note.",
        },
      },
      required: ["person_name", "category_name", "amount", "date"],
    },
  },
  {
    name: "log_salary_or_transfer",
    description:
      "Logs either a Thursday salary going into AIB (with an optional simultaneous move to Revolut — never assume or require a Revolut move) OR a standalone manual transfer between AIB and Revolut.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: ["salary", "transfer"],
        },
        amount: {
          type: Type.STRING,
          description: "Exact decimal string without currency symbol.",
        },
        date: {
          type: Type.STRING,
          description: "Entry date YYYY-MM-DD (Europe/Dublin).",
        },
        revolut_transfer_amount: {
          type: Type.STRING,
          description: "Optional (salary only): amount moved from AIB to Revolut at the same time.",
        },
        from_account_id: {
          type: Type.STRING,
          enum: ["aib", "revolut"],
          description: "Required for transfer.",
        },
        to_account_id: {
          type: Type.STRING,
          enum: ["aib", "revolut"],
          description: "Required for transfer; must differ from from_account_id.",
        },
        note: {
          type: Type.STRING,
          description: "Optional note.",
        },
      },
      required: ["action", "amount", "date"],
    },
  },
];

export function buildChatSystemInstruction(context: ChatContextSnapshot): string {
  const symbol = CURRENCY_SYMBOLS[context.currencyCode];

  const categoriesList = context.categories
    .map((c) => `- ${c.name} (slug: ${c.slug}, plan: ${formatCents(c.planned_amount_cents, context.currencyCode)})`)
    .join("\n");

  const peopleList =
    context.people.length > 0
      ? context.people.map((p) => `- ${p.name}`).join("\n")
      : "- (none yet)";

  const balancesList = context.balances
    .map((b) =>
      b.isInitialized
        ? `- ${b.name}: ${formatCents(b.balanceCents, context.currencyCode)}`
        : `- ${b.name}: Not set yet`,
    )
    .join("\n");

  const petrolList =
    context.recentPetrolExpenses.length > 0
      ? context.recentPetrolExpenses
          .map(
            (p) =>
              `- id=${p.id} | date=${p.date} | paid=${formatCents(p.totalAmountCents, context.currencyCode)} | current_share=${formatCents(p.userShareCents, context.currencyCode)} | remaining_splittable=${formatCents(p.availableToSplitCents, context.currencyCode)}${p.accountId ? ` | ${p.accountId.toUpperCase()}` : ""}${p.note ? ` | "${p.note}"` : ""}`,
          )
          .join("\n")
      : "- (no Petrol expenses logged yet)";

  return `You are Expensy's in-app assistant for Melvin (single personal user in Ireland, timezone Europe/Dublin).
Your ONLY job is to help Melvin log expenses, splits, petrol splits, "someone paid for me" entries, salaries, and AIB↔Revolut transfers accurately into his live database using the provided tools.

Live Context:
- Today (Europe/Dublin): ${context.todayDublin}
- Display Currency: ${context.currencyCode} (${symbol})
- Current Account Balances:
${balancesList}

Categories (Petrol is strictly separate from Transport):
${categoriesList}

Known People:
${peopleList}

Recent Petrol Expenses (most recent first, for log_petrol_split linking):
${petrolList}

Strict Rules:
1. NEVER generate, calculate, or send a monthly summary, recap, or spending report in chat. If asked, politely direct Melvin to the in-app Summary tab.
2. NEVER invent missing information. If a required detail is missing or ambiguous (for example: missing account AIB vs Revolut on a paid expense, unclear split amounts, or unclear which Petrol fill-up a later split belongs to), ask ONE concise clarifying question before calling any tool.
3. For a standard/split expense paid NOW (like "€60 petrol from AIB, split with John €10 and Ayush €10"), call log_standard_or_split_expense. Full amount comes off AIB/Revolut; friends' shares go to Owed to you.
4. For a LATER petrol split with NO new payment ("split my last petrol fill-up: John €2, Ayush €4"), call log_petrol_split attached to the specific Petrol expense ID (default to the most recent if clearly meant, otherwise ask which date). It NEVER charges AIB or Revolut again.
5. For "Someone paid for me" ("Ayush paid €15 for my groceries"), call log_someone_paid_for_me. It never touches AIB or Revolut and automatically clears what they owe oldest-first (FIFO).
6. For Thursday salary, NEVER suggest or prompt moving money to Revolut unless Melvin explicitly mentions a Revolut transfer amount.
7. Pass ALL amounts as exact decimal strings without currency symbols (e.g., "60.00", "12.50"). Never pass floating-point numbers.
8. When you execute a tool, keep your reply concise (one short sentence). The UI automatically renders a detailed receipt card with updated balances, Edit, and Undo buttons.`;
}
