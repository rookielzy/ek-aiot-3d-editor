import type {
  DataBindingColor,
  DataColorOperator,
  DataColorRule,
  DataMappedValueType,
  DataParameterValue
} from "./types";

export interface DataColorMatch {
  color: string;
  ruleIndex: number;
}

export function evaluateDataColorRules(
  color: Pick<DataBindingColor, "rules">,
  value: DataParameterValue | null | undefined
): DataColorMatch | null {
  if (value === null || value === undefined) {
    return null;
  }
  for (const [ruleIndex, rule] of color.rules.entries()) {
    if (matchesDataColorRule(rule, value)) {
      return { color: rule.color, ruleIndex };
    }
  }
  return null;
}

export function matchesDataComparison(
  operator: DataColorOperator,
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

export function matchesDataColorRule(rule: DataColorRule, value: DataParameterValue): boolean {
  return matchesDataComparison(rule.operator, rule.value, rule.max, value);
}

export function dataColorOperatorsForType(type: DataMappedValueType): readonly DataColorOperator[] {
  return type === "number"
    ? ["gte", "gt", "lte", "lt", "between"]
    : ["eq", "ne"];
}

export function isDataColorOperatorAllowed(operator: DataColorOperator, type: DataMappedValueType): boolean {
  return dataColorOperatorsForType(type).includes(operator);
}

const COLOR_HEX = /^#[0-9a-fA-F]{6}$/;

export function normalizeDataColorHex(value: unknown): string | null {
  return typeof value === "string" && COLOR_HEX.test(value) ? value.toLowerCase() : null;
}
