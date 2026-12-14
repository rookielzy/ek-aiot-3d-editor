import React from "react";
import { createRoot } from "react-dom/client";
import { createApp, markRaw, type App as VueApp } from "vue";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
  createEditor,
  getNodeMotions,
  NODE_MOTION_KINDS,
  type Editor,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench as ReactWorkbench, type WorkbenchLocale } from "../src/components/EditorWorkbench";
import { EditorWorkbench as VueWorkbench } from "@ek-aiot/3d-editor-vue";
import ReactWorkbenchStyles from "../src/components/workbench.css?raw";
import ReactInspectorStyles from "../src/components/inspector.css?raw";
import VueWorkbenchStyles from "../../vue/src/components/workbench.css?raw";
import VueInspectorStyles from "../../vue/src/components/inspector.css?raw";

const STYLE_ID = "node-motion-picker-browser-styles";

function fakeRenderer(container: HTMLElement): RendererLike {
  const canvas = container.ownerDocument.createElement("canvas");
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
}

function installStyles(blocks: string[]): void {
  document.getElementById(STYLE_ID)?.remove();
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = blocks.join("\n");
  document.head.appendChild(style);
}

async function waitForCondition(assertion: () => boolean, label: string, timeout = 10_000): Promise<void> {
  const startedAt = performance.now();
  while (performance.now() - startedAt < timeout) {
    if (assertion()) return;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function mountHost(
  framework: "react" | "vue",
  editor: Editor,
  locale: WorkbenchLocale
): { host: HTMLDivElement; cleanup: () => void } {
  const host = document.createElement("div");
  host.style.width = "100vw";
  host.style.height = "100vh";
  document.body.style.margin = "0";
  document.body.appendChild(host);

  if (framework === "react") {
    const root = createRoot(host);
    root.render(
      React.createElement(ReactWorkbench, {
        editor,
        defaultLocale: locale,
        rendererFactory: fakeRenderer
      })
    );
    return {
      host,
      cleanup: () => {
        root.unmount();
        host.remove();
      }
    };
  }

  const app: VueApp = createApp(VueWorkbench, {
    editor: markRaw(editor),
    defaultLocale: locale,
    rendererFactory: fakeRenderer
  });
  app.mount(host);
  return {
    host,
    cleanup: () => {
      app.unmount();
      host.remove();
    }
  };
}

describe("node motion visual picker & animated SVG previews", () => {
  let cleanup: (() => void) | null = null;

  beforeEach(() => {
    window.localStorage?.removeItem?.("ek-aiot.workbench.locale");
  });

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    document.getElementById(STYLE_ID)?.remove();
    document.body.innerHTML = "";
  });

  for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
    it(`renders categorized animated SVG previews, search/filter, and visual popover switching in ${framework} (${locale})`, async () => {
      installStyles(
        framework === "react"
          ? [ReactWorkbenchStyles, ReactInspectorStyles]
          : [VueWorkbenchStyles, VueInspectorStyles]
      );

      const editor = createEditor();
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pump-unit",
        name: "Pump Unit",
        asset: { id: "pump-unit-asset" }
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "pump-unit" }).ok).toBe(true);

      const mounted = mountHost(framework, editor, locale);
      cleanup = () => {
        mounted.cleanup();
        editor.dispose();
      };

      const labels = locale === "en"
        ? {
          tab: "Motion",
          search: "Search motions",
          addMotion: "Add motion",
          addSpin: "Add continuous spin",
          addUv: "Add UV motion",
          kind: "Motion type",
          keyword: "water"
        }
        : {
          tab: "动效",
          search: "搜索动效",
          addMotion: "添加动效",
          addSpin: "添加持续自转",
          addUv: "添加 UV 动效",
          kind: "动效类型",
          keyword: "水流"
        };

      const findTab = () =>
        [...mounted.host.querySelectorAll<HTMLElement>("[role='tab']")].find(
          (el) => (el.textContent ?? "").trim() === labels.tab
        );
      await waitForCondition(() => findTab() !== undefined, `${framework} Motion tab`);
      await userEvent.click(findTab()!);

      // 1. Inline gallery displays animated SVG previews with real rendered geometry and zero clipped cards.
      await waitForCondition(
        () => mounted.host.querySelectorAll(".ek-motion-card[data-motion-kind]").length > 0,
        `${framework} inline visual motion cards`
      );
      const inlineCards = [...mounted.host.querySelectorAll<HTMLButtonElement>(".ek-motion-card[data-motion-kind]")];
      expect(inlineCards.length).toBeGreaterThanOrEqual(14);
      for (const card of inlineCards) {
        const kind = card.getAttribute("data-motion-kind");
        expect(NODE_MOTION_KINDS).toContain(kind);
        const svg = card.querySelector<SVGSVGElement>(`[data-motion-preview="${kind}"] svg`);
        expect(svg).toBeTruthy();
        const rect = svg!.getBoundingClientRect();
        expect(rect.width).toBeGreaterThan(60);
        expect(rect.height).toBeGreaterThan(36);
      }

      // 2. Search filters by scenario keyword and clears cleanly.
      const searchInput = mounted.host.querySelector<HTMLInputElement>(`input[aria-label="${labels.search}"]`)!;
      expect(searchInput).toBeTruthy();
      await userEvent.fill(searchInput, labels.keyword);
      await waitForCondition(() => {
        const kinds = [...mounted.host.querySelectorAll(".ek-motion-card[data-motion-kind]")].map((el) =>
          el.getAttribute("data-motion-kind")
        );
        return kinds.includes("uv-motion") && !kinds.includes("continuous-spin");
      }, `${framework} keyword filter matches uv-motion`);
      await userEvent.clear(searchInput);
      await waitForCondition(
        () => mounted.host.querySelectorAll(".ek-motion-card[data-motion-kind]").length === inlineCards.length,
        `${framework} cleared search restores all cards`
      );

      // 3. Clicking an inline card adds the first motion and exposes the Add motion popover trigger.
      const spinCard = mounted.host.querySelector<HTMLButtonElement>(`button[aria-label="${labels.addSpin}"]`)!;
      await userEvent.click(spinCard);
      await waitForCondition(() => getNodeMotions(editor.getSnapshot().nodes["pump-unit"]).length === 1, `${framework} spin added`);
      const badgeSvg = mounted.host.querySelector<SVGSVGElement>(
        '[data-motion-index="0"] [data-motion-preview="continuous-spin"] svg'
      );
      expect(badgeSvg).toBeTruthy();
      expect(badgeSvg!.getBoundingClientRect().width).toBeGreaterThan(24);

      // 4. Add motion button opens the visual popover within viewport bounds and adds a second motion.
      const addTrigger = [...mounted.host.querySelectorAll<HTMLButtonElement>("button")].find(
        (btn) => (btn.textContent ?? "").trim() === labels.addMotion
      )!;
      expect(addTrigger).toBeTruthy();
      await userEvent.click(addTrigger);
      await waitForCondition(
        () => document.querySelector(".ek-motion-picker-popover") !== null,
        `${framework} visual add popover visible`
      );
      const popoverRect = document.querySelector(".ek-motion-picker-popover")!.getBoundingClientRect();
      expect(popoverRect.width).toBeGreaterThan(240);
      expect(popoverRect.left).toBeGreaterThanOrEqual(-1);
      expect(popoverRect.right).toBeLessThanOrEqual(window.innerWidth + 1);
      const uvCard = document.querySelector<HTMLButtonElement>(`.ek-motion-picker-popover button[aria-label="${labels.addUv}"]`)!;
      expect(uvCard).toBeTruthy();
      await userEvent.click(uvCard);
      await waitForCondition(() => getNodeMotions(editor.getSnapshot().nodes["pump-unit"]).length === 2, `${framework} second motion added`);

      // 5. Visual Motion type selector switches motion kind and updates animated preview badge.
      const kindTrigger = mounted.host.querySelector<HTMLButtonElement>(
        `[data-motion-index="0"] [role="combobox"][aria-label="${labels.kind}"]`
      )!;
      expect(kindTrigger).toBeTruthy();
      await userEvent.click(kindTrigger);
      await waitForCondition(
        () => document.querySelector('[role="option"][data-ek-value="scan-light"]') !== null,
        `${framework} visual type switcher open`
      );
      expect(
        document.querySelector('[role="option"][data-ek-value="continuous-spin"]')?.getAttribute("aria-selected")
      ).toBe("true");
      await userEvent.click(document.querySelector<HTMLElement>('[role="option"][data-ek-value="scan-light"]')!);
      await waitForCondition(
        () => getNodeMotions(editor.getSnapshot().nodes["pump-unit"])[0]?.kind === "scan-light",
        `${framework} motion switched to scan-light`
      );
      expect(
        mounted.host.querySelector('[data-motion-index="0"] [data-motion-preview="scan-light"] svg')
      ).toBeTruthy();
    }, 30_000);
  }
});
