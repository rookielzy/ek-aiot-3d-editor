import {
  VIEWPORT_HELPER_LIMITS,
  normalizeViewportHelperColor,
  type EditorViewportHelperState,
  type ViewportHelperStateSnapshot
} from "../editor/viewport-helper-state";
import { inspectorCommandMessageDescriptor } from "./display-messages";
import { checkboxField, colorField, numberField, parseBoolean, parseFiniteNumber } from "./fields";
import type { InspectorCommandProblem, InspectorFieldDescriptor } from "./types";

export type ViewportHelperFieldId =
  | "grid.visible"
  | "grid.size"
  | "grid.divisions"
  | "grid.color"
  | "grid.centerLineColor"
  | "floor.visible"
  | "floor.size"
  | "floor.color"
  | "floor.opacity";

export interface ViewportHelpersInspectorFields {
  grid: InspectorFieldDescriptor[];
  floor: InspectorFieldDescriptor[];
  all: InspectorFieldDescriptor[];
}

export type ViewportHelperFieldEditResult =
  | { ok: true; state: ViewportHelperStateSnapshot }
  | { ok: false; problem: InspectorCommandProblem };

export function buildViewportHelpersInspectorFields(
  state: ViewportHelperStateSnapshot
): ViewportHelpersInspectorFields {
  const grid: InspectorFieldDescriptor[] = [
    checkboxField("grid.visible", "Show grid", state.visibility.grid),
    numberField("grid.size", "Grid size", state.settings.grid.size, {
      min: VIEWPORT_HELPER_LIMITS.gridSize.min,
      max: VIEWPORT_HELPER_LIMITS.gridSize.max,
      step: 1
    }),
    numberField("grid.divisions", "Grid divisions", state.settings.grid.divisions, {
      min: VIEWPORT_HELPER_LIMITS.gridDivisions.min,
      max: VIEWPORT_HELPER_LIMITS.gridDivisions.max,
      step: 1
    }),
    colorField("grid.color", "Grid color", state.settings.grid.color),
    colorField("grid.centerLineColor", "Center line color", state.settings.grid.centerLineColor)
  ];

  const floor: InspectorFieldDescriptor[] = [
    checkboxField("floor.visible", "Show floor", state.visibility.floor),
    numberField("floor.size", "Floor size", state.settings.floor.size, {
      min: VIEWPORT_HELPER_LIMITS.floorSize.min,
      max: VIEWPORT_HELPER_LIMITS.floorSize.max,
      step: 1
    }),
    colorField("floor.color", "Floor color", state.settings.floor.color),
    numberField("floor.opacity", "Floor opacity", state.settings.floor.opacity, {
      min: VIEWPORT_HELPER_LIMITS.floorOpacity.min,
      max: VIEWPORT_HELPER_LIMITS.floorOpacity.max,
      step: 0.05
    })
  ];

  return {
    grid,
    floor,
    all: [...grid, ...floor]
  };
}

export function applyViewportHelperFieldEdit(
  state: EditorViewportHelperState,
  fieldId: ViewportHelperFieldId,
  value: unknown
): ViewportHelperFieldEditResult {
  switch (fieldId) {
    case "grid.visible":
      return { ok: true, state: state.setVisibility({ grid: parseBoolean(value) }) };

    case "grid.size": {
      const parsed = parseFiniteNumber(value, "Grid size", VIEWPORT_HELPER_LIMITS.gridSize);
      if (!parsed.ok) {
        return invalidProblem(fieldId, parsed.message);
      }
      return { ok: true, state: state.setSettings({ grid: { size: parsed.value } }) };
    }

    case "grid.divisions": {
      const parsed = parseFiniteNumber(value, "Grid divisions", VIEWPORT_HELPER_LIMITS.gridDivisions);
      if (!parsed.ok) {
        return invalidProblem(fieldId, parsed.message);
      }
      if (!Number.isInteger(parsed.value)) {
        return invalidProblem(
          fieldId,
          `Grid divisions must be an integer between ${VIEWPORT_HELPER_LIMITS.gridDivisions.min} and ${VIEWPORT_HELPER_LIMITS.gridDivisions.max}.`
        );
      }
      return { ok: true, state: state.setSettings({ grid: { divisions: parsed.value } }) };
    }

    case "grid.color": {
      const color = normalizeViewportHelperColor(value as number | string | undefined);
      if (!color) {
        return invalidProblem(fieldId, "Grid color must be a valid hex or rgb color.");
      }
      return { ok: true, state: state.setSettings({ grid: { color } }) };
    }

    case "grid.centerLineColor": {
      const color = normalizeViewportHelperColor(value as number | string | undefined);
      if (!color) {
        return invalidProblem(fieldId, "Center line color must be a valid hex or rgb color.");
      }
      return { ok: true, state: state.setSettings({ grid: { centerLineColor: color } }) };
    }

    case "floor.visible":
      return { ok: true, state: state.setVisibility({ floor: parseBoolean(value) }) };

    case "floor.size": {
      const parsed = parseFiniteNumber(value, "Floor size", VIEWPORT_HELPER_LIMITS.floorSize);
      if (!parsed.ok) {
        return invalidProblem(fieldId, parsed.message);
      }
      return { ok: true, state: state.setSettings({ floor: { size: parsed.value } }) };
    }

    case "floor.color": {
      const color = normalizeViewportHelperColor(value as number | string | undefined);
      if (!color) {
        return invalidProblem(fieldId, "Floor color must be a valid hex or rgb color.");
      }
      return { ok: true, state: state.setSettings({ floor: { color } }) };
    }

    case "floor.opacity": {
      const parsed = parseFiniteNumber(value, "Floor opacity", VIEWPORT_HELPER_LIMITS.floorOpacity);
      if (!parsed.ok) {
        return invalidProblem(fieldId, parsed.message);
      }
      return { ok: true, state: state.setSettings({ floor: { opacity: parsed.value } }) };
    }
  }
}

function invalidProblem(fieldId: ViewportHelperFieldId, message: string): { ok: false; problem: InspectorCommandProblem } {
  return {
    ok: false,
    problem: {
      code: "inspector-viewport-helpers-invalid",
      fieldId,
      message,
      messageDescriptor: inspectorCommandMessageDescriptor("command.viewportHelpers.invalid", fieldId, message),
      severity: "warning"
    }
  };
}
