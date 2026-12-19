import type { CurrencyCode } from "@/types/database";

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  EUR: "€",
  GBP: "£",
  USD: "$",
};

const VALID_AMOUNT_PATTERN = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

export interface ParseAmountOptions {
  allowNegative?: boolean;
  allowZero?: boolean;
}

export interface EqualSplitResult {
  totalCents: number;
  participantCount: number;
  baseShareCents: number;
  remainderCents: number;
  userShareCents: number;
  friendSharesCents: number[];
}

export interface PersonalCommonSplitResult {
  totalCents: number;
  personalCents: number;
  commonCents: number;
  userShareCents: number;
  friendSharesCents: number[];
  commonSplit: EqualSplitResult;
}

export function assertSafeIntegerCents(
  value: number,
  label = "Amount",
): asserts value is number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer in cents.`);
  }
}

/**
 * Parses a decimal currency string (e.g. "35.50", "1,250.5", "-12.00")
 * into exact BIGINT cents with zero floating-point arithmetic.
 * Returns null if the input is invalid or violates options.
 */
export function parseAmountToBigIntCents(
  input: string,
  options: ParseAmountOptions = {},
): bigint | null {
  const { allowNegative = false, allowZero = false } = options;
  const trimmed = input.trim();

  if (trimmed.length === 0 || !VALID_AMOUNT_PATTERN.test(trimmed)) {
    return null;
  }

  const isNegative = trimmed.startsWith("-");
  if (isNegative && !allowNegative) {
    return null;
  }

  const unsigned = (isNegative ? trimmed.slice(1) : trimmed).replaceAll(",", "");
  const dotIndex = unsigned.indexOf(".");

  const wholePart = dotIndex === -1 ? unsigned : unsigned.slice(0, dotIndex);
  const rawFraction = dotIndex === -1 ? "" : unsigned.slice(dotIndex + 1);
  const fractionPart = rawFraction.padEnd(2, "0");

  const absCents = BigInt(wholePart) * 100n + BigInt(fractionPart);
  if (absCents === 0n && !allowZero) {
    return null;
  }

  if (absCents === 0n) {
    return 0n;
  }

  return isNegative ? -absCents : absCents;
}

/**
 * Parses a decimal currency string into an exact safe integer cent number.
 * Returns null if invalid, violates options, or exceeds Number.MAX_SAFE_INTEGER.
 */
export function parseAmountToCents(
  input: string,
  options: ParseAmountOptions = {},
): number | null {
  const cents = parseAmountToBigIntCents(input, options);
  if (cents === null) {
    return null;
  }

  const min = BigInt(Number.MIN_SAFE_INTEGER);
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  if (cents < min || cents > max) {
    return null;
  }

  return Number(cents);
}

export interface FormatCentsOptions {
  showPlus?: boolean;
  showDecimals?: boolean;
}

/**
 * Formats integer or bigint cents into a currency display string using exact
 * integer division and modulo (no floating-point math).
 */
export function formatCents(
  cents: number | bigint,
  currencyCode: CurrencyCode = "EUR",
  options: FormatCentsOptions = {},
): string {
  const { showPlus = false, showDecimals = true } = options;

  let bigintCents: bigint;
  if (typeof cents === "bigint") {
    bigintCents = cents;
  } else {
    assertSafeIntegerCents(cents, "cents");
    bigintCents = BigInt(cents);
  }

  const symbol = CURRENCY_SYMBOLS[currencyCode];
  const isNegative = bigintCents < 0n;
  const absCents = isNegative ? -bigintCents : bigintCents;

  const whole = absCents / 100n;
  const fraction = absCents % 100n;

  const wholeFormatted = whole
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  const prefix = isNegative ? "-" : showPlus && bigintCents > 0n ? "+" : "";

  if (!showDecimals && fraction === 0n) {
    return `${prefix}${symbol}${wholeFormatted}`;
  }

  const fractionFormatted = fraction.toString().padStart(2, "0");
  return `${prefix}${symbol}${wholeFormatted}.${fractionFormatted}`;
}

/**
 * Splits totalCents equally across participantCount (1 = user only, >= 2 = user + friends).
 * Remainder cents are distributed 1 cent at a time starting with the user, then friends
 * in order, guaranteeing userShareCents + sum(friendSharesCents) === totalCents.
 */
export function calculateEqualSplit(
  totalCents: number,
  participantCount: number,
): EqualSplitResult {
  assertSafeIntegerCents(totalCents, "totalCents");
  if (totalCents < 0) {
    throw new RangeError("totalCents must be non-negative.");
  }
  if (!Number.isSafeInteger(participantCount) || participantCount < 1) {
    throw new RangeError("participantCount must be an integer >= 1.");
  }

  const totalBig = BigInt(totalCents);
  const countBig = BigInt(participantCount);
  const baseBig = totalBig / countBig;
  const remainderBig = totalBig % countBig;

  const baseShareCents = Number(baseBig);
  const remainderCents = Number(remainderBig);

  const userShareCents = baseShareCents + (remainderCents > 0 ? 1 : 0);
  const friendCount = participantCount - 1;
  const friendSharesCents: number[] = [];

  for (let i = 0; i < friendCount; i++) {
    const participantIndex = i + 1;
    const extraCent = participantIndex < remainderCents ? 1 : 0;
    friendSharesCents.push(baseShareCents + extraCent);
  }

  return {
    totalCents,
    participantCount,
    baseShareCents,
    remainderCents,
    userShareCents,
    friendSharesCents,
  };
}

/**
 * Personal + common items split helper:
 * - personalCents belongs 100% to the user
 * - commonCents is split equally across user + friendCount friends
 * Validates personalCents + commonCents === totalCents.
 */
export function calculatePersonalCommonSplit(
  totalCents: number,
  personalCents: number,
  commonCents: number,
  friendCount: number,
): PersonalCommonSplitResult {
  assertSafeIntegerCents(totalCents, "totalCents");
  assertSafeIntegerCents(personalCents, "personalCents");
  assertSafeIntegerCents(commonCents, "commonCents");

  if (totalCents < 0 || personalCents < 0 || commonCents < 0) {
    throw new RangeError("Split amounts must be non-negative integers.");
  }
  if (!Number.isSafeInteger(friendCount) || friendCount < 1) {
    throw new RangeError("friendCount must be an integer >= 1.");
  }
  if (personalCents + commonCents !== totalCents) {
    throw new RangeError(
      "personalCents + commonCents must equal totalCents exactly.",
    );
  }

  const commonSplit = calculateEqualSplit(commonCents, friendCount + 1);
  const userShareCents = personalCents + commonSplit.userShareCents;

  return {
    totalCents,
    personalCents,
    commonCents,
    userShareCents,
    friendSharesCents: commonSplit.friendSharesCents,
    commonSplit,
  };
}

/**
 * Sums integer cent values safely without floating-point math.
 */
export function sumCents(values: readonly number[]): number {
  let total = 0n;
  for (const value of values) {
    assertSafeIntegerCents(value, "sum item");
    total += BigInt(value);
  }
  if (total < BigInt(Number.MIN_SAFE_INTEGER) || total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Sum exceeds safe integer range.");
  }
  return Number(total);
}

/**
 * Computes the user's share for a custom split given total paid and friend shares.
 * Returns null if friend shares exceed the total amount paid.
 */
export function calculateCustomSplitUserShare(
  totalCents: number,
  friendSharesCents: readonly number[],
): number | null {
  assertSafeIntegerCents(totalCents, "totalCents");
  if (totalCents < 0) {
    throw new RangeError("totalCents must be non-negative.");
  }
  for (const share of friendSharesCents) {
    assertSafeIntegerCents(share, "friend share");
    if (share < 0) {
      throw new RangeError("Friend shares must be non-negative.");
    }
  }

  const friendsTotal = sumCents(friendSharesCents);
  if (friendsTotal > totalCents) {
    return null;
  }

  return totalCents - friendsTotal;
}

/**
 * Converts integer/bigint cents to a clean decimal input string using exact
 * BigInt arithmetic (no floating-point math).
 * Example: 50000 -> "500", 3550 -> "35.50", -1250 -> "-12.50".
 */
export function centsToInputString(
  cents: number | bigint,
  options: { trimWholeZeros?: boolean } = {},
): string {
  const { trimWholeZeros = true } = options;
  let bigintCents: bigint;
  if (typeof cents === "bigint") {
    bigintCents = cents;
  } else {
    assertSafeIntegerCents(cents, "cents");
    bigintCents = BigInt(cents);
  }

  const isNegative = bigintCents < 0n;
  const absCents = isNegative ? -bigintCents : bigintCents;
  const whole = absCents / 100n;
  const fraction = absCents % 100n;
  const prefix = isNegative ? "-" : "";

  if (trimWholeZeros && fraction === 0n) {
    return `${prefix}${whole.toString()}`;
  }

  return `${prefix}${whole.toString()}.${fraction.toString().padStart(2, "0")}`;
}
