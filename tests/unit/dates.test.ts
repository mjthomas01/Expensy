import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  DUBLIN_TIMEZONE,
  getDaysInMonth,
  getDublinToday,
  getLastSixMonthKeys,
  getMonthDateRange,
  getMonthKey,
  getMostRecentThursdayOnOrBefore,
  getNextMonthKey,
  getPreviousMonthKey,
  getSameDaysComparisonRange,
  getWeekday,
  isDublinMonday,
  isDublinThursday,
  isValidISODate,
} from "@/lib/dates";

describe("Europe/Dublin date helpers", () => {
  it("uses Europe/Dublin timezone and respects GMT / IST DST transitions", () => {
    expect(DUBLIN_TIMEZONE).toBe("Europe/Dublin");

    // In winter (GMT = UTC+0), 23:30 UTC on 15 Jan is still 15 Jan in Dublin
    expect(getDublinToday(new Date("2026-01-15T23:30:00Z"))).toBe("2026-01-15");

    // In summer (IST = UTC+1), 23:30 UTC on 15 Jul is already 16 Jul in Dublin
    expect(getDublinToday(new Date("2026-07-15T23:30:00Z"))).toBe("2026-07-16");
  });

  it("detects Thursday and Monday accurately in Europe/Dublin", () => {
    // 2026-12-17 is Thursday; 23:30 UTC in winter is still Thursday in Dublin
    expect(isDublinThursday(new Date("2026-12-17T08:30:00Z"))).toBe(true);
    expect(isDublinThursday(new Date("2026-12-17T23:30:00Z"))).toBe(true);

    // 2026-07-15 is Wednesday; 23:30 UTC in IST (+1) is Thursday 2026-07-16
    expect(isDublinThursday(new Date("2026-07-15T23:30:00Z"))).toBe(true);

    // 2026-12-14 is Monday
    expect(isDublinMonday(new Date("2026-12-14T08:30:00Z"))).toBe(true);
    expect(isDublinMonday(new Date("2026-12-15T08:30:00Z"))).toBe(false);
  });

  it("computes most recent Thursday on or before any date", () => {
    expect(getWeekday("2026-12-17")).toBe(4); // Thursday
    expect(getMostRecentThursdayOnOrBefore("2026-12-17")).toBe("2026-12-17");
    expect(getMostRecentThursdayOnOrBefore("2026-12-18")).toBe("2026-12-17");
    expect(getMostRecentThursdayOnOrBefore("2026-12-23")).toBe("2026-12-17");
    expect(getMostRecentThursdayOnOrBefore("2026-12-24")).toBe("2026-12-24");
  });
});

describe("Calendar & range helpers", () => {
  it("validates ISO calendar dates including leap years", () => {
    expect(isValidISODate("2024-02-29")).toBe(true);
    expect(isValidISODate("2026-02-29")).toBe(false);
    expect(isValidISODate("2026-04-31")).toBe(false);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("not-a-date")).toBe(false);
  });

  it("adds days and measures exact days between for >14-day overdue checks", () => {
    expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
    expect(daysBetween("2026-11-30", "2026-12-14")).toBe(14);
    expect(daysBetween("2026-11-29", "2026-12-14")).toBe(15);
    expect(daysBetween("2026-12-14", "2026-12-10")).toBe(-4);
  });

  it("navigates months across year boundaries and leap Februaries", () => {
    expect(getMonthKey("2026-12-19")).toBe("2026-12");
    expect(getPreviousMonthKey("2026-01")).toBe("2025-12");
    expect(getNextMonthKey("2026-12")).toBe("2027-01");
    expect(getDaysInMonth("2024-02")).toBe(29);
    expect(getDaysInMonth("2026-02")).toBe(28);
    expect(getMonthDateRange("2026-11")).toEqual({
      start: "2026-11-01",
      end: "2026-11-30",
    });
  });

  it("computes Same days comparison ranges and clamps shorter previous months", () => {
    // Current month in progress: Dec 19 vs Nov 19
    expect(getSameDaysComparisonRange("2026-12", "2026-12-19")).toEqual({
      current: { start: "2026-12-01", end: "2026-12-19" },
      previous: { start: "2026-11-01", end: "2026-11-19" },
      elapsedDays: 19,
      isMonthInProgress: true,
    });

    // March 31 vs Feb 28 (non-leap year)
    expect(getSameDaysComparisonRange("2026-03", "2026-03-31")).toEqual({
      current: { start: "2026-03-01", end: "2026-03-31" },
      previous: { start: "2026-02-01", end: "2026-02-28" },
      elapsedDays: 31,
      isMonthInProgress: false,
    });

    // Past month viewed: uses full month vs full previous month
    expect(getSameDaysComparisonRange("2026-10", "2026-12-19")).toEqual({
      current: { start: "2026-10-01", end: "2026-10-31" },
      previous: { start: "2026-09-01", end: "2026-09-30" },
      elapsedDays: 31,
      isMonthInProgress: false,
    });
  });

  it("returns 6 consecutive months oldest-to-newest for the trend chart", () => {
    expect(getLastSixMonthKeys("2026-02")).toEqual([
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
  });
});
