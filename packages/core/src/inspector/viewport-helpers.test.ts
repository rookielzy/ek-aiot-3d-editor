import { describe, expect, it } from "vitest";
import { EditorViewportHelperState } from "../editor/viewport-helper-state";
import { applyViewportHelperFieldEdit, buildViewportHelpersInspectorFields } from "./viewport-helpers";

describe("viewport helpers inspector model", () => {
  it("projects grid and floor visibility and settings as Core field descriptors", () => {
    const state = new EditorViewportHelperState(
      { grid: true, floor: false },
      {
        grid: { size: 30, divisions: 15, color: "#112233", centerLineColor: "#445566" },
        floor: { size: 24, color: "#778899", opacity: 0.4 }
      }
    );

    const fields = buildViewportHelpersInspectorFields(state.get());

    expect(fields.grid.map((field) => [field.id, field.kind, field.value])).toEqual([
      ["grid.visible", "checkbox", true],
      ["grid.size", "number", 30],
      ["grid.divisions", "number", 15],
      ["grid.color", "color", "#112233"],
      ["grid.centerLineColor", "color", "#445566"]
    ]);
    expect(fields.floor.map((field) => [field.id, field.kind, field.value])).toEqual([
      ["floor.visible", "checkbox", false],
      ["floor.size", "number", 24],
      ["floor.color", "color", "#778899"],
      ["floor.opacity", "number", 0.4]
    ]);
    expect(fields.all).toHaveLength(9);
    expect(fields.grid[0]?.labelDescriptor?.key).toBe("inspector.field.grid.visible.label");
    expect(fields.floor[3]?.labelDescriptor?.key).toBe("inspector.field.floor.opacity.label");
  });

  it("applies valid grid and floor edits directly to session state", () => {
    const state = new EditorViewportHelperState({ grid: true, floor: false });

    expect(applyViewportHelperFieldEdit(state, "grid.visible", "false").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "grid.size", "50").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "grid.divisions", "25").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "grid.color", "#336699").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "grid.centerLineColor", "#abcdef").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "floor.visible", "true").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "floor.size", "42").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "floor.color", "#224466").ok).toBe(true);
    expect(applyViewportHelperFieldEdit(state, "floor.opacity", "0.75").ok).toBe(true);

    expect(state.get()).toMatchObject({
      visibility: { grid: false, floor: true },
      settings: {
        grid: { size: 50, divisions: 25, color: "#336699", centerLineColor: "#abcdef" },
        floor: { size: 42, color: "#224466", opacity: 0.75 }
      }
    });
  });

  it("returns structured validation problems for invalid numbers, non-integer divisions, and invalid colors", () => {
    const state = new EditorViewportHelperState({ grid: true, floor: true });
    const before = state.get();

    const invalidSize = applyViewportHelperFieldEdit(state, "grid.size", "0");
    expect(invalidSize.ok).toBe(false);
    if (!invalidSize.ok) {
      expect(invalidSize.problem).toMatchObject({
        code: "inspector-viewport-helpers-invalid",
        fieldId: "grid.size",
        severity: "warning"
      });
      expect(invalidSize.problem.messageDescriptor?.key).toBe("inspector.command.viewportHelpers.invalid.message");
    }

    const fractionalDivisions = applyViewportHelperFieldEdit(state, "grid.divisions", "12.5");
    expect(fractionalDivisions.ok).toBe(false);
    if (!fractionalDivisions.ok) {
      expect(fractionalDivisions.problem.fieldId).toBe("grid.divisions");
      expect(fractionalDivisions.problem.message).toContain("integer");
    }

    const invalidOpacity = applyViewportHelperFieldEdit(state, "floor.opacity", "1.5");
    expect(invalidOpacity.ok).toBe(false);
    if (!invalidOpacity.ok) {
      expect(invalidOpacity.problem.fieldId).toBe("floor.opacity");
    }

    const invalidColor = applyViewportHelperFieldEdit(state, "floor.color", "not-a-color");
    expect(invalidColor.ok).toBe(false);
    if (!invalidColor.ok) {
      expect(invalidColor.problem.fieldId).toBe("floor.color");
    }

    expect(state.get()).toEqual(before);
  });
});
