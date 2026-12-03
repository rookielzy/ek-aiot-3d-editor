import type {
  DataComparisonOperator,
  DataParameterValue
} from "./types";

export function matchesDataComparison(
  operator: DataComparisonOperator,
  expected: DataParameterValue,
  max: number | null | undefined,
  value: DataParameterValue
): boolean {
  if (typeof value === "number" && !Number.isFinite(value)) {
    return false;
  }
  switch (operator) {
    case "eq":
      return typeof value === typeof expected && value === expected;
    case "ne":
      return typeof value === typeof expected && value !== expected;
    case "between":
      return typeof value === "number" &&
        typeof expected === "number" &&
        typeof max === "number" &&
        value >= expected &&
        value <= max;
    default: {
      if (typeof value !== "number" || typeof expected !== "number") {
        return false;
      }
      switch (operator) {
        case "gt":
          return value > expected;
        case "gte":
          return value >= expected;
        case "lt":
          return value < expected;
        case "lte":
          return value <= expected;
        default:
          return false;
      }
    }
  }
}

const COLOR_HEX = /^#[0-9a-fA-F]{6}$/;

export function normalizeDataColorHex(value: unknown): string | null {
  return typeof value === "string" && COLOR_HEX.test(value) ? value.toLowerCase() : null;
}
