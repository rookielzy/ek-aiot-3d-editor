import React from "react";
import { createRoot } from "react-dom/client";
import { createApp, markRaw, type App as VueApp } from "vue";
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  createEditor,
  type EditorWithGlbImport,
  type NodeMotion
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench as ReactWorkbench, type WorkbenchLocale } from "../src/components/EditorWorkbench";
import { EditorWorkbench as VueWorkbench } from "@ek-aiot/3d-editor-vue";
import ReactWorkbenchStyles from "../src/components/workbench.css?raw";
import ReactInspectorStyles from "../src/components/inspector.css?raw";
import VueWorkbenchStyles from "../../vue/src/components/workbench.css?raw";
import VueInspectorStyles from "../../vue/src/components/inspector.css?raw";

/**
 * Browser & cross-framework acceptance for `01 点击开门`:
 * - Author fixed-angle 90° rotation in the real React Workbench (`Object -> Motion`),
 *   preview & stop, verify base pose restore, and export `.ek3d`.
 * - Reopen the exact `.ek3d` in both React and Vue hosts with real WebGL viewports,
 *   enter presentation mode, verify camera drags do not misfire, click the door in
 *   the viewport to open to 90° and hold, verify durable snapshot keeps the edit base
 *   pose, and exit presentation mode to restore the edit pose and controls.
 * - Verify existing `continuous-spin` and `ping-pong-translation` `.ek3d` projects
 *   continue to open and preview cleanly.
 */

describe("node motion click-open-door browser acceptance", () => {
  let cleanup: (() => void) | null = null;
  let originalViewport: { width: number; height: number } | null = null;

  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
  });

  afterEach(async () => {
    cleanup?.();
    cleanup = null;
    document.body.innerHTML = "";
    if (originalViewport) {
      await page.viewport(originalViewport.width, originalViewport.height);
      originalViewport = null;
    }
  });

  it("authors 90-degree door rotation, previews, exports .ek3d, and plays via click in React and Vue presentation mode", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-presentation-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const doorGlb = createDoorAssemblyGlb();
    const authorEditor = createEditor();
    const imported = await authorEditor.importGlbAsset({
      objectId: "door-assembly",
      name: "Door Assembly",
      expandImportedTargets: true,
      asset: { id: "door-glb", kind: "glb", label: "door.glb", source: doorGlb }
    });
    expect(imported.ok, "import real door GLB").toBe(true);
    const leafId = Object.values(authorEditor.getSnapshot().nodes).find((node) => node.name === "DoorLeaf")!.id;

    // 1. Author fixed-rotation (Y, 90°, 0.25s, ease-in-out) in React Workbench and run edit preview.
    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => authorEditor.getRuntime()?.getNodeMotionPreviewState?.(leafId) === "ready",
      "DoorLeaf runtime target ready"
    );

    // Select DoorLeaf from the hierarchy tree and configure Motion tab.
    await clickTreeItem(authorHost.host, "DoorLeaf");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add fixed-angle rotation");
    await waitForCondition(() => Boolean(authorEditor.getSnapshot().nodes[leafId] && "motion" in authorEditor.getSnapshot().nodes[leafId]!), "fixed-rotation created");

    const durationInput = findSpinbutton(authorHost.host, "Duration (s)");
    await userEvent.clear(durationInput);
    await userEvent.fill(durationInput, "0.25");
    await userEvent.keyboard("{Enter}");
    await waitForCondition(() => {
      const node = authorEditor.getSnapshot().nodes[leafId];
      return node?.kind === "imported" && node.motion?.kind === "fixed-rotation" && node.motion.durationSeconds === 0.25;
    }, "duration committed");

    // Verify undo/redo works on the authored configuration.
    authorEditor.undo();
    expect((authorEditor.getSnapshot().nodes[leafId] as { motion?: NodeMotion }).motion).toMatchObject({
      kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "ease-in-out"
    });
    authorEditor.redo();
    expect((authorEditor.getSnapshot().nodes[leafId] as { motion?: NodeMotion }).motion).toMatchObject({
      kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 0.25, easing: "ease-in-out"
    });

    const authorLeaf = authorEditor.getRuntime()!.getNodeTarget(leafId)!;
    const authorBaseQuat = authorLeaf.quaternion.clone();
    await clickByText(authorHost.host, "Preview");
    await waitForCondition(
      () => Math.abs(authorLeaf.quaternion.angleTo(authorBaseQuat) * (180 / Math.PI) - 90) < 2,
      "edit preview reaches 90 degrees"
    );
    await clickByText(authorHost.host, "Stop");
    await waitForCondition(
      () => authorLeaf.quaternion.angleTo(authorBaseQuat) * (180 / Math.PI) < 0.5,
      "edit preview stop restores base pose"
    );

    // Export .ek3d from React host.
    const exported = authorEditor.exportProject();
    expect(exported.ok, "export door .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // 2. Reopen the exact same .ek3d in both React (en) and Vue (zh-CN) hosts and verify presentation mode.
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      const restored = reopened.importProject(new Uint8Array(packageBytes));
      expect(restored.ok, `${framework} import .ek3d`).toBe(true);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.(leafId) === "ready",
        `${framework} DoorLeaf ready`
      );
      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

      // Edit controls are present in edit mode.
      const inspectorLabel = locale === "en" ? "Scene inspector" : "场景检查器";
      expect(mounted.host.querySelector(`[aria-label='${inspectorLabel}']`), `${framework} inspector in edit mode`).toBeTruthy();

      const leaf = runtime.getNodeTarget(leafId)!;
      const baseQuat = leaf.quaternion.clone();
      const snapshotBefore = reopened.getSnapshot();
      const historyBefore = reopened.getHistoryState();

      // Enter presentation mode.
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
      expect(mounted.host.querySelector(`[aria-label='${inspectorLabel}']`), `${framework} inspector hidden in presentation mode`).toBeNull();
      expect(mounted.host.querySelector("[role='tree']"), `${framework} tree hidden in presentation mode`).toBeNull();

      // Dragging the viewport camera must NOT trigger opening the door.
      const rect = canvas.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      canvas.dispatchEvent(new PointerEvent("pointerdown", { clientX: centerX, clientY: centerY, button: 0, pointerId: 1, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: centerX + 75, clientY: centerY, button: 0, buttons: 1, pointerId: 1, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointerup", { clientX: centerX + 75, clientY: centerY, button: 0, pointerId: 1, bubbles: true }));
      await waitFrames(4);
      expect(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI), `${framework} drag does not open door`).toBeLessThan(0.5);

      // Clicking the door opens it to 90° and holds it open.
      canvas.dispatchEvent(new PointerEvent("pointerdown", { clientX: centerX, clientY: centerY, button: 0, pointerId: 2, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent("pointerup", { clientX: centerX, clientY: centerY, button: 0, pointerId: 2, bubbles: true }));
      await waitForCondition(
        () => Math.abs(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI) - 90) < 2,
        `${framework} door rotates to 90 degrees`
      );
      // Verify it remains open at 90° after additional frames.
      await waitFrames(6);
      expect(new Vector3(1, 0, 0).applyQuaternion(leaf.quaternion).z).toBeCloseTo(-1, 1);

      // Durable snapshot and re-exported project still retain edit base pose.
      expect(reopened.getSnapshot()).toBe(snapshotBefore);
      expect(reopened.getHistoryState()).toEqual(historyBefore);
      const duringExport = reopened.exportProject();
      expect(duringExport.ok).toBe(true);
      const check = createEditor();
      expect(check.importProject(duringExport.packageBytes!).ok).toBe(true);
      expect(check.getSnapshot().nodes[leafId]).not.toHaveProperty("transform");
      check.dispose();

      // Exit presentation mode restores edit pose and edit controls.
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation mode`);
      expect(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI), `${framework} exit restores base pose`).toBeLessThan(0.5);
      expect(mounted.host.querySelector(`[aria-label='${inspectorLabel}']`), `${framework} inspector restored`).toBeTruthy();
      expect(reopened.getSnapshot()).toBe(snapshotBefore);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("keeps existing continuous-spin and ping-pong-translation .ek3d projects openable and previewable", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-legacy-styles", [
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const glb = createDoorAssemblyGlb();
    const author = createEditor();
    const imported = await author.importGlbAsset({
      objectId: "machine",
      name: "Machine",
      expandImportedTargets: true,
      asset: { id: "machine-glb", kind: "glb", label: "machine.glb", source: glb }
    });
    expect(imported.ok).toBe(true);
    const leafId = Object.values(author.getSnapshot().nodes).find((node) => node.name === "DoorLeaf")!.id;
    const frameId = Object.values(author.getSnapshot().nodes).find((node) => node.name === "DoorFrame")!.id;
    const spin: NodeMotion = { kind: "continuous-spin", axis: "y", degreesPerSecond: 180 };
    const pingPong: NodeMotion = { kind: "ping-pong-translation", axis: "x", distance: 1.5, durationSeconds: 0.4 };
    expect(author.dispatch({ type: "set-node-motion", nodeId: leafId, motion: spin }).ok).toBe(true);
    expect(author.dispatch({ type: "set-node-motion", nodeId: frameId, motion: pingPong }).ok).toBe(true);
    const bytes = new Uint8Array(author.exportProject().packageBytes!);
    author.dispose();

    const reopened = createEditor();
    expect(reopened.importProject(bytes).ok).toBe(true);
    expect(reopened.getSnapshot().nodes[leafId]).toHaveProperty("motion", spin);
    expect(reopened.getSnapshot().nodes[frameId]).toHaveProperty("motion", pingPong);

    const mounted = await mountFrameworkHost("vue", reopened, "en");
    cleanup = mounted.cleanup;
    const runtime = reopened.getRuntime()!;
    await waitForCondition(() => runtime.getNodeMotionPreviewState?.(leafId) === "ready", "legacy spin target ready");

    // Preview continuous-spin and stop.
    reopened.dispatch({ type: "select-node", nodeId: leafId });
    const leaf = runtime.getNodeTarget(leafId)!;
    const leafBase = leaf.quaternion.clone();
    expect(runtime.startNodeMotionPreview?.(leafId)).toBe(true);
    await waitForCondition(() => leaf.quaternion.angleTo(leafBase) > 0.1, "legacy spin rotates");
    runtime.stopNodeMotionPreview?.();
    expect(leaf.quaternion.equals(leafBase)).toBe(true);

    // Preview ping-pong-translation and stop.
    reopened.dispatch({ type: "select-node", nodeId: frameId });
    const frameObj = runtime.getNodeTarget(frameId)!;
    const frameBase = frameObj.position.clone();
    expect(runtime.startNodeMotionPreview?.(frameId)).toBe(true);
    await waitForCondition(() => frameObj.position.distanceTo(frameBase) > 0.05, "legacy ping-pong translates");
    runtime.stopNodeMotionPreview?.();
    expect(frameObj.position.equals(frameBase)).toBe(true);
  }, 60000);
});

async function mountFrameworkHost(
  framework: "react" | "vue",
  editor: EditorWithGlbImport,
  locale: WorkbenchLocale
): Promise<{ host: HTMLElement; cleanup(): void }> {
  const host = document.createElement("div");
  host.id = "app";
  host.style.width = "100vw";
  host.style.height = "100vh";
  document.body.appendChild(host);

  if (framework === "react") {
    const root = createRoot(host);
    root.render(<ReactWorkbench editor={editor} locale={locale} />);
    await waitForCondition(() => host.querySelector("canvas") !== null, "React canvas");
    return {
      host,
      cleanup() {
        root.unmount();
        editor.dispose();
        host.remove();
      }
    };
  }

  const app: VueApp = createApp(VueWorkbench, {
    editor: markRaw(editor),
    locale
  });
  app.mount(host);
  await waitForCondition(() => host.querySelector("canvas") !== null, "Vue canvas");
  return {
    host,
    cleanup() {
      app.unmount();
      editor.dispose();
      host.remove();
    }
  };
}

/**
 * Builds a valid binary GLB containing two independent mesh nodes:
 * - DoorLeaf (centered at origin so a viewport center click hits it directly)
 * - DoorFrame (offset to +X so it stays independent)
 */
function createDoorAssemblyGlb(): Uint8Array<ArrayBuffer> {
  // Single quad (two triangles) facing +Z, 2x2 units centered at origin.
  const positions = new Float32Array([
    -1, -1, 0,
     1, -1, 0,
     1,  1, 0,
    -1,  1, 0
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const binLength = positions.byteLength + indices.byteLength;
  const binPadded = Math.ceil(binLength / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  new Uint8Array(binBuffer, 0, positions.byteLength).set(new Uint8Array(positions.buffer));
  new Uint8Array(binBuffer, positions.byteLength, indices.byteLength).set(new Uint8Array(indices.buffer));

  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: "DoorLeaf", mesh: 0 },
      { name: "DoorFrame", mesh: 0, translation: [3, 0, 0] }
    ],
    meshes: [
      {
        name: "PanelMesh",
        primitives: [{ attributes: { POSITION: 0 }, indices: 1 }]
      }
    ],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [-1, -1, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR", min: [0], max: [3] }
    ]
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPadded = Math.ceil(jsonBytes.byteLength / 4) * 4;
  const totalLength = 12 + 8 + jsonPadded + 8 + binPadded;
  const glb = new Uint8Array(new ArrayBuffer(totalLength));
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);
  view.setUint32(12, jsonPadded, true);
  view.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPadded; i += 1) glb[20 + i] = 0x20;
  const binOffset = 20 + jsonPadded;
  view.setUint32(binOffset, binPadded, true);
  view.setUint32(binOffset + 4, 0x004e4942, true);
  glb.set(new Uint8Array(binBuffer), binOffset + 8);
  return glb;
}

async function clickByText(host: HTMLElement, label: string): Promise<void> {
  const find = () => [...host.querySelectorAll<HTMLElement>("button, [role='tab']")].find(
    (element) => (element.getAttribute("aria-label") ?? element.textContent ?? "").trim() === label
  );
  await waitForCondition(() => find() !== undefined, `button/tab "${label}"`);
  await userEvent.click(find()!);
}

async function clickTreeItem(host: HTMLElement, label: string): Promise<void> {
  const find = () => [...host.querySelectorAll<HTMLElement>("[role='treeitem']")].find(
    (element) => (element.getAttribute("title") ?? element.textContent ?? "").trim() === label
  );
  await waitForCondition(() => find() !== undefined, `treeitem "${label}"`);
  await userEvent.click(find()!);
}

function findSpinbutton(host: HTMLElement, labelText: string): HTMLInputElement {
  const labels = [...host.querySelectorAll("label")];
  const target = labels.find((label) => (label.textContent ?? "").includes(labelText));
  const input = target?.querySelector<HTMLInputElement>("input");
  expect(input, `Expected input for "${labelText}"`).toBeTruthy();
  return input!;
}

async function waitForCondition(assertion: () => boolean, label: string, timeout = 10_000): Promise<void> {
  const startedAt = performance.now();
  while (performance.now() - startedAt < timeout) {
    if (assertion()) return;
    await waitFrames(1);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function waitFrames(count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}

function installStyles(id: string, blocks: string[]): void {
  document.getElementById(id)?.remove();
  const style = document.createElement("style");
  style.id = id;
  style.textContent = blocks.join("\n");
  document.head.appendChild(style);
}
