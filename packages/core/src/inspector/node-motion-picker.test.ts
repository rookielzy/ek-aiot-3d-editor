import { describe, expect, it } from "vitest";
import {
  filterNodeMotionKindActions,
  getAvailableNodeMotionCategories,
  getNodeMotionCategoryLabelKey,
  getNodeMotionKindAction,
  getNodeMotionPreviewSvg,
  groupNodeMotionKindActions,
  NODE_MOTION_CATEGORIES,
  NODE_MOTION_INSPECTOR_MESSAGES,
  NODE_MOTION_KIND_ACTIONS,
  NODE_MOTION_KINDS,
  type MotionPreviewSvgNode
} from "../index";

function collectSvgIds(nodes: readonly MotionPreviewSvgNode[]): string[] {
  const ids: string[] = [];
  for (const node of nodes) {
    if (typeof node.attrs?.id === "string") ids.push(node.attrs.id);
    if (node.children) ids.push(...collectSvgIds(node.children));
  }
  return ids;
}

describe("node motion visual picker catalog & SVG preview specs", () => {
  it("covers every NodeMotionKind with category, bilingual titles, descriptions, and keywords", () => {
    expect(NODE_MOTION_KIND_ACTIONS.map((action) => action.kind).sort()).toEqual([...NODE_MOTION_KINDS].sort());
    for (const kind of NODE_MOTION_KINDS) {
      const action = getNodeMotionKindAction(kind);
      expect(action.kind).toBe(kind);
      expect(NODE_MOTION_CATEGORIES).toContain(action.category);
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en[action.titleKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES["zh-CN"][action.titleKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en[action.addKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES["zh-CN"][action.addKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en[action.descriptionKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES["zh-CN"][action.descriptionKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en[action.keywordsKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES["zh-CN"][action.keywordsKey]).toBeTruthy();
    }
    for (const category of NODE_MOTION_CATEGORIES) {
      const labelKey = getNodeMotionCategoryLabelKey(category);
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en[labelKey]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES["zh-CN"][labelKey]).toBeTruthy();
    }
  });

  it("groups and filters motion actions by category and localized keywords", () => {
    const categories = getAvailableNodeMotionCategories(NODE_MOTION_KIND_ACTIONS);
    expect(categories).toEqual([...NODE_MOTION_CATEGORIES]);

    const groups = groupNodeMotionKindActions(NODE_MOTION_KIND_ACTIONS);
    expect(groups.map((group) => group.category)).toEqual([...NODE_MOTION_CATEGORIES]);
    expect(groups.reduce((sum, group) => sum + group.actions.length, 0)).toBe(NODE_MOTION_KINDS.length);

    const visualFx = filterNodeMotionKindActions(NODE_MOTION_KIND_ACTIONS, { category: "visual-fx" });
    expect(visualFx.map((action) => action.kind)).toEqual([
      "material-transition",
      "scan-light",
      "flow-indicator",
      "uv-motion",
      "particle"
    ]);

    const zhTranslate = (key: string) =>
      (NODE_MOTION_INSPECTOR_MESSAGES["zh-CN"] as Record<string, string>)[key] ?? key;
    const fanMatches = filterNodeMotionKindActions(NODE_MOTION_KIND_ACTIONS, {
      query: "风扇",
      translate: zhTranslate
    });
    expect(fanMatches.map((action) => action.kind)).toContain("continuous-spin");

    const doorMatches = filterNodeMotionKindActions(NODE_MOTION_KIND_ACTIONS, {
      query: "开门",
      translate: zhTranslate
    });
    expect(doorMatches.map((action) => action.kind)).toContain("fixed-rotation");

    const enTranslate = (key: string) =>
      (NODE_MOTION_INSPECTOR_MESSAGES.en as Record<string, string>)[key] ?? key;
    const waterMatches = filterNodeMotionKindActions(NODE_MOTION_KIND_ACTIONS, {
      query: "water",
      translate: enTranslate
    });
    expect(waterMatches.map((action) => action.kind)).toEqual(expect.arrayContaining(["uv-motion", "particle"]));
  });

  it("provides animated SVG preview specs for every motion kind with collision-free ID prefixes", () => {
    for (const kind of NODE_MOTION_KINDS) {
      const specA = getNodeMotionPreviewSvg(kind, "inst:a");
      const specB = getNodeMotionPreviewSvg(kind, "inst:b");
      expect(specA.kind).toBe(kind);
      expect(specA.viewBox).toBe("0 0 120 72");
      expect(specA.children.length).toBeGreaterThan(0);

      const idsA = collectSvgIds(specA.children);
      const idsB = collectSvgIds(specB.children);
      for (const id of idsA) {
        expect(id.startsWith("insta-")).toBe(true);
        expect(idsB).not.toContain(id);
      }
    }
  });
});
