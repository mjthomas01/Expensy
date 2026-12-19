import { daysBetween } from "@/lib/dates";
import { sumCents } from "@/lib/money";
import type {
  DebtDirection,
  DebtItem,
  DebtOffset,
  DebtRepayment,
  Person,
} from "@/types/database";

export interface DebtItemView {
  item: DebtItem;
  personName: string;
  repayments: DebtRepayment[];
  offsets: DebtOffset[];
  repaidCents: number;
  offsetCents: number;
  remainingCents: number;
  daysOutstanding: number;
  isSettled: boolean;
  isRepaidLocked: boolean;
  isOffsetLocked: boolean;
}

export interface PersonDebtSummary {
  person: Person;
  owedToYouCents: number;
  youOweCents: number;
  /** True when the person has unpaid amounts in BOTH directions. */
  hasTwoWay: boolean;
  /** owedToYouCents - youOweCents (positive = they owe Melvin, negative = Melvin owes them). */
  netCents: number;
  owedToYouItems: DebtItemView[];
  youOweItems: DebtItemView[];
  owedToYouUnpaidCount: number;
  youOweUnpaidCount: number;
}

export interface DebtOverview {
  totalOwedToYouCents: number;
  totalYouOweCents: number;
  netOverallCents: number;
  hasAnyTwoWay: boolean;
  personSummaries: PersonDebtSummary[];
}

export function deriveDebtItemViews(
  items: readonly DebtItem[],
  people: readonly Person[],
  repayments: readonly DebtRepayment[],
  offsets: readonly DebtOffset[],
  todayDublin: string,
): DebtItemView[] {
  const personNameById = new Map(people.map((p) => [p.id, p.name]));

  const repaymentsByDebtId = new Map<string, DebtRepayment[]>();
  for (const repayment of repayments) {
    const bucket = repaymentsByDebtId.get(repayment.debt_item_id);
    if (bucket) {
      bucket.push(repayment);
    } else {
      repaymentsByDebtId.set(repayment.debt_item_id, [repayment]);
    }
  }

  const offsetsByDebtId = new Map<string, DebtOffset[]>();
  for (const offset of offsets) {
    const bucket = offsetsByDebtId.get(offset.cleared_debt_item_id);
    if (bucket) {
      bucket.push(offset);
    } else {
      offsetsByDebtId.set(offset.cleared_debt_item_id, [offset]);
    }
  }

  return items.map((item) => {
    const itemRepayments = (repaymentsByDebtId.get(item.id) ?? []).slice().sort(
      (a, b) => b.paid_at.localeCompare(a.paid_at),
    );
    const itemOffsets = offsetsByDebtId.get(item.id) ?? [];

    const repaidCents = sumCents(
      itemRepayments.map((r) => Number(r.amount_cents)),
    );
    const offsetCents = sumCents(
      itemOffsets.map((o) => Number(o.amount_cents)),
    );
    const originalCents = Number(item.original_amount_cents);
    const remainingCents = Math.max(0, originalCents - repaidCents - offsetCents);

    const rawDays = daysBetween(item.date, todayDublin);
    const daysOutstanding = Math.max(0, rawDays);

    return {
      item: {
        ...item,
        original_amount_cents: originalCents,
      },
      personName: personNameById.get(item.person_id) ?? "Unknown",
      repayments: itemRepayments,
      offsets: itemOffsets,
      repaidCents,
      offsetCents,
      remainingCents,
      daysOutstanding,
      isSettled: remainingCents === 0,
      isRepaidLocked: itemRepayments.length > 0,
      isOffsetLocked: itemOffsets.length > 0,
    };
  });
}

export function buildDebtOverview(
  itemViews: readonly DebtItemView[],
  people: readonly Person[],
): DebtOverview {
  const byPerson = new Map<string, { owedToYou: DebtItemView[]; youOwe: DebtItemView[] }>();
  for (const view of itemViews) {
    let bucket = byPerson.get(view.item.person_id);
    if (!bucket) {
      bucket = { owedToYou: [], youOwe: [] };
      byPerson.set(view.item.person_id, bucket);
    }
    if (view.item.direction === "owed_to_you") {
      bucket.owedToYou.push(view);
    } else {
      bucket.youOwe.push(view);
    }
  }

  const personSummaries: PersonDebtSummary[] = [];
  for (const person of people) {
    const bucket = byPerson.get(person.id);
    if (!bucket || (bucket.owedToYou.length === 0 && bucket.youOwe.length === 0)) {
      continue;
    }

    const sortNewestFirst = (a: DebtItemView, b: DebtItemView) => {
      if (a.isSettled !== b.isSettled) {
        return a.isSettled ? 1 : -1;
      }
      if (a.item.date !== b.item.date) {
        return b.item.date.localeCompare(a.item.date);
      }
      return b.item.created_at.localeCompare(a.item.created_at);
    };

    const owedToYouItems = bucket.owedToYou.slice().sort(sortNewestFirst);
    const youOweItems = bucket.youOwe.slice().sort(sortNewestFirst);

    const owedToYouCents = sumCents(
      owedToYouItems.map((v) => v.remainingCents),
    );
    const youOweCents = sumCents(youOweItems.map((v) => v.remainingCents));
    const owedToYouUnpaidCount = owedToYouItems.filter((v) => !v.isSettled).length;
    const youOweUnpaidCount = youOweItems.filter((v) => !v.isSettled).length;
    const hasTwoWay = owedToYouCents > 0 && youOweCents > 0;

    personSummaries.push({
      person,
      owedToYouCents,
      youOweCents,
      hasTwoWay,
      netCents: owedToYouCents - youOweCents,
      owedToYouItems,
      youOweItems,
      owedToYouUnpaidCount,
      youOweUnpaidCount,
    });
  }

  const totalOwedToYouCents = sumCents(
    personSummaries.map((p) => p.owedToYouCents),
  );
  const totalYouOweCents = sumCents(personSummaries.map((p) => p.youOweCents));

  return {
    totalOwedToYouCents,
    totalYouOweCents,
    netOverallCents: totalOwedToYouCents - totalYouOweCents,
    hasAnyTwoWay: personSummaries.some((p) => p.hasTwoWay),
    personSummaries,
  };
}

/**
 * Computes exact remaining cents available to split on a parent Petrol expense,
 * excluding any petrol split currently being edited.
 */
export function getAvailablePetrolSplitCapacity(
  parentTotalCents: number,
  allSplitsForParent: readonly { petrol_split_id: string; total_cents: number }[],
  editingPetrolSplitId?: string | null,
): number {
  const otherSplitsTotal = sumCents(
    allSplitsForParent
      .filter((split) => split.petrol_split_id !== editingPetrolSplitId)
      .map((split) => split.total_cents),
  );
  return Math.max(0, parentTotalCents - otherSplitsTotal);
}

export function formatDebtSourceLabel(
  sourceType: DebtItem["source_type"],
): string {
  switch (sourceType) {
    case "expense_split":
      return "Split";
    case "petrol_split":
      return "Petrol split";
    case "paid_for_me_overflow":
      return "Paid for me extra";
    case "manual":
      return "Manual";
  }
}

export function getRepaymentAccountPromptLabel(direction: DebtDirection): string {
  return direction === "owed_to_you" ? "Paid into" : "Paid from";
}
