import React from "react";
import { createRoot } from "react-dom/client";
import { createApp, markRaw, type App as VueApp } from "vue";
import { Color, Mesh, MeshStandardMaterial, ShaderMaterial, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  createEditor,
  getNodeAvailableMaterialSlots,
  getSceneTimelines,
  getTimelineActions,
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

  it("sequences camera transition, door rotation, conveyor flow, and GLB clip in React WebGL, scrubs key moments, exports .ek3d, and triggers full presentation demo in Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("timeline-action-sequencing-browser-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const doorGlb = createSimpleQuadGlb("DoorMesh", 0.5);
    const conveyorGlb = createSimpleQuadGlb("ConveyorMesh", 1.2);
    const forkliftGlb = createAnimatedQuadGlb(
      "ForkMesh",
      0.5,
      [0],
      [{ name: "Fork", mesh: 0 }],
      [{
        name: "Lift",
        targetNode: 0,
        path: "translation",
        times: [0, 0.8],
        values: [0, 0, 0, 0, 4, 0]
      }]
    );

    const reactEditor = createEditor();
    expect((await reactEditor.importGlbAsset({
      objectId: "door",
      name: "Door",
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "door-glb", kind: "glb", label: "door.glb", source: doorGlb }
    })).ok).toBe(true);
    expect((await reactEditor.importGlbAsset({
      objectId: "conveyor",
      name: "Conveyor",
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "conveyor-glb", kind: "glb", label: "conveyor.glb", source: conveyorGlb }
    })).ok).toBe(true);
    expect((await reactEditor.importGlbAsset({
      objectId: "forklift",
      name: "Forklift",
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "forklift-glb", kind: "glb", label: "forklift.glb", source: forkliftGlb }
    })).ok).toBe(true);

    expect(reactEditor.dispatch({
      type: "create-camera-view",
      view: {
        id: "cam-workstation",
        name: "Workstation",
        projection: { kind: "perspective", fov: 40 },
        position: [8, 5, 8],
        target: [0, 1, 0],
        near: 0.1,
        far: 200
      }
    }).ok).toBe(true);
    expect(reactEditor.dispatch({
      type: "set-node-motion",
      nodeId: "door",
      motion: {
        id: "door-open",
        kind: "fixed-rotation",
        axis: "y",
        degrees: 90,
        durationSeconds: 0.6,
        easing: "linear"
      }
    }).ok).toBe(true);
    expect(reactEditor.dispatch({
      type: "set-node-motion",
      nodeId: "conveyor",
      motion: {
        id: "conveyor-flow",
        kind: "flow-indicator",
        shape: "linear-plane",
        axis: "x",
        direction: "forward",
        color: "#22c55e",
        speed: 2,
        trigger: { kind: "click" }
      }
    }).ok).toBe(true);
    expect(reactEditor.dispatch({
      type: "set-node-motion",
      nodeId: "forklift",
      motion: {
        id: "forklift-lift",
        kind: "glb-clip",
        clipName: "Lift",
        clipIndex: 0,
        speed: 1
      }
    }).ok).toBe(true);

    expect(reactEditor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-demo",
        name: "Demo Sequence",
        durationSeconds: 1.8,
        tracks: [],
        actions: [
          {
            id: "act-cam",
            kind: "camera-transition",
            cameraViewId: "cam-workstation",
            startTimeSeconds: 0,
            durationSeconds: 0.5,
            easing: "linear"
          },
          {
            id: "act-door",
            kind: "node-motion",
            nodeId: "door",
            motionId: "door-open",
            startTimeSeconds: 0.5
          },
          {
            id: "act-forklift",
            kind: "node-motion",
            nodeId: "forklift",
            motionId: "forklift-lift",
            startTimeSeconds: 0.7
          },
          {
            id: "act-conveyor",
            kind: "node-motion",
            nodeId: "conveyor",
            motionId: "conveyor-flow",
            startTimeSeconds: 1.1
          }
        ]
      }]
    }).ok).toBe(true);

    const reactHost = await mountFrameworkHost("react", reactEditor, "en");
    cleanup = reactHost.cleanup;
    await waitForCondition(
      () => Boolean(reactEditor.getRuntime()?.getNodeTarget("door")) &&
        Boolean(reactEditor.getRuntime()?.getNodeTarget("conveyor")) &&
        Boolean(reactEditor.getRuntime()?.getNodeTarget("forklift")),
      "React WebGL demo objects projected"
    );

    const reactRuntime = reactEditor.getRuntime()!;
    const reactDoor = reactRuntime.getNodeTarget("door")!;
    const reactFork = reactRuntime.getNodeTarget("forklift")!.getObjectByName("Fork")!;
    expect(reactFork).toBeTruthy();
    const initialCamPos = reactRuntime.camera.position.clone();
    const findFlowMesh = (scene: Object3D) => {
      let found: Mesh | null = null;
      scene.traverse((child) => {
        if (child instanceof Mesh && child.userData?.runtimeMotionEffect === "flow-indicator") {
          found = child;
        }
      });
      return found as Mesh | null;
    };

    await clickByText(reactHost.host, "Timeline");
    const slider = reactHost.host.querySelector<HTMLInputElement>("input[type='range'][aria-label='Playhead']")!;
    expect(slider).toBeTruthy();

    // Key moment 1: t=0.25s -> camera halfway, door closed, forklift still at y=0, conveyor off
    setRangeValue(slider, "0.25");
    await waitForCondition(
      () => Math.abs(reactRuntime.camera.position.x - (initialCamPos.x + 8) / 2) < 0.05,
      "camera scrubbed halfway"
    );
    expect(reactDoor.rotation.y).toBeCloseTo(0, 3);
    expect(reactFork.position.y).toBeCloseTo(0, 3);
    expect(findFlowMesh(reactRuntime.scene)).toBeNull();

    // Key moment 2: t=0.8s -> camera at workstation, door halfway (45 deg), forklift started (0.1s into 0.8s => y=0.5), conveyor off
    setRangeValue(slider, "0.8");
    await waitForCondition(() => Math.abs(reactDoor.rotation.y - Math.PI / 4) < 0.05, "door scrubbed halfway");
    expect(reactRuntime.camera.position.x).toBeCloseTo(8, 2);
    expect(reactFork.position.y).toBeCloseTo(0.5, 2);
    expect(findFlowMesh(reactRuntime.scene)).toBeNull();

    // Key moment 3: t=1.5s -> door holds 90 deg, forklift finished y=4, conveyor flow running!
    setRangeValue(slider, "1.5");
    await waitForCondition(() => findFlowMesh(reactRuntime.scene) !== null, "conveyor flow active at t=1.5s");
    expect(reactDoor.rotation.y).toBeCloseTo(Math.PI / 2, 2);
    expect(reactFork.position.y).toBeCloseTo(4, 2);
    const flowPhaseAt15 = (findFlowMesh(reactRuntime.scene)!.material as ShaderMaterial).uniforms.uPhase!.value as number;
    expect(flowPhaseAt15).toBeCloseTo(0.8, 2);

    // Scrub backwards to t=0.25s -> door, forklift, conveyor cleanly revert
    setRangeValue(slider, "0.25");
    await waitForCondition(() => Math.abs(reactFork.position.y) < 0.05, "forklift reverted on backward scrub");
    expect(reactDoor.rotation.y).toBeCloseTo(0, 3);
    expect(findFlowMesh(reactRuntime.scene)).toBeNull();

    // Stop preview restores edit state cleanly
    await clickByText(reactHost.host, "Stop preview");
    await waitForCondition(() => reactRuntime.getTimelinePreviewState?.() === null, "React preview stopped");
    expect(reactRuntime.camera.position.distanceTo(initialCamPos)).toBeCloseTo(0, 2);
    expect(reactDoor.rotation.y).toBeCloseTo(0, 4);
    expect(reactFork.position.y).toBeCloseTo(0, 4);
    expect(findFlowMesh(reactRuntime.scene)).toBeNull();

    // Export .ek3d from React and reopen in Vue Workbench
    const exported = reactEditor.exportProject();
    expect(exported.ok).toBe(true);
    reactHost.cleanup();
    cleanup = null;
    reactEditor.dispose();

    const vueEditor = createEditor();
    expect(vueEditor.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getTimelineActions(getSceneTimelines(vueEditor.getSnapshot())[0])).toHaveLength(4);

    const vueHost = await mountFrameworkHost("vue", vueEditor, "zh-CN");
    cleanup = () => {
      vueHost.cleanup();
      vueEditor.dispose();
    };
    await waitForCondition(
      () => Boolean(vueEditor.getRuntime()?.getNodeTarget("door")) &&
        Boolean(vueEditor.getRuntime()?.getNodeTarget("conveyor")) &&
        Boolean(vueEditor.getRuntime()?.getNodeTarget("forklift")),
      "Vue WebGL demo objects projected"
    );

    const vueRuntime = vueEditor.getRuntime()!;
    const vueDoor = vueRuntime.getNodeTarget("door")!;
    const vueFork = vueRuntime.getNodeTarget("forklift")!.getObjectByName("Fork")!;
    const vueInitialCamPos = vueRuntime.camera.position.clone();

    // Enter Presentation Mode in Vue and trigger the full demo sequence!
    await clickByText(vueHost.host, "展示模式");
    await clickByText(vueHost.host, "播放：Demo Sequence");

    // Wait for real-time WebGL playback to complete camera -> door -> forklift -> conveyor flow
    await waitForCondition(
      () =>
        Math.abs(vueRuntime.camera.position.x - 8) < 0.2 &&
        Math.abs(vueDoor.rotation.y - Math.PI / 2) < 0.1 &&
        Math.abs(vueFork.position.y - 4) < 0.2 &&
        findFlowMesh(vueRuntime.scene) !== null,
      "Vue presentation full sequence played",
      8_000
    );

    // Exit Presentation Mode restores everything cleanly
    await clickByText(vueHost.host, "退出展示");
    await waitForCondition(() => !vueRuntime.isPresentationMode?.(), "Vue presentation exited");
    expect(vueRuntime.camera.position.distanceTo(vueInitialCamPos)).toBeCloseTo(0, 2);
    expect(vueDoor.rotation.y).toBeCloseTo(0, 4);
    expect(vueFork.position.y).toBeCloseTo(0, 4);
    expect(findFlowMesh(vueRuntime.scene)).toBeNull();
  }, 30_000);

  it("sequences multi-slot and windowed UV motions in React WebGL, scrubs deterministically, exports .ek3d, and plays with live flow overrides in Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("timeline-keyframes-browser-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const pipeGlb = createMultiSlotUvBoxGlb("DualPipe", ["ColdSlot", "HotSlot"]);
    const reactEditor = createEditor();
    expect((await reactEditor.importGlbAsset({
      objectId: "pipe",
      name: "Pipe",
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "pipe-glb", kind: "glb", label: "pipe.glb", source: pipeGlb },
      expandImportedTargets: true
    })).ok).toBe(true);

    const slots = getNodeAvailableMaterialSlots(reactEditor.getSnapshot(), "pipe");
    expect(slots.map((slot) => slot.label)).toEqual(["ColdSlot", "HotSlot"]);
    const coldSlotKey = slots[0]!.slotKey;
    const hotSlotKey = slots[1]!.slotKey;

    expect(reactEditor.dispatch({
      type: "set-node-motions",
      nodeId: "pipe",
      motions: [
        {
          id: "uv-cold",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          materialSlotKey: coldSlotKey,
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-hot",
          kind: "uv-motion",
          source: "preset",
          preset: "stripes",
          materialSlotKey: hotSlotKey,
          color: "#f97316",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.4,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-cold-stop",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          materialSlotKey: coldSlotKey,
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "stop"
        }
      ]
    }).ok).toBe(true);

    expect(reactEditor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-uv-demo",
        name: "UV Pipeline",
        durationSeconds: 3,
        tracks: [],
        actions: [
          { id: "a-cold", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold", startTimeSeconds: 0 },
          { id: "a-hot", kind: "node-motion", nodeId: "pipe", motionId: "uv-hot", startTimeSeconds: 0.5, durationSeconds: 1.5 },
          { id: "a-cold-stop", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold-stop", startTimeSeconds: 2.0 }
        ]
      }]
    }).ok).toBe(true);

    const findSlotOverlay = (scene: Object3D, slotKey: string): Mesh | null => {
      let found: Mesh | null = null;
      scene.traverse((child) => {
        if (child instanceof Mesh && child.userData?.runtimeMotionEffect === "uv-motion" && child.userData?.materialSlotKey === slotKey) {
          found = child;
        }
      });
      return found;
    };
    const readOverlayShader = (overlay: Mesh): ShaderMaterial => (
      Array.isArray(overlay.material)
        ? overlay.material.find((mat): mat is ShaderMaterial => mat instanceof ShaderMaterial)!
        : overlay.material as ShaderMaterial
    );

    const reactHost = await mountFrameworkHost("react", reactEditor, "en");
    cleanup = reactHost.cleanup;
    await waitForCondition(
      () => Boolean(reactEditor.getRuntime()?.getNodeTarget("pipe")),
      "React WebGL UV pipe projected"
    );

    const reactRuntime = reactEditor.getRuntime()!;
    await clickByText(reactHost.host, "Timeline");
    const slider = reactHost.host.querySelector<HTMLInputElement>("input[type='range'][aria-label='Playhead']")!;
    expect(slider).toBeTruthy();

    // t=1.5s: ColdSlot (phase 0.75) and HotSlot (elapsed 1.0s -> phase 0.40) both active in WebGL
    setRangeValue(slider, "1.5");
    await waitForCondition(
      () => findSlotOverlay(reactRuntime.scene, coldSlotKey) !== null && findSlotOverlay(reactRuntime.scene, hotSlotKey) !== null,
      "both UV slot overlays rendered at t=1.5s"
    );
    expect(readOverlayShader(findSlotOverlay(reactRuntime.scene, coldSlotKey)!).uniforms.uPhase!.value).toBeCloseTo(0.75, 2);
    expect(readOverlayShader(findSlotOverlay(reactRuntime.scene, hotSlotKey)!).uniforms.uPhase!.value).toBeCloseTo(0.4, 2);

    // t=2.5s: ColdSlot stopped (hidden) and HotSlot outside [0.5, 2.0] window (hidden)
    setRangeValue(slider, "2.5");
    await waitForCondition(
      () => findSlotOverlay(reactRuntime.scene, coldSlotKey) === null && findSlotOverlay(reactRuntime.scene, hotSlotKey) === null,
      "both UV overlays cleared at t=2.5s"
    );

    // Scrub backward to t=1.5s -> deterministic phases restored
    setRangeValue(slider, "1.5");
    await waitForCondition(
      () => findSlotOverlay(reactRuntime.scene, coldSlotKey) !== null && findSlotOverlay(reactRuntime.scene, hotSlotKey) !== null,
      "both UV slot overlays restored on backward scrub"
    );
    expect(readOverlayShader(findSlotOverlay(reactRuntime.scene, coldSlotKey)!).uniforms.uPhase!.value).toBeCloseTo(0.75, 2);

    // Stop preview restores clean edit scene
    await clickByText(reactHost.host, "Stop preview");
    await waitForCondition(() => reactRuntime.getTimelinePreviewState?.() === null, "React UV preview stopped");
    expect(reactRuntime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();

    // Export .ek3d and reopen in Vue zh-CN, trigger in Presentation Mode with live flow-color override
    const exported = reactEditor.exportProject();
    expect(exported.ok).toBe(true);
    reactHost.cleanup();
    cleanup = null;
    reactEditor.dispose();

    const vueEditor = createEditor();
    expect(vueEditor.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getTimelineActions(getSceneTimelines(vueEditor.getSnapshot())[0])).toHaveLength(3);

    const vueHost = await mountFrameworkHost("vue", vueEditor, "zh-CN");
    cleanup = () => {
      vueHost.cleanup();
      vueEditor.dispose();
    };
    await waitForCondition(() => Boolean(vueEditor.getRuntime()?.getNodeTarget("pipe")), "Vue WebGL UV pipe projected");

    const vueRuntime = vueEditor.getRuntime()!;
    await clickByText(vueHost.host, "展示模式");
    await clickByText(vueHost.host, "播放：UV Pipeline");
    await waitForCondition(() => findSlotOverlay(vueRuntime.scene, coldSlotKey) !== null, "Vue presentation UV ColdSlot active");

    vueRuntime.setDataMotionMappings?.([
      { nodeId: "pipe", property: "flow-color", flowMotionIndex: 0, value: null, colorValue: "#ef4444" }
    ]);
    await waitForCondition(
      () => {
        const overlay = findSlotOverlay(vueRuntime.scene, coldSlotKey);
        return overlay !== null && (readOverlayShader(overlay).uniforms.uColor!.value as Color).getHexString() === "ef4444";
      },
      "live flow-color override applied in Vue WebGL presentation"
    );

    await clickByText(vueHost.host, "退出展示");
    await waitForCondition(() => !vueRuntime.isPresentationMode?.(), "Vue UV presentation exited");
    expect(vueRuntime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();
  }, 30_000);
});

async function mountFrameworkHost(
  framework: "react" | "vue",
  editor: EditorWithGlbImport,
  locale: WorkbenchLocale
): Promise<{ host: HTMLElement; cleanup(): void }> {
  window.localStorage.removeItem("ek-aiot.workbench.locale");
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

function createAnimatedQuadGlb(
  meshName: string,
  halfSize: number,
  rootNodes: readonly number[],
  nodes: readonly Record<string, unknown>[],
  clips: readonly {
    name: string;
    targetNode: number;
    path: "translation" | "rotation" | "scale";
    times: readonly number[];
    values: readonly number[];
  }[]
): Uint8Array<ArrayBuffer> {
  const positions = new Float32Array([
    -halfSize, -halfSize, 0,
     halfSize, -halfSize, 0,
     halfSize,  halfSize, 0,
    -halfSize,  halfSize, 0
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const chunks: { bytes: Uint8Array; target?: number }[] = [
    { bytes: new Uint8Array(positions.buffer), target: 34962 },
    { bytes: new Uint8Array(indices.buffer), target: 34963 }
  ];
  const accessors: Record<string, unknown>[] = [
    { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [-halfSize, -halfSize, 0], max: [halfSize, halfSize, 0] },
    { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR", min: [0], max: [3] }
  ];
  const animations: Record<string, unknown>[] = [];
  for (const clip of clips) {
    const timeArr = new Float32Array(clip.times);
    const valArr = new Float32Array(clip.values);
    const timeViewIndex = chunks.length;
    chunks.push({ bytes: new Uint8Array(timeArr.buffer) });
    const valViewIndex = chunks.length;
    chunks.push({ bytes: new Uint8Array(valArr.buffer) });
    const timeAccessorIndex = accessors.length;
    accessors.push({
      bufferView: timeViewIndex,
      componentType: 5126,
      count: clip.times.length,
      type: "SCALAR",
      min: [Math.min(...clip.times)],
      max: [Math.max(...clip.times)]
    });
    const valAccessorIndex = accessors.length;
    accessors.push({
      bufferView: valViewIndex,
      componentType: 5126,
      count: clip.times.length,
      type: clip.path === "rotation" ? "VEC4" : "VEC3"
    });
    animations.push({
      name: clip.name,
      channels: [{ sampler: 0, target: { node: clip.targetNode, path: clip.path } }],
      samplers: [{ input: timeAccessorIndex, interpolation: "LINEAR", output: valAccessorIndex }]
    });
  }
  const bufferViews: Record<string, unknown>[] = [];
  let offset = 0;
  for (const chunk of chunks) {
    offset = Math.ceil(offset / 4) * 4;
    bufferViews.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: chunk.bytes.byteLength,
      ...(chunk.target !== undefined ? { target: chunk.target } : {})
    });
    offset += chunk.bytes.byteLength;
  }
  const binPadded = Math.ceil(offset / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  for (let i = 0; i < chunks.length; i += 1) {
    new Uint8Array(binBuffer, bufferViews[i]!.byteOffset as number, chunks[i]!.bytes.byteLength).set(chunks[i]!.bytes);
  }
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: rootNodes }],
    nodes,
    meshes: [{ name: meshName, primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    animations,
    buffers: [{ byteLength: binPadded }],
    bufferViews,
    accessors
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

function createMultiSlotUvBoxGlb(name: string, materialNames: readonly string[]): Uint8Array<ArrayBuffer> {
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const chunks: { bytes: Uint8Array; target?: number }[] = [
    { bytes: new Uint8Array(indices.buffer), target: 34963 },
    { bytes: new Uint8Array(uvs.buffer), target: 34962 }
  ];
  const accessors: Record<string, unknown>[] = [
    { bufferView: 0, componentType: 5123, count: 6, type: "SCALAR", min: [0], max: [3] },
    { bufferView: 1, componentType: 5126, count: 4, type: "VEC2", min: [0, 0], max: [1, 1] }
  ];
  const primitives: Record<string, unknown>[] = [];
  for (let i = 0; i < materialNames.length; i += 1) {
    const x0 = i * 1.2 - 1.0;
    const x1 = x0 + 1.0;
    const positions = new Float32Array([
      x0, -0.5, 0,
      x1, -0.5, 0,
      x1,  0.5, 0,
      x0,  0.5, 0
    ]);
    const viewIndex = chunks.length;
    chunks.push({ bytes: new Uint8Array(positions.buffer), target: 34962 });
    const posAccessorIndex = accessors.length;
    accessors.push({
      bufferView: viewIndex,
      componentType: 5126,
      count: 4,
      type: "VEC3",
      min: [x0, -0.5, 0],
      max: [x1, 0.5, 0]
    });
    primitives.push({ attributes: { POSITION: posAccessorIndex, TEXCOORD_0: 1 }, indices: 0, material: i });
  }
  const bufferViews: Record<string, unknown>[] = [];
  let offset = 0;
  for (const chunk of chunks) {
    offset = Math.ceil(offset / 4) * 4;
    bufferViews.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: chunk.bytes.byteLength,
      ...(chunk.target !== undefined ? { target: chunk.target } : {})
    });
    offset += chunk.bytes.byteLength;
  }
  const binPadded = Math.ceil(offset / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  for (let i = 0; i < chunks.length; i += 1) {
    new Uint8Array(binBuffer, bufferViews[i]!.byteOffset as number, chunks[i]!.bytes.byteLength).set(chunks[i]!.bytes);
  }
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name: `${name}Mesh`, primitives }],
    materials: materialNames.map((matName) => ({ name: matName })),
    buffers: [{ byteLength: binPadded }],
    bufferViews,
    accessors
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPadded = Math.ceil(jsonBytes.byteLength / 4) * 4;
  const totalLength = 12 + 8 + jsonPadded + 8 + binPadded;
  const glb = new Uint8Array(new ArrayBuffer(totalLength));
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLength, true);
  dv.setUint32(12, jsonPadded, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPadded; i += 1) glb[20 + i] = 0x20;
  const binOffset = 20 + jsonPadded;
  dv.setUint32(binOffset, binPadded, true);
  dv.setUint32(binOffset + 4, 0x004e4942, true);
  glb.set(new Uint8Array(binBuffer), binOffset + 8);
  return glb;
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
