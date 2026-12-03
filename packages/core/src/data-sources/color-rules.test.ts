import { describe, expect, it } from "vitest";
import { matchesDataComparison, normalizeDataColorHex } from "./color-rules";

describe("data comparison and color hex helpers", () => {
  it("matches boolean and string equality comparisons strictly without coercion", () => {
    expect(matchesDataComparison("eq", true, null, true)).toBe(true);
    expect(matchesDataComparison("eq", false, null, true)).toBe(false);
    expect(matchesDataComparison("ne", false, null, true)).toBe(true);
    expect(matchesDataComparison("ne", false, null, false)).toBe(false);
    expect(matchesDataComparison("eq", "running", null, "running")).toBe(true);
    expect(matchesDataComparison("ne", "running", null, "stopped")).toBe(true);
    expect(matchesDataComparison("eq", "1", null, 1)).toBe(false);
    expect(matchesDataComparison("eq", false, null, "false")).toBe(false);
  });

  it("compares finite numbers and treats between intervals as inclusive", () => {
    expect(matchesDataComparison("gt", 10, null, 11)).toBe(true);
    expect(matchesDataComparison("gt", 10, null, 10)).toBe(false);
    expect(matchesDataComparison("gte", 10, null, 10)).toBe(true);
    expect(matchesDataComparison("lt", 10, null, 9)).toBe(true);
    expect(matchesDataComparison("lte", 10, null, 10)).toBe(true);
    expect(matchesDataComparison("between", 30, 50, 30)).toBe(true);
    expect(matchesDataComparison("between", 30, 50, 50)).toBe(true);
    expect(matchesDataComparison("between", 30, 50, 29.9)).toBe(false);
    expect(matchesDataComparison("between", 30, 50, "42")).toBe(false);
    expect(matchesDataComparison("gt", 0, null, Number.NaN)).toBe(false);
    expect(matchesDataComparison("between", 30, null, 40)).toBe(false);
  });

  it("normalizes 6-digit hex colors to lowercase and rejects invalid values", () => {
    expect(normalizeDataColorHex("#FFCC00")).toBe("#ffcc00");
    expect(normalizeDataColorHex("#22C55E")).toBe("#22c55e");
    expect(normalizeDataColorHex("  #22c55e  ")).toBeNull();
    expect(normalizeDataColorHex("#fff")).toBeNull();
    expect(normalizeDataColorHex("red")).toBeNull();
    expect(normalizeDataColorHex(123)).toBeNull();
  });
});
