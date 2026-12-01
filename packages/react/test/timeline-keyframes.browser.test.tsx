import React from "react";
import { createRoot } from "react-dom/client";
import { createApp, markRaw, type App as VueApp } from "vue";
import { Color, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  createEditor,
  getSceneTimelines,
  ThreeGltfLoaderAdapter,
  type EditorWithGlbImport
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench as ReactWorkbench, type WorkbenchLocale } from "../src/components/EditorWorkbench";
import { EditorWorkbench as VueWorkbench } from "@ek-aiot/3d-editor-vue";
import ReactWorkbenchStyles from "../src/components/workbench.css?raw";
import ReactInspectorStyles from "../src/components/inspector.css?raw";
import VueWorkbenchStyles from "../../vue/src/components/workbench.css?raw";
import VueInspectorStyles from "../../vue/src/components/inspector.css?raw";

describe("property keyframes timeline browser acceptance", () => {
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

  it("authors multi-node property keyframes in React, scrubs deterministically in WebGL, restores edit state, and reopens in Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("timeline-keyframes-browser-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const boxGlb = createSimpleQuadGlb("BoxMesh", 0.5);
    const reactEditor = createEditor();
    expect((await reactEditor.importGlbAsset({
      objectId: "door",
      name: "Door",
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "door-glb", kind: "glb", label: "door.glb", source: boxGlb }
    })).ok).toBe(true);
    expect((await reactEditor.importGlbAsset({
      objectId: "lamp",
      name: "Lamp",
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "lamp-glb", kind: "glb", label: "lamp.glb", source: boxGlb }
    })).ok).toBe(true);

    const reactHost = await mountFrameworkHost("react", reactEditor, "en");
    cleanup = reactHost.cleanup;
    await waitForCondition(
      () => Boolean(reactEditor.getRuntime()?.getNodeTarget("door")) && Boolean(reactEditor.getRuntime()?.getNodeTarget("lamp")),
      "React WebGL objects projected"
    );

    const doorObj = reactEditor.getRuntime()!.getNodeTarget("door")!;
    const lampObj = reactEditor.getRuntime()!.getNodeTarget("lamp")!;
    const lampMesh = findFirstMesh(lampObj)!;
    expect(lampMesh).toBeTruthy();
    const originalLampMat = lampMesh.material as MeshStandardMaterial;

    // Open Timeline dock, create timeline, and add tracks for both nodes.
    await clickByText(reactHost.host, "Timeline");
    await clickByText(reactHost.host, "Create timeline");
    await waitForCondition(() => getSceneTimelines(reactEditor.getSnapshot()).length === 1, "timeline created");

    // Author tracks & keyframes via core public command and UI scrubbing.
    expect(reactEditor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "timeline-1",
        name: "Timeline 1",
        durationSeconds: 2,
        tracks: [
          {
            id: "tr-door-pos",
            kind: "property",
            nodeId: "door",
            property: "position",
            keyframes: [
              { id: "p0", timeSeconds: 0, value: [0, 0, 0] },
              { id: "p1", timeSeconds: 2, value: [4, 2, 0] }
            ]
          },
          {
            id: "tr-door-rot",
            kind: "property",
            nodeId: "door",
            property: "rotation",
            keyframes: [
              { id: "r0", timeSeconds: 0, value: [0, 0, 0] },
              { id: "r1", timeSeconds: 2, value: [0, 90, 0] }
            ]
          },
          {
            id: "tr-door-scale",
            kind: "property",
            nodeId: "door",
            property: "scale",
            keyframes: [
              { id: "s0", timeSeconds: 0, value: [1, 1, 1] },
              { id: "s1", timeSeconds: 2, value: [3, 2, 1] }
            ]
          },
          {
            id: "tr-lamp-color",
            kind: "property",
            nodeId: "lamp",
            property: "color",
            keyframes: [
              { id: "c0", timeSeconds: 0, value: "#ff0000" },
              { id: "c1", timeSeconds: 2, value: "#0000ff" }
            ]
          },
          {
            id: "tr-lamp-opacity",
            kind: "property",
            nodeId: "lamp",
            property: "opacity",
            keyframes: [
              { id: "o0", timeSeconds: 0, value: 1 },
              { id: "o1", timeSeconds: 2, value: 0.2 }
            ]
          }
        ]
      }]
    }).ok).toBe(true);

    // Wait for runtime re-projection after timeline command.
    await waitFrames(4);
    const projectedDoor = reactEditor.getRuntime()!.getNodeTarget("door")!;
    const projectedLampMesh = findFirstMesh(reactEditor.getRuntime()!.getNodeTarget("lamp")!)!;
    const projectedLampOrigMat = projectedLampMesh.material as MeshStandardMaterial;

    // Scrub playhead slider in the real DOM to t=1.
    const slider = reactHost.host.querySelector<HTMLInputElement>("input[type='range'][aria-label='Playhead']")!;
    expect(slider).toBeTruthy();
    setRangeValue(slider, "1");
    await waitForCondition(() => Math.abs(projectedDoor.position.x - 2) < 1e-3, "scrubbed door position to x=2");
    expect(projectedDoor.position.y).toBeCloseTo(1, 3);
    expect(projectedDoor.rotation.y).toBeCloseTo(Math.PI / 4, 3);
    expect(projectedDoor.scale.x).toBeCloseTo(2, 3);
    expect((projectedLampMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.6, 3);
    const expectedMidHex = new Color("#ff0000").lerp(new Color("#0000ff"), 0.5).getHexString();
    expect((projectedLampMesh.material as MeshStandardMaterial).color.getHexString()).toBe(expectedMidHex);

    // Scrub to t=2 and back to t=1 -> consistent result.
    setRangeValue(slider, "2");
    await waitForCondition(() => Math.abs(projectedDoor.position.x - 4) < 1e-3, "scrubbed door position to x=4");
    setRangeValue(slider, "1");
    await waitForCondition(() => Math.abs(projectedDoor.position.x - 2) < 1e-3, "re-scrubbed door position to x=2");
    expect((projectedLampMesh.material as MeshStandardMaterial).color.getHexString()).toBe(expectedMidHex);

    // Stop preview restores exact edit state in WebGL.
    await clickByText(reactHost.host, "Stop preview");
    await waitForCondition(() => reactEditor.getRuntime()?.getTimelinePreviewState?.() === null, "timeline preview stopped");
    expect(projectedDoor.position.toArray()).toEqual([0, 0, 0]);
    expect(projectedDoor.rotation.y).toBeCloseTo(0, 5);
    expect(projectedDoor.scale.toArray()).toEqual([1, 1, 1]);
    expect(projectedLampMesh.material).toBe(projectedLampOrigMat);

    // Export .ek3d and reopen in Vue Workbench with WebGL viewport.
    const exported = reactEditor.exportProject();
    expect(exported.ok).toBe(true);
    reactHost.cleanup();
    cleanup = null;
    reactEditor.dispose();

    const vueEditor = createEditor();
    expect(vueEditor.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getSceneTimelines(vueEditor.getSnapshot())).toHaveLength(1);

    const vueHost = await mountFrameworkHost("vue", vueEditor, "zh-CN");
    cleanup = () => {
      vueHost.cleanup();
      vueEditor.dispose();
    };
    await waitForCondition(
      () => Boolean(vueEditor.getRuntime()?.getNodeTarget("door")) && Boolean(vueEditor.getRuntime()?.getNodeTarget("lamp")),
      "Vue WebGL objects projected"
    );

    await clickByText(vueHost.host, "时间轴");
    const vueSlider = vueHost.host.querySelector<HTMLInputElement>("input[type='range'][aria-label='播放头']")!;
    expect(vueSlider).toBeTruthy();
    const vueDoor = vueEditor.getRuntime()!.getNodeTarget("door")!;
    const vueLampMesh = findFirstMesh(vueEditor.getRuntime()!.getNodeTarget("lamp")!)!;
    const vueLampOrigMat = vueLampMesh.material as MeshStandardMaterial;

    setRangeValue(vueSlider, "1");
    await waitForCondition(() => Math.abs(vueDoor.position.x - 2) < 1e-3, "Vue scrubbed door position to x=2");
    expect(vueDoor.rotation.y).toBeCloseTo(Math.PI / 4, 3);
    expect((vueLampMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.6, 3);

    await clickByText(vueHost.host, "停止预览");
    await waitForCondition(() => vueEditor.getRuntime()?.getTimelinePreviewState?.() === null, "Vue timeline preview stopped");
    expect(vueDoor.position.toArray()).toEqual([0, 0, 0]);
    expect(vueLampMesh.material).toBe(vueLampOrigMat);
    expect(originalLampMat).toBeTruthy();
  }, 30_000);
});

async function mountFrameworkHost(
  framework: "react" | "vue",
  editor: EditorWithGlbImport,
  locale: WorkbenchLocale
): Promise<{ host: HTMLElement; cleanup(): void }> {
  const host = document.createElement("div");
  host.style.width = "100vw";
  host.style.height = "100vh";
  document.body.appendChild(host);

  if (framework === "react") {
    const root = createRoot(host);
    root.render(
      React.createElement(ReactWorkbench, {
        editor,
        defaultLocale: locale,
        loader: new ThreeGltfLoaderAdapter()
      })
    );
    await waitFrames(2);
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
    loader: markRaw(new ThreeGltfLoaderAdapter())
  });
  app.mount(host);
  await waitFrames(2);
  return {
    host,
    cleanup: () => {
      app.unmount();
      host.remove();
    }
  };
}

function setRangeValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function findFirstMesh(root: Object3D): Mesh | null {
  let found: Mesh | null = null;
  root.traverse((child) => {
    if (!found && (child as Mesh).isMesh) {
      found = child as Mesh;
    }
  });
  return found;
}

function createSimpleQuadGlb(meshName: string, halfSize: number): Uint8Array<ArrayBuffer> {
  const positions = new Float32Array([
    -halfSize, -halfSize, 0,
     halfSize, -halfSize, 0,
     halfSize,  halfSize, 0,
    -halfSize,  halfSize, 0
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
    scenes: [{ nodes: [0] }],
    nodes: [{ name: meshName, mesh: 0 }],
    meshes: [
      {
        name: meshName,
        primitives: [{ attributes: { POSITION: 0 }, indices: 1 }]
      }
    ],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [-halfSize, -halfSize, 0], max: [halfSize, halfSize, 0] },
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
