import { describe, expect, it } from "vitest";
import {
  calculateCustomSplitUserShare,
  calculateEqualSplit,
  calculatePersonalCommonSplit,
  CURRENCY_SYMBOLS,
  formatCents,
  parseAmountToBigIntCents,
  parseAmountToCents,
  sumCents,
} from "@/lib/money";

describe("parseAmountToBigIntCents / parseAmountToCents", () => {
  it("parses whole numbers and 1- or 2-decimal values exactly", () => {
    expect(parseAmountToBigIntCents("0", { allowZero: true })).toBe(0n);
    expect(parseAmountToCents("1")).toBe(100);
    expect(parseAmountToCents("35.5")).toBe(3550);
    expect(parseAmountToCents("35.50")).toBe(3550);
    expect(parseAmountToCents("0.01")).toBe(1);
    expect(parseAmountToCents("0.10")).toBe(10);
    expect(parseAmountToCents("19.99")).toBe(1999);
    expect(parseAmountToCents("1,234.56")).toBe(123456);
    expect(parseAmountToCents("  42.05  ")).toBe(4205);
  });

  it("avoids classic floating-point representation bugs", () => {
    expect(parseAmountToCents("0.1")! + parseAmountToCents("0.2")!).toBe(30);
    expect(parseAmountToCents("19.99")).toBe(1999);
    expect(parseAmountToCents("2.30")).toBe(230);
    expect(parseAmountToCents("1.15")).toBe(115);
  });

  it("supports negative values only when allowNegative is true", () => {
    expect(parseAmountToCents("-12.50")).toBeNull();
    expect(parseAmountToCents("-12.50", { allowNegative: true })).toBe(-1250);
    expect(
      parseAmountToCents("-0.00", { allowNegative: true, allowZero: true }),
    ).toBe(0);
    expect(
      parseAmountToCents("-0.00", { allowNegative: true, allowZero: false }),
    ).toBeNull();
  });

  it("supports values beyond Number.MAX_SAFE_INTEGER as bigint", () => {
    const huge = "99999999999999999.99";
    expect(parseAmountToBigIntCents(huge)).toBe(9999999999999999999n);
    expect(parseAmountToCents(huge)).toBeNull();
  });

  it("rejects zero by default and invalid inputs", () => {
    expect(parseAmountToCents("0")).toBeNull();
    expect(parseAmountToCents("0.00")).toBeNull();
    expect(parseAmountToCents("")).toBeNull();
    expect(parseAmountToCents("   ")).toBeNull();
    expect(parseAmountToCents("12.345")).toBeNull();
    expect(parseAmountToCents("€12.50")).toBeNull();
    expect(parseAmountToCents("12.3.4")).toBeNull();
    expect(parseAmountToCents("1,23.45")).toBeNull();
    expect(parseAmountToCents("abc")).toBeNull();
    expect(parseAmountToCents("NaN")).toBeNull();
    expect(parseAmountToCents(".50")).toBeNull();
    expect(parseAmountToCents("12.")).toBeNull();
  });
});

describe("formatCents", () => {
  it("supports EUR (€), GBP (£), and USD ($)", () => {
    expect(CURRENCY_SYMBOLS).toEqual({ EUR: "€", GBP: "£", USD: "$" });
    expect(formatCents(83000, "EUR")).toBe("€830.00");
    expect(formatCents(83000, "GBP")).toBe("£830.00");
    expect(formatCents(83000, "USD")).toBe("$830.00");
  });

  it("formats thousands, negatives, zero, and showPlus cleanly", () => {
    expect(formatCents(0, "EUR")).toBe("€0.00");
    expect(formatCents(5, "EUR")).toBe("€0.05");
    expect(formatCents(123456, "EUR")).toBe("€1,234.56");
    expect(formatCents(-1250, "EUR")).toBe("-€12.50");
    expect(formatCents(-1234567, "GBP")).toBe("-£12,345.67");
    expect(formatCents(500, "EUR", { showPlus: true })).toBe("+€5.00");
    expect(formatCents(0, "EUR", { showPlus: true })).toBe("€0.00");
    expect(formatCents(-500, "EUR", { showPlus: true })).toBe("-€5.00");
  });

  it("handles showDecimals: false only when cents are exact whole units", () => {
    expect(formatCents(50000, "EUR", { showDecimals: false })).toBe("€500");
    expect(formatCents(50050, "EUR", { showDecimals: false })).toBe("€500.50");
  });

  it("formats huge bigint values accurately", () => {
    expect(formatCents(9999999999999999999n, "EUR")).toBe(
      "€99,999,999,999,999,999.99",
    );
  });

  it("rejects non-integer floating-point numbers", () => {
    expect(() => formatCents(12.5, "EUR")).toThrow(RangeError);
  });
});

describe("calculateEqualSplit", () => {
  it("divides evenly when there is no remainder", () => {
    const result = calculateEqualSplit(6000, 3);
    expect(result.userShareCents).toBe(2000);
    expect(result.friendSharesCents).toEqual([2000, 2000]);
    expect(result.remainderCents).toBe(0);
    expect(result.userShareCents + sumCents(result.friendSharesCents)).toBe(6000);
  });

  it("distributes remainder cents deterministically and preserves exact sum", () => {
    const split10 = calculateEqualSplit(1000, 3);
    expect(split10.userShareCents).toBe(334);
    expect(split10.friendSharesCents).toEqual([333, 333]);
    expect(split10.remainderCents).toBe(1);
    expect(split10.userShareCents + sumCents(split10.friendSharesCents)).toBe(1000);

    const split20 = calculateEqualSplit(2000, 3);
    expect(split20.userShareCents).toBe(667);
    expect(split20.friendSharesCents).toEqual([667, 666]);
    expect(split20.remainderCents).toBe(2);
    expect(split20.userShareCents + sumCents(split20.friendSharesCents)).toBe(2000);
  });

  it("supports single participant and zero total", () => {
    expect(calculateEqualSplit(1234, 1)).toEqual({
      totalCents: 1234,
      participantCount: 1,
      baseShareCents: 1234,
      remainderCents: 0,
      userShareCents: 1234,
      friendSharesCents: [],
    });
    expect(calculateEqualSplit(0, 3).userShareCents).toBe(0);
  });

  it("rejects invalid inputs", () => {
    expect(() => calculateEqualSplit(-100, 2)).toThrow(RangeError);
    expect(() => calculateEqualSplit(100, 0)).toThrow(RangeError);
    expect(() => calculateEqualSplit(10.5, 2)).toThrow(RangeError);
  });
});

describe("calculatePersonalCommonSplit", () => {
  it("computes personal + equal common share accurately", () => {
    // €50 groceries: €20 personal, €30 common split between Melvin + 2 friends (€10 each)
    const result = calculatePersonalCommonSplit(5000, 2000, 3000, 2);
    expect(result.userShareCents).toBe(3000);
    expect(result.friendSharesCents).toEqual([1000, 1000]);
    expect(result.userShareCents + sumCents(result.friendSharesCents)).toBe(5000);
  });

  it("handles remainder cents in common items", () => {
    // €25 total: €15 personal, €10 common split between Melvin + 2 friends
    const result = calculatePersonalCommonSplit(2500, 1500, 1000, 2);
    expect(result.userShareCents).toBe(1834);
    expect(result.friendSharesCents).toEqual([333, 333]);
    expect(result.userShareCents + sumCents(result.friendSharesCents)).toBe(2500);
  });

  it("handles €0 personal or €0 common", () => {
    const allCommon = calculatePersonalCommonSplit(1000, 0, 1000, 1);
    expect(allCommon.userShareCents).toBe(500);
    expect(allCommon.friendSharesCents).toEqual([500]);

    const allPersonal = calculatePersonalCommonSplit(1000, 1000, 0, 2);
    expect(allPersonal.userShareCents).toBe(1000);
    expect(allPersonal.friendSharesCents).toEqual([0, 0]);
  });

  it("rejects mismatched personal + common sums", () => {
    expect(() => calculatePersonalCommonSplit(5000, 2000, 2500, 1)).toThrow(
      RangeError,
    );
    expect(() => calculatePersonalCommonSplit(5000, 5000, 0, 0)).toThrow(
      RangeError,
    );
  });
});

describe("calculateCustomSplitUserShare", () => {
  it("matches the PRD petrol split worked example (€35 paid, John €2, Ayush €4 -> €29)", () => {
    expect(calculateCustomSplitUserShare(3500, [200, 400])).toBe(2900);
  });

  it("returns 0 when friends cover the full bill and null when exceeding total", () => {
    expect(calculateCustomSplitUserShare(1000, [400, 600])).toBe(0);
    expect(calculateCustomSplitUserShare(1000, [600, 600])).toBeNull();
  });
});
