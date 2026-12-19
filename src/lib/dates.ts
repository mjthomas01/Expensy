export const DUBLIN_TIMEZONE = "Europe/Dublin";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_PATTERN = /^(\d{4})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export interface ParsedISODate {
  year: number;
  month: number;
  day: number;
}

export interface DateRange {
  start: string;
  end: string;
}

export interface SameDaysComparisonRange {
  current: DateRange;
  previous: DateRange;
  elapsedDays: number;
  isMonthInProgress: boolean;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function pad4(value: number): string {
  return String(value).padStart(4, "0");
}

export function formatISODate(year: number, month: number, day: number): string {
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

export function formatMonthKey(year: number, month: number): string {
  return `${pad4(year)}-${pad2(month)}`;
}

export function getDaysInYearMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`Invalid year/month: ${year}-${month}`);
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseISODate(dateStr: string): ParsedISODate {
  const match = ISO_DATE_PATTERN.exec(dateStr);
  if (!match) {
    throw new RangeError(`Invalid ISO date string: "${dateStr}"`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) {
    throw new RangeError(`Invalid month in ISO date: "${dateStr}"`);
  }

  const maxDay = getDaysInYearMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new RangeError(`Invalid day in ISO date: "${dateStr}"`);
  }

  return { year, month, day };
}

export function isValidISODate(dateStr: string): boolean {
  try {
    parseISODate(dateStr);
    return true;
  } catch {
    return false;
  }
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const match = MONTH_KEY_PATTERN.exec(monthKey);
  if (!match) {
    throw new RangeError(`Invalid month key: "${monthKey}"`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new RangeError(`Invalid month in month key: "${monthKey}"`);
  }

  return { year, month };
}

/**
 * Returns the current calendar date (YYYY-MM-DD) in Europe/Dublin (DST-aware).
 */
export function getDublinToday(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-IE", {
    timeZone: DUBLIN_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Failed to format current date in Europe/Dublin.");
  }

  return `${year}-${month}-${day}`;
}

/**
 * Returns weekday number (0 = Sunday, 1 = Monday, ..., 4 = Thursday, 6 = Saturday)
 * for an ISO calendar date string.
 */
export function getWeekday(dateStr: string): number {
  const { year, month, day } = parseISODate(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function getDublinWeekday(now: Date = new Date()): number {
  return getWeekday(getDublinToday(now));
}

export function isDublinThursday(now: Date = new Date()): boolean {
  return getDublinWeekday(now) === 4;
}

export function isDublinMonday(now: Date = new Date()): boolean {
  return getDublinWeekday(now) === 1;
}

export function addDays(dateStr: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new RangeError("days must be an integer.");
  }
  const { year, month, day } = parseISODate(dateStr);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return formatISODate(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

/**
 * Exact calendar day difference: toDateStr - fromDateStr.
 * Positive when toDateStr is after fromDateStr.
 */
export function daysBetween(fromDateStr: string, toDateStr: string): number {
  const from = parseISODate(fromDateStr);
  const to = parseISODate(toDateStr);
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / MS_PER_DAY);
}

/**
 * Returns the Thursday on or immediately before the given ISO date.
 */
export function getMostRecentThursdayOnOrBefore(dateStr: string): string {
  const weekday = getWeekday(dateStr);
  const daysSinceThursday = (weekday - 4 + 7) % 7;
  return addDays(dateStr, -daysSinceThursday);
}

export function getMonthKey(dateStr: string): string {
  const { year, month } = parseISODate(dateStr);
  return formatMonthKey(year, month);
}

export function getPreviousMonthKey(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  if (month === 1) {
    return formatMonthKey(year - 1, 12);
  }
  return formatMonthKey(year, month - 1);
}

export function getNextMonthKey(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  if (month === 12) {
    return formatMonthKey(year + 1, 1);
  }
  return formatMonthKey(year, month + 1);
}

export function getDaysInMonth(monthKey: string): number {
  const { year, month } = parseMonthKey(monthKey);
  return getDaysInYearMonth(year, month);
}

export function getMonthDateRange(monthKey: string): DateRange {
  const { year, month } = parseMonthKey(monthKey);
  const lastDay = getDaysInYearMonth(year, month);
  return {
    start: formatISODate(year, month, 1),
    end: formatISODate(year, month, lastDay),
  };
}

/**
 * Returns date windows for the "Same days" vs "Full month" previous-month chart.
 * When monthKey is the current month in progress, compares day 1..today against
 * day 1..min(today.day, daysInPreviousMonth) of the previous month.
 */
export function getSameDaysComparisonRange(
  monthKey: string,
  asOfDateStr: string,
): SameDaysComparisonRange {
  const currentFull = getMonthDateRange(monthKey);
  const prevKey = getPreviousMonthKey(monthKey);
  const prevFull = getMonthDateRange(prevKey);

  const asOfMonthKey = getMonthKey(asOfDateStr);
  if (monthKey !== asOfMonthKey) {
    return {
      current: currentFull,
      previous: prevFull,
      elapsedDays: getDaysInMonth(monthKey),
      isMonthInProgress: false,
    };
  }

  const { day: elapsedDays } = parseISODate(asOfDateStr);
  const currentDaysInMonth = getDaysInMonth(monthKey);
  const prevDaysInMonth = getDaysInMonth(prevKey);
  const clampedPrevDay = Math.min(elapsedDays, prevDaysInMonth);
  const { year: prevYear, month: prevMonth } = parseMonthKey(prevKey);

  return {
    current: {
      start: currentFull.start,
      end: asOfDateStr,
    },
    previous: {
      start: prevFull.start,
      end: formatISODate(prevYear, prevMonth, clampedPrevDay),
    },
    elapsedDays,
    isMonthInProgress: elapsedDays < currentDaysInMonth,
  };
}

/**
 * Returns 6 consecutive month keys (oldest -> newest) ending at anchorMonthKey.
 */
export function getLastSixMonthKeys(anchorMonthKey: string): string[] {
  parseMonthKey(anchorMonthKey);
  const keys: string[] = [anchorMonthKey];
  let cursor = anchorMonthKey;
  for (let i = 0; i < 5; i++) {
    cursor = getPreviousMonthKey(cursor);
    keys.unshift(cursor);
  }
  return keys;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Formats a YYYY-MM month key as "December 2026" without timezone drift.
 */
export function formatMonthLabel(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/**
 * Formats an ISO date YYYY-MM-DD as "19 Dec" (or "19 Dec 2026" when includeYear is true).
 */
export function formatDisplayDate(
  dateStr: string,
  options: { includeYear?: boolean } = {},
): string {
  const { year, month, day } = parseISODate(dateStr);
  const base = `${day} ${SHORT_MONTH_NAMES[month - 1]}`;
  return options.includeYear ? `${base} ${year}` : base;
}
