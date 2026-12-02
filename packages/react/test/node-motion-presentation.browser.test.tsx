import React from "react";
import { createRoot } from "react-dom/client";
import { createApp, markRaw, type App as VueApp } from "vue";
import { ClampToEdgeWrapping, Mesh, MeshStandardMaterial, Points, RepeatWrapping, Vector3, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  buildDataConfigProblems,
  buildSaveDataConnectionCommand,
  buildSaveDataObjectBindingCommand,
  buildSaveDataQueryCommand,
  createDefaultDataQueryUpdatePolicy,
  createEditor,
  getNodeAvailableMaterialSlots,
  getNodeMotions,
  ThreeGltfLoaderAdapter,
  type DataRequestExecutor,
  type DataResponseDescriptor,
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
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "door-glb", kind: "glb", label: "door.glb", source: doorGlb }
    });
    expect(imported.ok, "import real door GLB").toBe(true);
    const leafId = Object.values(authorEditor.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "DoorLeaf"
    )!.id;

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
      const centerPos = { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
      await userEvent.dragAndDrop(canvas, canvas, {
        sourcePosition: centerPos,
        targetPosition: { x: centerPos.x + 75, y: centerPos.y }
      });
      await waitFrames(4);
      expect(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI), `${framework} drag does not open door`).toBeLessThan(0.5);

      // Reset camera back so the door panel is centered, then click the door to open it to 90° and hold it open.
      runtime.resetCamera();
      await waitFrames(2);
      await userEvent.click(canvas, { position: centerPos });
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
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "machine-glb", kind: "glb", label: "machine.glb", source: glb }
    });
    expect(imported.ok).toBe(true);
    const leafId = Object.values(author.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "DoorLeaf"
    )!.id;
    const frameId = Object.values(author.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "DoorFrame"
    )!.id;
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
    await runtime.project();
    const leaf = runtime.getNodeTarget(leafId)!;
    const leafBase = leaf.quaternion.clone();
    expect(runtime.startNodeMotionPreview?.(leafId)).toBe(true);
    await waitForCondition(() => leaf.quaternion.angleTo(leafBase) > 0.1, "legacy spin rotates");
    runtime.stopNodeMotionPreview?.();
    expect(leaf.quaternion.equals(leafBase)).toBe(true);

    // Preview ping-pong-translation and stop.
    reopened.dispatch({ type: "select-node", nodeId: frameId });
    await runtime.project();
    const frameObj = runtime.getNodeTarget(frameId)!;
    const frameBase = frameObj.position.clone();
    expect(runtime.startNodeMotionPreview?.(frameId)).toBe(true);
    await waitForCondition(() => frameObj.position.distanceTo(frameBase) > 0.05, "legacy ping-pong translates");
    runtime.stopNodeMotionPreview?.();
    expect(frameObj.position.equals(frameBase)).toBe(true);
  }, 60000);

  it("authors one-way translation, playback, scene-load, and separate click target (button -> cylinder) across React and Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-one-way-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const stationGlb = createStationAssemblyGlb();
    const authorEditor = createEditor();
    const imported = await authorEditor.importGlbAsset({
      objectId: "station",
      name: "Station",
      expandImportedTargets: true,
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "station-glb", kind: "glb", label: "station.glb", source: stationGlb }
    });
    expect(imported.ok, "import station GLB").toBe(true);
    const nodes = Object.values(authorEditor.getSnapshot().nodes);
    const buttonId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "StartButton")!.id;
    const cylinderId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "Cylinder")!.id;
    const sliderId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "AutoSlider")!.id;

    // 1. Author Cylinder (click StartButton -> one-way +1.5 Y) and AutoSlider (scene-load -> ping-pong -1 X) in React Workbench.
    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => authorEditor.getRuntime()?.getNodeMotionPreviewState?.(cylinderId) === "ready",
      "Cylinder runtime target ready"
    );

    await clickTreeItem(authorHost.host, "Cylinder");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add one-way translation");
    await waitForCondition(() => Boolean(authorEditor.getSnapshot().nodes[cylinderId] && "motion" in authorEditor.getSnapshot().nodes[cylinderId]!), "one-way translation created");

    await selectComboboxOption(authorHost.host, "Parent axis", "y");
    const distanceInput = findSpinbutton(authorHost.host, "Distance (units)");
    await userEvent.clear(distanceInput);
    await userEvent.fill(distanceInput, "1.5");
    await userEvent.keyboard("{Enter}");
    const durationInput = findSpinbutton(authorHost.host, "Duration (s)");
    await userEvent.clear(durationInput);
    await userEvent.fill(durationInput, "0.2");
    await userEvent.keyboard("{Enter}");
    await selectComboboxOption(authorHost.host, "Trigger object", buttonId);

    await waitForCondition(() => {
      const node = authorEditor.getSnapshot().nodes[cylinderId];
      return node?.kind === "imported" &&
        node.motion?.kind === "one-way-translation" &&
        node.motion.axis === "y" &&
        node.motion.distance === 1.5 &&
        node.motion.durationSeconds === 0.2 &&
        node.motion.trigger?.kind === "click" &&
        node.motion.trigger.targetNodeId === buttonId;
    }, "cylinder motion committed");

    // Edit preview reaches endpoint and holds; Stop restores base position.
    const authorCylinder = authorEditor.getRuntime()!.getNodeTarget(cylinderId)!;
    const authorCylinderBase = authorCylinder.position.clone();
    await clickByText(authorHost.host, "Preview");
    await waitForCondition(
      () => Math.abs(authorCylinder.position.y - (authorCylinderBase.y + 1.5)) < 0.05,
      "cylinder preview reaches endpoint"
    );
    await clickByText(authorHost.host, "Stop");
    await waitForCondition(
      () => authorCylinder.position.distanceTo(authorCylinderBase) < 0.01,
      "cylinder preview stop restores base position"
    );

    // Configure AutoSlider with scene-load auto-start and ping-pong playback.
    await clickTreeItem(authorHost.host, "AutoSlider");
    await clickByText(authorHost.host, "Add one-way translation");
    const sliderDistance = findSpinbutton(authorHost.host, "Distance (units)");
    await userEvent.clear(sliderDistance);
    await userEvent.fill(sliderDistance, "-1");
    await userEvent.keyboard("{Enter}");
    const sliderDuration = findSpinbutton(authorHost.host, "Duration (s)");
    await userEvent.clear(sliderDuration);
    await userEvent.fill(sliderDuration, "0.2");
    await userEvent.keyboard("{Enter}");
    await selectComboboxOption(authorHost.host, "Easing", "linear");
    await selectComboboxOption(authorHost.host, "Playback", "ping-pong");
    await selectComboboxOption(authorHost.host, "Trigger", "scene-load");

    await waitForCondition(() => {
      const node = authorEditor.getSnapshot().nodes[sliderId];
      return node?.kind === "imported" &&
        node.motion?.kind === "one-way-translation" &&
        node.motion.distance === -1 &&
        node.motion.playback?.mode === "ping-pong" &&
        node.motion.trigger?.kind === "scene-load";
    }, "slider motion committed");

    // Export .ek3d from React host.
    const exported = authorEditor.exportProject();
    expect(exported.ok, "export station .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // 2. Reopen in both React (en) and Vue (zh-CN) with real WebGL viewports and verify triggers & playback.
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      expect(reopened.importProject(new Uint8Array(packageBytes)).ok, `${framework} import station .ek3d`).toBe(true);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.(cylinderId) === "ready",
        `${framework} station ready`
      );
      const cylinder = runtime.getNodeTarget(cylinderId)!;
      const slider = runtime.getNodeTarget(sliderId)!;
      const cylinderBase = cylinder.position.clone();
      const sliderBase = slider.position.clone();
      const snapshotBefore = reopened.getSnapshot();
      const canvas = mounted.host.querySelector("canvas")!;

      // Enter presentation mode: AutoSlider starts automatically via scene-load; Cylinder waits for StartButton click.
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
      await waitForCondition(
        () => Math.abs(slider.position.x - sliderBase.x) > 0.1,
        `${framework} AutoSlider auto-starts on scene-load`
      );
      expect(cylinder.position.distanceTo(cylinderBase), `${framework} cylinder waits for button click`).toBeLessThan(0.01);

      // Click StartButton (centered at origin) in viewport -> Cylinder moves +1.5 Y and holds.
      const rect = canvas.getBoundingClientRect();
      await userEvent.click(canvas, { position: { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) } });
      await waitForCondition(
        () => Math.abs(cylinder.position.y - (cylinderBase.y + 1.5)) < 0.05,
        `${framework} StartButton click extends Cylinder to +1.5 Y`
      );
      await waitFrames(4);
      expect(cylinder.position.y).toBeCloseTo(cylinderBase.y + 1.5, 1);
      expect(reopened.getSnapshot()).toBe(snapshotBefore);

      // Exit presentation mode restores both nodes cleanly.
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation mode`);
      expect(cylinder.position.distanceTo(cylinderBase)).toBeLessThan(0.01);
      expect(slider.position.distanceTo(sliderBase)).toBeLessThan(0.01);
      expect(reopened.getSnapshot()).toBe(snapshotBefore);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("plays parallel fan spin + color transition, independent node motion, and mid-open door close handoff across React and Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-parallel-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const glb = createParallelSceneGlb();
    const author = createEditor();
    const imported = await author.importGlbAsset({
      objectId: "cell",
      name: "Cell",
      expandImportedTargets: true,
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "cell-glb", kind: "glb", label: "cell.glb", source: glb }
    });
    expect(imported.ok, "import parallel cell GLB").toBe(true);
    const nodes = Object.values(author.getSnapshot().nodes);
    const bladeId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "FanBlade")!.id;
    const doorId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "DoorLeaf")!.id;
    const indicatorId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "Indicator")!.id;

    // 1. Author FanBlade's dual motions (spin + color) via the real React Workbench UI and preview material restore.
    const authorHost = await mountFrameworkHost("react", author, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => author.getRuntime()?.getNodeMotionPreviewState?.(bladeId) === "ready",
      "FanBlade runtime target ready"
    );

    await clickTreeItem(authorHost.host, "FanBlade");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add continuous spin");
    await clickByText(authorHost.host, "Add material transition");
    await waitForCondition(() => getNodeMotions(author.getSnapshot().nodes[bladeId]).length === 2, "two motions added on FanBlade");

    const cards = () => [...authorHost.host.querySelectorAll<HTMLElement>("[data-motion-index]")];
    await selectComboboxOption(cards()[0]!, "Trigger", "scene-load");
    const matDuration = findSpinbutton(cards()[1]!, "Duration (s)");
    await userEvent.clear(matDuration);
    await userEvent.fill(matDuration, "0.2");
    await userEvent.keyboard("{Enter}");
    await selectComboboxOption(cards()[1]!, "Easing", "linear");
    await selectComboboxOption(cards()[1]!, "Trigger", "scene-load");
    await waitForCondition(() => {
      const list = getNodeMotions(author.getSnapshot().nodes[bladeId]);
      return list.length === 2 && list[0]?.trigger?.kind === "scene-load" && list[1]?.durationSeconds === 0.2;
    }, "FanBlade motions committed");

    // Preview FanBlade material transition independently and verify edit material restores on Stop.
    const authorBladeMesh = findFirstMesh(author.getRuntime()!.getNodeTarget(bladeId)!)!;
    const authorBladeBaseMat = authorBladeMesh.material;
    await clickByText(cards()[1]!, "Preview");
    await waitForCondition(
      () => (authorBladeMesh.material as MeshStandardMaterial).color.getHex() === 0xef4444,
      "FanBlade material edit preview reaches #ef4444"
    );
    await clickByText(cards()[1]!, "Stop");
    await waitForCondition(
      () => authorBladeMesh.material === authorBladeBaseMat,
      "FanBlade material edit preview stop restores original material"
    );

    // Configure DoorLeaf open (+90°) and close (0°) motions plus independent Indicator motion.
    expect(author.dispatch({
      type: "set-node-motions",
      nodeId: doorId,
      motions: [
        { id: "open", kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1.0, easing: "linear" },
        { id: "close", kind: "fixed-rotation", axis: "y", degrees: 0, durationSeconds: 0.25, easing: "linear" }
      ]
    }).ok).toBe(true);
    expect(author.dispatch({
      type: "set-node-motion",
      nodeId: indicatorId,
      motion: { kind: "one-way-translation", axis: "y", distance: 1.2, durationSeconds: 0.2, easing: "linear", trigger: { kind: "scene-load" } }
    }).ok).toBe(true);

    const exported = author.exportProject();
    expect(exported.ok, "export parallel .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // 2. Reopen in both React (en) and Vue (zh-CN) with real WebGL viewports and verify parallel + handoff playback.
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      expect(reopened.importProject(new Uint8Array(packageBytes)).ok, `${framework} import parallel .ek3d`).toBe(true);
      expect(getNodeMotions(reopened.getSnapshot().nodes[bladeId])).toHaveLength(2);
      expect(getNodeMotions(reopened.getSnapshot().nodes[doorId])).toHaveLength(2);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(() => runtime.getNodeMotionPreviewState?.(bladeId) === "ready", `${framework} parallel scene ready`);

      const bladeObj = runtime.getNodeTarget(bladeId)!;
      const bladeMesh = findFirstMesh(bladeObj)!;
      const bladeBaseMat = bladeMesh.material;
      const bladeBaseQuat = bladeObj.quaternion.clone();
      const doorObj = runtime.getNodeTarget(doorId)!;
      const doorBaseQuat = doorObj.quaternion.clone();
      const indicatorObj = runtime.getNodeTarget(indicatorId)!;
      const indicatorBasePos = indicatorObj.position.clone();
      const snapshotBefore = reopened.getSnapshot();

      // Enter presentation mode: FanBlade spins + turns red while Indicator translates in parallel.
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
      await waitForCondition(
        () =>
          bladeObj.quaternion.angleTo(bladeBaseQuat) > 0.15 &&
          (bladeMesh.material as MeshStandardMaterial).color.getHex() === 0xef4444 &&
          Math.abs(indicatorObj.position.y - (indicatorBasePos.y + 1.2)) < 0.05,
        `${framework} FanBlade spins + changes color while Indicator moves in parallel`
      );

      // Door opens partially, then Close takes over from current angle and returns cleanly to 0°.
      expect(runtime.triggerPresentationNode?.(doorId, "open")).toBe(true);
      await waitForCondition(
        () => {
          const deg = doorObj.quaternion.angleTo(doorBaseQuat) * (180 / Math.PI);
          return deg > 12 && deg < 70;
        },
        `${framework} door starts opening`
      );
      const angleAtHandoff = doorObj.quaternion.angleTo(doorBaseQuat) * (180 / Math.PI);
      expect(runtime.triggerPresentationNode?.(doorId, "close")).toBe(true);
      await waitForCondition(
        () => doorObj.quaternion.angleTo(doorBaseQuat) * (180 / Math.PI) < 0.5,
        `${framework} door reverses from ${angleAtHandoff.toFixed(1)} deg to closed (0 deg)`
      );
      // Confirm interrupted Open motion does not keep pulling the door back open.
      await waitFrames(8);
      expect(doorObj.quaternion.angleTo(doorBaseQuat) * (180 / Math.PI)).toBeLessThan(0.5);
      expect(reopened.getSnapshot()).toBe(snapshotBefore);

      // Exit presentation mode restores all transforms and materials cleanly.
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation mode`);
      expect(bladeObj.quaternion.angleTo(bladeBaseQuat)).toBeLessThan(0.01);
      expect(bladeMesh.material).toBe(bladeBaseMat);
      expect(doorObj.quaternion.angleTo(doorBaseQuat)).toBeLessThan(0.01);
      expect(indicatorObj.position.distanceTo(indicatorBasePos)).toBeLessThan(0.01);
      expect(reopened.getSnapshot()).toBe(snapshotBefore);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("authors elastic scale motion, previews and resets, and plays pop-in and looping scale in parallel with color across React and Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-scale-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const glb = createScaleSceneGlb();
    const author = createEditor();
    const imported = await author.importGlbAsset({
      objectId: "markers",
      name: "Markers",
      expandImportedTargets: true,
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "markers-glb", kind: "glb", label: "markers.glb", source: glb }
    });
    expect(imported.ok, "import scale scene GLB").toBe(true);
    const nodes = Object.values(author.getSnapshot().nodes);
    const beaconId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "Beacon")!.id;
    const triggerBtnId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "TriggerButton")!.id;
    const popMarkerId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "PopMarker")!.id;

    // 1. Author scale motion via React Workbench UI, preview elastic pop-in, and verify Stop resets base transform.
    const authorHost = await mountFrameworkHost("react", author, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => author.getRuntime()?.getNodeMotionPreviewState?.(beaconId) === "ready",
      "Beacon runtime target ready"
    );

    await clickTreeItem(authorHost.host, "Beacon");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add scale");
    await waitForCondition(() => getNodeMotions(author.getSnapshot().nodes[beaconId]).length === 1, "scale motion added on Beacon");

    await selectComboboxOption(authorHost.host, "Scale origin", "bottom");
    const durationInput = findSpinbutton(authorHost.host, "Duration (s)");
    await userEvent.clear(durationInput);
    await userEvent.fill(durationInput, "0.6");
    await userEvent.keyboard("{Enter}");
    await waitForCondition(() => {
      const m = getNodeMotions(author.getSnapshot().nodes[beaconId])[0];
      return m?.kind === "scale" && m.origin === "bottom" && m.durationSeconds === 0.6 && m.easing === "ease-out-elastic";
    }, "Beacon elastic scale committed");

    // Preview elastic scale and verify overshoot (> 1.05) then clean Stop reset.
    const authorBeacon = author.getRuntime()!.getNodeTarget(beaconId)!;
    const authorBeaconBasePos = authorBeacon.position.clone();
    const authorBeaconBaseScale = authorBeacon.scale.clone();
    let observedOvershoot = false;
    await clickByText(authorHost.host, "Preview");
    await waitForCondition(() => {
      if (authorBeacon.scale.y > 1.05) observedOvershoot = true;
      return observedOvershoot;
    }, "Beacon elastic preview overshoots above 1.05");
    await clickByText(authorHost.host, "Stop");
    await waitForCondition(
      () =>
        authorBeacon.scale.distanceTo(authorBeaconBaseScale) < 0.001 &&
        authorBeacon.position.distanceTo(authorBeaconBasePos) < 0.001,
      "Beacon preview stop restores base scale and position"
    );

    // Update Beacon to looping ping-pong scale + parallel color transition on scene-load.
    expect(author.dispatch({
      type: "set-node-motions",
      nodeId: beaconId,
      motions: [
        {
          kind: "scale",
          fromScale: 1,
          toScale: 1.35,
          origin: "bottom",
          durationSeconds: 0.25,
          easing: "ease-out-back",
          playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" },
          trigger: { kind: "scene-load" }
        },
        {
          kind: "material-transition",
          property: "color",
          color: "#ef4444",
          durationSeconds: 0.2,
          easing: "linear",
          trigger: { kind: "scene-load" }
        }
      ]
    }).ok).toBe(true);

    // Configure PopMarker for single elastic pop-in triggered by clicking TriggerButton.
    expect(author.dispatch({
      type: "set-node-motion",
      nodeId: popMarkerId,
      motion: {
        kind: "scale",
        fromScale: 0,
        toScale: 1.2,
        origin: "bottom",
        durationSeconds: 0.25,
        easing: "ease-out-elastic",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "click", targetNodeId: triggerBtnId }
      }
    }).ok).toBe(true);

    const exported = author.exportProject();
    expect(exported.ok, "export scale .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // 2. Reopen exact .ek3d in both React (en) and Vue (zh-CN) hosts and verify presentation mode.
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      expect(reopened.importProject(new Uint8Array(packageBytes)).ok, `${framework} import scale .ek3d`).toBe(true);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(() => runtime.getNodeMotionPreviewState?.(beaconId) === "ready", `${framework} scale scene ready`);

      const beaconObj = runtime.getNodeTarget(beaconId)!;
      const beaconMesh = findFirstMesh(beaconObj)!;
      const beaconBaseMat = beaconMesh.material;
      const beaconBasePos = beaconObj.position.clone();
      const beaconBaseScale = beaconObj.scale.clone();
      const popObj = runtime.getNodeTarget(popMarkerId)!;
      const popBasePos = popObj.position.clone();
      const popBaseScale = popObj.scale.clone();
      const snapshotBefore = reopened.getSnapshot();
      const canvas = mounted.host.querySelector("canvas")!;

      // Enter presentation mode: Beacon loops scale AND changes color in parallel; PopMarker waits for TriggerButton click.
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
      await waitForCondition(
        () =>
          beaconObj.scale.y > 1.1 &&
          (beaconMesh.material as MeshStandardMaterial).color.getHex() === 0xef4444,
        `${framework} Beacon scales and changes color in parallel`
      );
      expect(popObj.scale.distanceTo(popBaseScale), `${framework} PopMarker waits for click`).toBeLessThan(0.01);

      // Click TriggerButton (centered at origin) -> PopMarker plays single elastic pop-in to 1.2 and holds!
      const rect = canvas.getBoundingClientRect();
      await userEvent.click(canvas, { position: { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) } });
      await waitForCondition(
        () => Math.abs(popObj.scale.y - 1.2) < 0.05,
        `${framework} TriggerButton click pops PopMarker to 1.2`
      );
      await waitFrames(4);
      expect(popObj.scale.y).toBeCloseTo(1.2, 1);
      expect(reopened.getSnapshot()).toBe(snapshotBefore);

      // Exit presentation mode restores transforms and edit material cleanly.
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation mode`);
      expect(beaconObj.scale.distanceTo(beaconBaseScale)).toBeLessThan(0.001);
      expect(beaconObj.position.distanceTo(beaconBasePos)).toBeLessThan(0.001);
      expect(beaconMesh.material).toBe(beaconBaseMat);
      expect(popObj.scale.distanceTo(popBaseScale)).toBeLessThan(0.001);
      expect(popObj.position.distanceTo(popBasePos)).toBeLessThan(0.001);
      expect(reopened.getSnapshot()).toBe(snapshotBefore);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("drives valve real-time mapping, temperature threshold alarm, and channel ownership from live telemetry fixtures across React and Vue hosts", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-device-data-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const valveGlb = createValveStationGlb();
    const authorEditor = createEditor({
      credentials: [{ ref: "plant-api-key", label: "Plant API Key", available: true }]
    });
    const imported = await authorEditor.importGlbAsset({
      objectId: "valve-station",
      name: "Valve Station",
      expandImportedTargets: true,
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "valve-station-glb", kind: "glb", label: "valve-station.glb", source: valveGlb }
    });
    expect(imported.ok, "import valve station GLB").toBe(true);

    const valveHandleId = Object.values(authorEditor.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "ValveHandle"
    )!.id;
    const alarmBeaconId = Object.values(authorEditor.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "AlarmBeacon"
    )!.id;

    // Configure connection (with auth credential), telemetry query, and object binding on owner object.
    const connCmd = buildSaveDataConnectionCommand(authorEditor.getSnapshot(), {
      id: "conn-plant",
      name: "Plant Telemetry API",
      baseUrl: "https://telemetry.plant.local",
      auth: { kind: "api-key", credentialRef: "plant-api-key", headerName: "X-Api-Key" },
      headers: {},
      timeoutMs: 5_000
    });
    expect(connCmd.ok).toBe(true);
    expect(authorEditor.dispatch(connCmd.ok ? connCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

    const queryCmd = buildSaveDataQueryCommand(authorEditor.getSnapshot(), {
      id: "query-valve-realtime",
      connectionId: "conn-plant",
      name: "Valve Realtime",
      path: "/api/devices/realtime",
      parameters: [],
      updatePolicy: createDefaultDataQueryUpdatePolicy(),
      mapping: {
        mode: "array",
        root: [{ kind: "key", key: "items" }],
        identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
        displayName: [{ kind: "key", key: "deviceName" }],
        observedAt: null,
        sourceQuality: null,
        properties: [
          {
            key: "temperature",
            label: "Temperature",
            type: "number",
            nullable: false,
            unit: "°C",
            source: [{ kind: "key", key: "metrics" }, { kind: "key", key: "temperature" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          },
          {
            key: "valveOpening",
            label: "Valve Opening",
            type: "number",
            nullable: false,
            unit: "%",
            source: [{ kind: "key", key: "metrics" }, { kind: "key", key: "valveOpening" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          }
        ]
      }
    });
    expect(queryCmd.ok).toBe(true);
    expect(authorEditor.dispatch(queryCmd.ok ? queryCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

    const bindingCmd = buildSaveDataObjectBindingCommand(authorEditor.getSnapshot(), {
      objectNodeId: "valve-station",
      queryId: "query-valve-realtime",
      deviceId: "valve-01",
      enabled: true,
      details: [{ key: "temperature" }, { key: "valveOpening" }]
    });
    expect(bindingCmd.ok).toBe(true);
    expect(authorEditor.dispatch(bindingCmd.ok ? bindingCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

    // Author motions in the real React Workbench UI:
    // 1. ValveHandle: real-time mapping (valveOpening 0-100% -> 0-90° Y), competing click fixed-rotation, and parallel click lift
    // 2. AlarmBeacon: highlight alarm triggered by temperature > 80
    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => authorEditor.getRuntime()?.getNodeMotionPreviewState?.(valveHandleId) === "ready",
      "ValveHandle ready"
    );

    await clickTreeItem(authorHost.host, "ValveHandle");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add real-time mapping");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes[valveHandleId]).length === 1, "mapping added");
    await selectComboboxOption(authorHost.host, "Device field", "valveOpening");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes[valveHandleId])[0];
      return m?.kind === "data-mapping" && m.propertyKey === "valveOpening";
    }, "valveOpening selected");

    await clickByText(authorHost.host, "Add fixed-angle rotation");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes[valveHandleId]).length === 2, "competing rotation added");
    await clickByText(authorHost.host, "Add one-way translation");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes[valveHandleId]).length === 3, "parallel translation added");

    const liftCard = authorHost.host.querySelectorAll<HTMLElement>("[data-motion-index]")[2]!;
    await selectComboboxOption(liftCard, "Parent axis", "y");
    const liftDuration = findSpinbutton(liftCard, "Duration (s)");
    await userEvent.clear(liftDuration);
    await userEvent.fill(liftDuration, "0.2");
    await userEvent.keyboard("{Enter}");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes[valveHandleId])[2];
      return m?.kind === "one-way-translation" && m.axis === "y" && m.durationSeconds === 0.2;
    }, "lift configured");

    await clickTreeItem(authorHost.host, "AlarmBeacon");
    await clickByText(authorHost.host, "Add material transition");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes[alarmBeaconId]).length === 1, "alarm added");
    await selectComboboxOption(authorHost.host, "Material property", "highlight");
    await selectComboboxOption(authorHost.host, "Trigger", "data-condition");
    await selectComboboxOption(authorHost.host, "Device field", "temperature");
    const threshold = findSpinbutton(authorHost.host, "Threshold");
    await userEvent.clear(threshold);
    await userEvent.fill(threshold, "80");
    await userEvent.keyboard("{Enter}");
    const alarmDuration = findSpinbutton(authorHost.host, "Duration (s)");
    await userEvent.clear(alarmDuration);
    await userEvent.fill(alarmDuration, "0.2");
    await userEvent.keyboard("{Enter}");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes[alarmBeaconId])[0];
      return m?.kind === "material-transition" &&
        m.property === "highlight" &&
        m.durationSeconds === 0.2 &&
        m.trigger?.kind === "data-condition" &&
        m.trigger.propertyKey === "temperature" &&
        m.trigger.value === 80;
    }, "alarm condition configured");

    // Export .ek3d from React host
    const exported = authorEditor.exportProject();
    expect(exported.ok, "export valve station .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // Reopen exact .ek3d in both React (en) and Vue (zh-CN) hosts with real telemetry fixture
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      let fixtureTemperature = 45;
      let fixtureOpening = 42;
      const telemetryExecutor: DataRequestExecutor = async (request): Promise<DataResponseDescriptor> => {
        expect(request.credentialRef).toBe("plant-api-key");
        return {
          status: 200,
          body: JSON.stringify({
            items: [
              {
                deviceId: "valve-01",
                deviceName: "Main Control Valve",
                metrics: { temperature: fixtureTemperature, valveOpening: fixtureOpening }
              }
            ]
          })
        };
      };

      const reopened = createEditor();
      const restored = reopened.importProject(new Uint8Array(packageBytes));
      expect(restored.ok, `${framework} import valve .ek3d`).toBe(true);
      expect(restored.outcome, `${framework} requires host credential reconnect`).toEqual({
        kind: "reconnect",
        missingCredentialCount: 1
      });

      // Standard host data connection flow: provide executor + credential
      reopened.getDataService!().setHostCapabilities({
        executor: telemetryExecutor,
        credentials: [{ ref: "plant-api-key", label: "Plant API Key", available: true }],
        authRevision: 1
      });

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.(valveHandleId) === "ready",
        `${framework} ValveHandle ready`
      );
      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

      const handleObj = runtime.getNodeTarget(valveHandleId)!;
      const beaconObj = runtime.getNodeTarget(alarmBeaconId)!;
      const beaconMesh = findFirstMesh(beaconObj)!;
      const baseQuat = handleObj.quaternion.clone();
      const basePosY = handleObj.position.y;
      const beaconBaseMat = beaconMesh.material;
      const angleDeg = () => handleObj.quaternion.angleTo(baseQuat) * (180 / Math.PI);

      // Enter presentation mode -> initial telemetry arrives (temp=45, opening=42 -> 37.8°)
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
      await waitForCondition(() => Math.abs(angleDeg() - 37.8) < 0.5, `${framework} valve angle maps 42% to 37.8 deg`);
      expect(beaconMesh.material, `${framework} alarm inactive below threshold`).toBe(beaconBaseMat);

      // Click ValveHandle at viewport center: mapped rotation stays at 37.8°, while parallel lift (+1 Y) plays!
      runtime.resetCamera();
      await waitFrames(2);
      const rect = canvas.getBoundingClientRect();
      await userEvent.click(canvas, { position: { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) } });
      await waitForCondition(
        () => Math.abs(handleObj.position.y - (basePosY + 1)) < 0.05,
        `${framework} parallel translation completes on click`
      );
      expect(angleDeg(), `${framework} click does not override mapped rotation`).toBeCloseTo(37.8, 1);

      // Next telemetry reading arrives: temperature rises 45 -> 86 (> 80 triggers alarm!), opening updates 42 -> 80 (72°)
      fixtureTemperature = 86;
      fixtureOpening = 80;
      await reopened.getDataService!().refreshPreview();
      await waitForCondition(() => Math.abs(angleDeg() - 72) < 0.5, `${framework} valve angle updates to 72 deg`);
      await waitForCondition(
        () => (beaconMesh.material as MeshStandardMaterial).emissive.getHex() === 0xf59e0b,
        `${framework} alarm highlight triggers on threshold crossing`
      );

      // Exit presentation mode cleanly restores base pose, authored material, and stops auto-started preview
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
      expect(angleDeg(), `${framework} valve rotation restored`).toBeLessThan(0.5);
      expect(handleObj.position.y, `${framework} valve position restored`).toBeCloseTo(basePosY, 2);
      expect(beaconMesh.material, `${framework} alarm material restored`).toBe(beaconBaseMat);
      expect(reopened.getDataService!().getObjectDataState().preview.enabled).toBe(false);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("authors turning AGV path cruise and 42% live path positioning, previews and restores, then replays after .ek3d restore in React and Vue", async () => {
    const agvFleetGlb = buildMultiMeshGlb([
      { name: "AgvCruise", translation: [-1, 0, -2], halfSize: 0.4, color: [0.2, 0.55, 0.9, 1] },
      { name: "AgvLive", translation: [1, 0, -2], halfSize: 0.4, color: [0.15, 0.75, 0.45, 1] }
    ]);
    const authorEditor = createEditor();
    const loader = new ThreeGltfLoaderAdapter();
    const imported = await authorEditor.importGlbAsset({
      objectId: "agv-fleet",
      name: "AGV Fleet",
      expandImportedTargets: true,
      asset: { id: "agv-fleet-glb", kind: "glb", label: "agv-fleet.glb", source: agvFleetGlb },
      loader
    });
    expect(imported.ok).toBe(true);

    const agvCruiseId = Object.values(authorEditor.getSnapshot().nodes).find((n) => n.name === "AgvCruise")!.id;
    const agvLiveId = Object.values(authorEditor.getSnapshot().nodes).find((n) => n.name === "AgvLive")!.id;

    const connCmd = buildSaveDataConnectionCommand(authorEditor.getSnapshot(), {
      id: "conn-fleet",
      name: "Fleet API",
      baseUrl: "https://fleet.plant.local",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 5_000
    });
    expect(connCmd.ok && authorEditor.dispatch(connCmd.command).ok).toBe(true);
    const queryCmd = buildSaveDataQueryCommand(authorEditor.getSnapshot(), {
      id: "query-fleet",
      connectionId: "conn-fleet",
      name: "AGV Position",
      path: "/api/agv/position",
      parameters: [],
      updatePolicy: createDefaultDataQueryUpdatePolicy(),
      mapping: {
        mode: "array",
        root: [{ kind: "key", key: "items" }],
        identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
        displayName: null,
        observedAt: null,
        sourceQuality: null,
        properties: [{
          key: "progress",
          label: "Route Progress",
          type: "number",
          nullable: false,
          unit: "%",
          source: [{ kind: "key", key: "progress" }],
          transform: { kind: "raw" },
          range: null,
          allowed: null
        }]
      }
    });
    expect(queryCmd.ok && authorEditor.dispatch(queryCmd.command).ok).toBe(true);
    const bindingCmd = buildSaveDataObjectBindingCommand(authorEditor.getSnapshot(), {
      objectNodeId: "agv-fleet",
      queryId: "query-fleet",
      deviceId: "agv-01",
      enabled: true,
      details: [{ key: "progress" }]
    });
    expect(bindingCmd.ok && authorEditor.dispatch(bindingCmd.command).ok).toBe(true);

    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => authorEditor.getRuntime()?.getNodeMotionPreviewState?.(agvCruiseId) === "ready",
      "AgvCruise ready"
    );

    const fillNumber = async (input: HTMLInputElement, value: string) => {
      await userEvent.clear(input);
      await userEvent.fill(input, value);
      await userEvent.keyboard("{Enter}");
    };
    const findByAriaLabel = (container: HTMLElement, label: string) => {
      const el = container.querySelector<HTMLInputElement>(`input[aria-label='${label}']`);
      expect(el, `Expected input "${label}"`).toBeTruthy();
      return el!;
    };

    // 1. Author AgvCruise: L-shaped route (0,0,0) -> (4,0,0) -> (4,0,4), speed=16 (0.5s), orientToPath=true, scene-load
    await clickTreeItem(authorHost.host, "AgvCruise");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add path motion");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes[agvCruiseId]).length === 1, "cruise path added");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 1 X"), "0");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 1 Z"), "0");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 2 X"), "4");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 2 Z"), "0");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 3 X"), "4");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 3 Z"), "4");
    await selectComboboxOption(authorHost.host, "Timing mode", "speed");
    await fillNumber(findSpinbutton(authorHost.host, "Speed (units/s)"), "16");
    const cruiseOrient = authorHost.host.querySelector<HTMLElement>("[role='switch'][aria-label='Orient along path']")!;
    await userEvent.click(cruiseOrient);
    await selectComboboxOption(authorHost.host, "Trigger", "scene-load");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes[agvCruiseId])[0];
      return m?.kind === "path" &&
        m.timingMode === "speed" &&
        m.speed === 16 &&
        m.orientToPath &&
        m.trigger?.kind === "scene-load" &&
        m.waypoints[2]?.[0] === 4 &&
        m.waypoints[2]?.[2] === 4;
    }, "cruise path configured");

    // Edit preview of AgvCruise reaches end of route, then Stop restores edit position [-1, 0, -2]
    const authorCruiseObj = authorEditor.getRuntime()!.getNodeTarget(agvCruiseId)!;
    const cruiseBasePos = authorCruiseObj.position.clone();
    await clickByText(authorHost.host, "Preview");
    await waitForCondition(
      () => Math.abs(authorCruiseObj.position.x - 4) < 0.1 && Math.abs(authorCruiseObj.position.z - 4) < 0.1,
      "cruise edit preview reaches (4,0,4)"
    );
    await clickByText(authorHost.host, "Stop");
    await waitForCondition(
      () => authorCruiseObj.position.distanceTo(cruiseBasePos) < 0.01,
      "cruise edit preview restores edit position"
    );

    // 2. Author AgvLive: L-shaped route + real-time path-progress mapping
    await clickTreeItem(authorHost.host, "AgvLive");
    await clickByText(authorHost.host, "Add path motion");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes[agvLiveId]).length === 1, "live path added");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 1 X"), "0");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 1 Z"), "0");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 2 X"), "4");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 2 Z"), "0");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 3 X"), "4");
    await fillNumber(findByAriaLabel(authorHost.host, "Waypoint 3 Z"), "4");
    const liveOrient = authorHost.host.querySelector<HTMLElement>("[role='switch'][aria-label='Orient along path']")!;
    await userEvent.click(liveOrient);

    await clickByText(authorHost.host, "Add real-time mapping");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes[agvLiveId]).length === 2, "live mapping added");
    const liveMapCard = authorHost.host.querySelectorAll<HTMLElement>("[data-motion-index]")[1]!;
    await selectComboboxOption(liveMapCard, "Target property", "path-progress");
    await selectComboboxOption(liveMapCard, "Device field", "progress");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes[agvLiveId])[1];
      return m?.kind === "data-mapping" && m.property === "path-progress" && m.propertyKey === "progress";
    }, "live path-progress mapping configured");

    // Export .ek3d from React host
    const exported = authorEditor.exportProject();
    expect(exported.ok, "export AGV .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // Reopen exact .ek3d in both React (en) and Vue (zh-CN) hosts
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      let fixtureProgress = 42;
      const fleetExecutor: DataRequestExecutor = async (): Promise<DataResponseDescriptor> => ({
        status: 200,
        body: JSON.stringify({ items: [{ deviceId: "agv-01", progress: fixtureProgress }] })
      });

      const reopened = createEditor({ executor: fleetExecutor });
      const restored = reopened.importProject(new Uint8Array(packageBytes));
      expect(restored.ok, `${framework} import AGV .ek3d`).toBe(true);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.(agvCruiseId) === "ready",
        `${framework} AgvCruise ready`
      );
      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

      const cruiseObj = runtime.getNodeTarget(agvCruiseId)!;
      const liveObj = runtime.getNodeTarget(agvLiveId)!;
      const cruiseEditPos = cruiseObj.position.clone();
      const liveEditPos = liveObj.position.clone();
      const forwardOf = (obj: Object3D) => new Vector3(0, 0, 1).applyQuaternion(obj.quaternion);

      // Enter presentation mode:
      // - AgvCruise auto-plays around corner to (4, 0, 4) facing +Z
      // - AgvLive positions at 42% -> (3.36, 0, 0) facing +X
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation active`);
      await waitForCondition(
        () => Math.abs(cruiseObj.position.x - 4) < 0.05 && Math.abs(cruiseObj.position.z - 4) < 0.05,
        `${framework} AgvCruise completes turning route`
      );
      expect(forwardOf(cruiseObj).x, `${framework} AgvCruise turned away from +X`).toBeCloseTo(0, 2);
      expect(forwardOf(cruiseObj).z, `${framework} AgvCruise faces +Z after turn`).toBeCloseTo(1, 2);

      await waitForCondition(
        () => Math.abs(liveObj.position.x - 3.36) < 0.05 && Math.abs(liveObj.position.z) < 0.05,
        `${framework} AgvLive at 42% (3.36, 0, 0)`
      );
      expect(forwardOf(liveObj).x, `${framework} AgvLive faces +X on leg 1`).toBeCloseTo(1, 2);

      // Update live progress past turn to 75% -> (4, 0, 2) facing +Z!
      fixtureProgress = 75;
      await reopened.getDataService!().refreshPreview();
      await waitForCondition(
        () => Math.abs(liveObj.position.x - 4) < 0.05 && Math.abs(liveObj.position.z - 2) < 0.05,
        `${framework} AgvLive at 75% (4, 0, 2)`
      );
      expect(forwardOf(liveObj).x, `${framework} AgvLive turned after corner`).toBeCloseTo(0, 2);
      expect(forwardOf(liveObj).z, `${framework} AgvLive faces +Z on leg 2`).toBeCloseTo(1, 2);

      // Exit presentation mode restores both AGVs to edit state
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
      expect(cruiseObj.position.distanceTo(cruiseEditPos), `${framework} AgvCruise restored`).toBeLessThan(0.01);
      expect(liveObj.position.distanceTo(liveEditPos), `${framework} AgvLive restored`).toBeLessThan(0.01);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("authors marker follow and Y-constrained sensor look-at, previews and restores, then tracks after .ek3d restore and recovers from missing target in React and Vue", async () => {
    const unitGlb = buildQuadAssemblyGlb(0.4, [{ name: "Body", mesh: 0 }], [0], "UnitMesh");
    const authorEditor = createEditor();
    const loader = new ThreeGltfLoaderAdapter();

    for (const [objectId, name, position] of [
      ["moving-unit", "MovingUnit", [0, 0, 0]],
      ["status-marker", "StatusMarker", [0, 1.5, 0]],
      ["sensor-head", "SensorHead", [0, 0, -3]]
    ] as const) {
      const imported = await authorEditor.importGlbAsset({
        objectId,
        name,
        asset: { id: `${objectId}-glb`, kind: "glb", label: `${objectId}.glb`, source: unitGlb },
        loader
      });
      expect(imported.ok).toBe(true);
      if (position[0] !== 0 || position[1] !== 0 || position[2] !== 0) {
        expect(authorEditor.dispatch({
          type: "set-node-transform",
          nodeId: objectId,
          transform: { position: [...position], rotation: [0, 0, 0], scale: [1, 1, 1] }
        }).ok).toBe(true);
      }
    }

    // MovingUnit travels in 3D from (0,0,0) to (4,1.5,4) in 0.4s on presentation enter
    expect(authorEditor.dispatch({
      type: "set-node-motion",
      nodeId: "moving-unit",
      motion: {
        id: "unit-route",
        kind: "path",
        waypoints: [[0, 0, 0], [4, 1.5, 4]],
        startProgress: 0,
        endProgress: 1,
        timingMode: "duration",
        durationSeconds: 0.4,
        speed: 4,
        orientToPath: false,
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "scene-load" }
      }
    }).ok).toBe(true);

    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => authorEditor.getRuntime()?.getNodeMotionPreviewState?.("status-marker") === "ready",
      "StatusMarker ready"
    );

    const fillNumber = async (input: HTMLInputElement, value: string) => {
      await userEvent.clear(input);
      await userEvent.fill(input, value);
      await userEvent.keyboard("{Enter}");
    };

    // 1. Author StatusMarker follow motion: target=MovingUnit, axes=xz, offset=[0.5, *, -0.5], damping=0.05
    await clickTreeItem(authorHost.host, "StatusMarker");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add follow target");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes["status-marker"]).length === 1, "follow added");
    await selectComboboxOption(authorHost.host, "Target object", "moving-unit");
    await selectComboboxOption(authorHost.host, "Follow axes", "xz");
    await fillNumber(findSpinbutton(authorHost.host, "Offset X"), "0.5");
    await fillNumber(findSpinbutton(authorHost.host, "Offset Z"), "-0.5");
    await fillNumber(findSpinbutton(authorHost.host, "Damping (s)"), "0.05");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes["status-marker"])[0];
      return m?.kind === "follow" &&
        m.targetNodeId === "moving-unit" &&
        m.axes === "xz" &&
        m.offset[0] === 0.5 &&
        m.offset[2] === -0.5 &&
        m.damping === 0.05;
    }, "follow configured");

    // Edit preview of StatusMarker moves to (0.5, 1.5, -0.5) and restores to (0, 1.5, 0) on Stop
    const authorMarkerObj = authorEditor.getRuntime()!.getNodeTarget("status-marker")!;
    const markerBasePos = authorMarkerObj.position.clone();
    await clickByText(authorHost.host, "Preview");
    await waitForCondition(
      () => Math.abs(authorMarkerObj.position.x - 0.5) < 0.05 && Math.abs(authorMarkerObj.position.z - (-0.5)) < 0.05,
      "marker edit preview reaches offset"
    );
    expect(authorMarkerObj.position.y).toBeCloseTo(1.5, 2);
    await clickByText(authorHost.host, "Stop");
    await waitForCondition(
      () => authorMarkerObj.position.distanceTo(markerBasePos) < 0.01,
      "marker edit preview restores base position"
    );

    // 2. Author SensorHead look-at motion: target=MovingUnit, axis=y, forwardAxis=+z, damping=0.05
    await clickTreeItem(authorHost.host, "SensorHead");
    await clickByText(authorHost.host, "Add look-at target");
    await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes["sensor-head"]).length === 1, "look-at added");
    await selectComboboxOption(authorHost.host, "Target object", "moving-unit");
    await selectComboboxOption(authorHost.host, "Rotation axis", "y");
    await fillNumber(findSpinbutton(authorHost.host, "Damping (s)"), "0.05");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes["sensor-head"])[0];
      return m?.kind === "look-at" && m.targetNodeId === "moving-unit" && m.axis === "y" && m.damping === 0.05;
    }, "look-at configured");

    // Export .ek3d from React host
    const exported = authorEditor.exportProject();
    expect(exported.ok, "export follow/look-at .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // Reopen exact .ek3d in both React (en) and Vue (zh-CN) hosts
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      const restored = reopened.importProject(new Uint8Array(packageBytes));
      expect(restored.ok, `${framework} import follow/look-at .ek3d`).toBe(true);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.("status-marker") === "ready" &&
          runtime.getNodeMotionPreviewState?.("sensor-head") === "ready",
        `${framework} follow/look-at targets ready`
      );
      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

      const markerObj = runtime.getNodeTarget("status-marker")!;
      const sensorObj = runtime.getNodeTarget("sensor-head")!;
      const markerEditPos = markerObj.position.clone();
      const forwardOf = (obj: Object3D) => new Vector3(0, 0, 1).applyQuaternion(obj.quaternion);

      // Presentation mode: MovingUnit reaches (4, 1.5, 4); StatusMarker tracks XZ to (4.5, 1.5, 3.5);
      // SensorHead at (0, 0, -3) turns strictly around Y toward (4, 0, 4) -> horizontal dir (4, 0, 7) normalized!
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation active`);
      await waitForCondition(
        () => Math.abs(markerObj.position.x - 4.5) < 0.08 && Math.abs(markerObj.position.z - 3.5) < 0.08,
        `${framework} StatusMarker tracks MovingUnit with relative offset`
      );
      expect(markerObj.position.y, `${framework} StatusMarker keeps Y on XZ follow`).toBeCloseTo(1.5, 2);

      const horizLen = Math.hypot(4, 7);
      await waitForCondition(() => {
        const fwd = forwardOf(sensorObj);
        return Math.abs(fwd.x - 4 / horizLen) < 0.05 && Math.abs(fwd.z - 7 / horizLen) < 0.05;
      }, `${framework} SensorHead aims horizontally at MovingUnit`);
      expect(forwardOf(sensorObj).y, `${framework} SensorHead stays level on Y-only look-at`).toBeCloseTo(0, 2);

      // Exit presentation mode restores edit transforms
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
      expect(markerObj.position.distanceTo(markerEditPos), `${framework} StatusMarker restored`).toBeLessThan(0.01);
      expect(forwardOf(sensorObj).z, `${framework} SensorHead restored`).toBeCloseTo(1, 2);

      // Delete target temporarily -> locate missing-target warning in Motion panel, then undo to recover!
      await clickTreeItem(mounted.host, "SensorHead");
      await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
      expect(reopened.dispatch({ type: "delete-nodes", nodeIds: ["moving-unit"] }).ok).toBe(true);
      const expectedWarning = locale === "en"
        ? "The referenced target object is currently unavailable. Restore it or choose another target."
        : "引用的目标对象暂时不可用，请恢复该对象或重新选择目标。";
      await waitForCondition(
        () => Boolean(mounted.host.textContent?.includes(expectedWarning)),
        `${framework} displays missing target warning`
      );
      expect(reopened.undo().ok).toBe(true);
      await waitForCondition(
        () => !mounted.host.textContent?.includes(expectedWarning) &&
          runtime.getNodeMotionPreviewState?.("sensor-head", 0) === "ready",
        `${framework} recovers after target restored`
      );

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("authors multi-clip forklift GLB animations, previews and restores, plays via click after .ek3d restore, and diagnoses missing clips on asset replacement in React and Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-presentation-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const forkliftGlb = createAnimatedForkliftBrowserGlb();
    const replacementGlb = createForkliftReplacementBrowserGlb();
    const authorEditor = createEditor();
    const imported = await authorEditor.importGlbAsset({
      objectId: "forklift",
      name: "Forklift",
      expandImportedTargets: true,
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "forklift-glb", kind: "glb", label: "forklift.glb", source: forkliftGlb }
    });
    expect(imported.ok, "import animated forklift GLB").toBe(true);
    const forkNodeId = Object.values(authorEditor.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "Fork"
    )!.id;
    const mastNodeId = Object.values(authorEditor.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "Mast"
    )!.id;

    // 1. Author LiftForks (2x speed, once + hold) + TiltMast (2x speed, once + hold) on Forklift in React Workbench
    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => authorEditor.getRuntime()?.getNodeMotionPreviewState?.("forklift") === "ready",
      "Forklift runtime target ready"
    );

    await clickTreeItem(authorHost.host, "Forklift");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add GLB animation clip");
    await waitForCondition(
      () => getNodeMotions(authorEditor.getSnapshot().nodes.forklift).length === 1,
      "first glb-clip added"
    );

    const card0 = () => authorHost.host.querySelector<HTMLElement>("[data-motion-index='0']")!;
    const speed0 = findSpinbutton(card0(), "Playback speed");
    await userEvent.clear(speed0);
    await userEvent.fill(speed0, "2");
    await userEvent.keyboard("{Enter}");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes.forklift)[0];
      return m?.kind === "glb-clip" && m.clipName === "LiftForks" && m.speed === 2;
    }, "LiftForks configured");

    // Add second clip (TiltMast) on the same Forklift object to verify multi-clip selection + parallel playback
    await clickByText(authorHost.host, "Add GLB animation clip");
    await waitForCondition(
      () => getNodeMotions(authorEditor.getSnapshot().nodes.forklift).length === 2,
      "second glb-clip added"
    );
    const card1 = () => authorHost.host.querySelector<HTMLElement>("[data-motion-index='1']")!;
    await selectComboboxOption(card1(), "Animation clip", "animations/1");
    const speed1 = findSpinbutton(card1(), "Playback speed");
    await userEvent.clear(speed1);
    await userEvent.fill(speed1, "2");
    await userEvent.keyboard("{Enter}");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes.forklift)[1];
      return m?.kind === "glb-clip" && m.clipName === "TiltMast" && m.speed === 2;
    }, "TiltMast configured");

    // Preview LiftForks in edit mode -> Fork lifts to y = 2; Stop restores edit pose y = 0
    const authorFork = authorEditor.getRuntime()!.getNodeTarget(forkNodeId)!;
    const authorMast = authorEditor.getRuntime()!.getNodeTarget(mastNodeId)!;
    const authorBaseMastQuat = authorMast.quaternion.clone();
    await clickByText(card0(), "Preview");
    await waitForCondition(
      () => Math.abs(authorFork.position.y - 2) < 0.08,
      "edit preview lifts Fork to y = 2"
    );
    await clickByText(card0(), "Stop");
    await waitForCondition(
      () => Math.abs(authorFork.position.y) < 0.02,
      "edit preview stop restores Fork to y = 0"
    );
    expect(authorMast.quaternion.angleTo(authorBaseMastQuat)).toBeLessThan(0.01);

    // Export .ek3d from React Workbench
    const exported = authorEditor.exportProject();
    expect(exported.ok, "export forklift .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // 2. Reopen in both React (en) and Vue (zh-CN) hosts with real WebGL viewports
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      const restored = reopened.importProject(new Uint8Array(packageBytes));
      expect(restored.ok, `${framework} import forklift .ek3d`).toBe(true);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.("forklift", 0) === "ready" &&
          runtime.getNodeMotionPreviewState?.("forklift", 1) === "ready",
        `${framework} forklift clips ready`
      );

      const forkObj = runtime.getNodeTarget(forkNodeId)!;
      const mastObj = runtime.getNodeTarget(mastNodeId)!;
      const baseMastQuat = mastObj.quaternion.clone();
      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

      // Enter presentation mode and click the Forklift in the WebGL viewport to trigger LiftForks + TiltMast
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation active`);

      const rect = canvas.getBoundingClientRect();
      const centerPos = { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
      await userEvent.click(canvas, { position: centerPos });

      await waitForCondition(
        () => Math.abs(forkObj.position.y - 2) < 0.08 &&
          Math.abs(mastObj.quaternion.angleTo(baseMastQuat) * (180 / Math.PI) - 30) < 2,
        `${framework} click triggers LiftForks + TiltMast in parallel and holds at end`
      );

      // Exit presentation mode restores edit pose cleanly
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
      expect(forkObj.position.y, `${framework} Fork restored`).toBeCloseTo(0, 2);
      expect(mastObj.quaternion.angleTo(baseMastQuat), `${framework} Mast restored`).toBeLessThan(0.01);

      // Replace GLB asset with a version missing LiftForks/TiltMast -> displays missing-clip warning, preserves config, recovers on restore
      await clickTreeItem(mounted.host, "Forklift");
      await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
      const reimported = await reopened.reimportGlbAsset({
        assetId: "forklift-glb",
        ownerObjectId: "forklift",
        source: replacementGlb,
        loader: new ThreeGltfLoaderAdapter()
      });
      expect(reimported.ok, `${framework} reimport replacement GLB`).toBe(true);
      const expectedWarning = locale === "en"
        ? "The referenced GLB animation clip is unavailable in the current model. Restore the asset or choose another clip."
        : "引用的 GLB 动画片段在当前模型中不可用，请恢复资源或重新选择片段。";
      await waitForCondition(
        () => Boolean(mounted.host.textContent?.includes(expectedWarning)),
        `${framework} displays missing clip warning`
      );
      expect(getNodeMotions(reopened.getSnapshot().nodes.forklift)).toMatchObject([
        { kind: "glb-clip", clipName: "LiftForks", clipIndex: 0, speed: 2 },
        { kind: "glb-clip", clipName: "TiltMast", clipIndex: 1, speed: 2 }
      ]);

      const restoredOriginal = await reopened.reimportGlbAsset({
        assetId: "forklift-glb",
        ownerObjectId: "forklift",
        source: forkliftGlb,
        loader: new ThreeGltfLoaderAdapter()
      });
      expect(restoredOriginal.ok, `${framework} restore original forklift GLB`).toBe(true);
      await waitForCondition(
        () => !mounted.host.textContent?.includes(expectedWarning) &&
          runtime.getNodeMotionPreviewState?.("forklift", 0) === "ready",
        `${framework} recovers after original forklift GLB restored`
      );

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("authors multi-part motor explode and reassemble, previews and restores, toggles via viewport click after .ek3d restore, and recovers from missing parts in React and Vue", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-presentation-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const motorV1 = buildQuadAssemblyGlb(
      1.5,
      [
        { name: "Housing", translation: [0, 0, 0], children: [4] },
        { name: "TopCover", translation: [0, 0.6, 0], children: [5] },
        { name: "Rotor", translation: [0, 0, 0], children: [6] },
        { name: "BottomCap", translation: [0, -0.6, 0], children: [7] },
        { name: "HousingPlate", mesh: 0 },
        { name: "TopCoverPlate", mesh: 0 },
        { name: "RotorPlate", mesh: 0 },
        { name: "BottomCapPlate", mesh: 0 }
      ],
      [0, 1, 2, 3],
      "MotorPartMesh"
    );
    const motorV2MissingCap = buildQuadAssemblyGlb(
      1.5,
      [
        { name: "Housing", translation: [0, 0, 0], children: [3] },
        { name: "TopCover", translation: [0, 0.6, 0], children: [4] },
        { name: "Rotor", translation: [0, 0, 0], children: [5] },
        { name: "HousingPlate", mesh: 0 },
        { name: "TopCoverPlate", mesh: 0 },
        { name: "RotorPlate", mesh: 0 }
      ],
      [0, 1, 2],
      "MotorPartMesh"
    );

    const authorEditor = createEditor();
    const imported = await authorEditor.importGlbAsset({
      objectId: "motor",
      name: "Motor",
      expandImportedTargets: true,
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "motor-glb", kind: "glb", label: "motor.glb", source: motorV1 }
    });
    expect(imported.ok, "import motor assembly GLB").toBe(true);
    const authorSnap = authorEditor.getSnapshot();
    const coverId = Object.values(authorSnap.nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "TopCover"
    )!.id;
    const rotorId = Object.values(authorSnap.nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "Rotor"
    )!.id;
    const capId = Object.values(authorSnap.nodes).find(
      (node) => node.kind === "imported" && node.source?.kind === "node" && node.name === "BottomCap"
    )!.id;

    // 1. Author explode motion in React Workbench
    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    await waitForCondition(
      () => authorEditor.getRuntime()?.getNodeMotionPreviewState?.("motor") === "ready",
      "Motor runtime target ready"
    );

    await clickTreeItem(authorHost.host, "Motor");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add explode & reassemble");
    await waitForCondition(
      () => getNodeMotions(authorEditor.getSnapshot().nodes.motor).length === 1,
      "explode motion added"
    );

    const card = () => authorHost.host.querySelector<HTMLElement>("[data-motion-index='0']")!;
    // Remove Housing (part #1) so Housing stays stationary as the click anchor while TopCover, Rotor, BottomCap explode
    await clickByText(card(), "Remove part 1");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes.motor)[0];
      return m?.kind === "explode" && m.parts.length === 3 &&
        m.parts[0]?.nodeId === coverId &&
        m.parts[1]?.nodeId === rotorId &&
        m.parts[2]?.nodeId === capId;
    }, "three movable motor parts configured");

    const fillNumber = async (input: HTMLInputElement, value: string) => {
      await userEvent.clear(input);
      await userEvent.fill(input, value);
      await userEvent.keyboard("{Enter}");
    };
    const findByAria = (label: string) => {
      const input = card().querySelector<HTMLInputElement>(`input[aria-label='${label}']`);
      expect(input, `Expected input aria-label="${label}"`).toBeTruthy();
      return input!;
    };

    await fillNumber(findSpinbutton(card(), "Duration (s)"), "0.18");
    await fillNumber(findSpinbutton(card(), "Part stagger (s)"), "0.05");
    // Configure TopCover (+Y, 1.8), Rotor (+X, 1.2), BottomCap (-Y, 1.0)
    await fillNumber(findByAria("Part 1 direction Y"), "1");
    await fillNumber(findByAria("Part 1 direction X"), "0");
    await fillNumber(findByAria("Part 1 distance"), "1.8");
    await fillNumber(findByAria("Part 2 direction X"), "1");
    await fillNumber(findByAria("Part 2 direction Y"), "0");
    await fillNumber(findByAria("Part 2 distance"), "1.2");
    await fillNumber(findByAria("Part 3 direction Y"), "-1");
    await fillNumber(findByAria("Part 3 direction Z"), "0");
    await fillNumber(findByAria("Part 3 distance"), "1.0");

    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes.motor)[0];
      return m?.kind === "explode" &&
        m.durationSeconds === 0.18 &&
        m.staggerSeconds === 0.05 &&
        m.parts[0]?.distance === 1.8 &&
        m.parts[1]?.distance === 1.2 &&
        m.parts[2]?.distance === 1.0 &&
        m.parts[2]?.direction[1] === -1;
    }, "explode parameters committed");

    // Edit preview separates all 3 parts; Stop restores exact edit poses
    const authorCover = authorEditor.getRuntime()!.getNodeTarget(coverId)!;
    const authorRotor = authorEditor.getRuntime()!.getNodeTarget(rotorId)!;
    const authorCap = authorEditor.getRuntime()!.getNodeTarget(capId)!;
    await clickByText(card(), "Preview");
    await waitForCondition(
      () => Math.abs(authorCover.position.y - 2.4) < 0.08 &&
        Math.abs(authorRotor.position.x - 1.2) < 0.08 &&
        Math.abs(authorCap.position.y - (-1.6)) < 0.08,
      "edit preview explodes all 3 motor parts"
    );
    await clickByText(card(), "Stop");
    await waitForCondition(
      () => Math.abs(authorCover.position.y - 0.6) < 0.02 &&
        Math.abs(authorRotor.position.x) < 0.02 &&
        Math.abs(authorCap.position.y - (-0.6)) < 0.02,
      "edit preview stop restores all 3 parts to edit poses"
    );

    // Export .ek3d from React Workbench
    const exported = authorEditor.exportProject();
    expect(exported.ok, "export motor explode .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // 2. Reopen exact .ek3d in both React (en) and Vue (zh-CN) hosts with real WebGL viewports
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      const restored = reopened.importProject(new Uint8Array(packageBytes));
      expect(restored.ok, `${framework} import motor explode .ek3d`).toBe(true);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.("motor", 0) === "ready",
        `${framework} motor explode ready`
      );

      const coverObj = runtime.getNodeTarget(coverId)!;
      const rotorObj = runtime.getNodeTarget(rotorId)!;
      const capObj = runtime.getNodeTarget(capId)!;
      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

      // Enter presentation mode and click Motor in the WebGL viewport:
      // Click 1 -> explodes parts; Click 2 -> reassembles back to exact base poses!
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation active`);

      const rect = canvas.getBoundingClientRect();
      const centerPos = { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
      await userEvent.click(canvas, { position: centerPos });

      await waitForCondition(
        () => Math.abs(coverObj.position.y - 2.4) < 0.08 &&
          Math.abs(rotorObj.position.x - 1.2) < 0.08 &&
          Math.abs(capObj.position.y - (-1.6)) < 0.08,
        `${framework} first click explodes motor parts`
      );

      await userEvent.click(canvas, { position: centerPos });
      await waitForCondition(
        () => Math.abs(coverObj.position.y - 0.6) < 0.05 &&
          Math.abs(rotorObj.position.x) < 0.05 &&
          Math.abs(capObj.position.y - (-0.6)) < 0.05,
        `${framework} second click reassembles motor parts back to base poses`
      );

      // Explode once more then exit presentation mode -> restores edit poses cleanly
      await userEvent.click(canvas, { position: centerPos });
      await waitForCondition(
        () => Math.abs(coverObj.position.y - 2.4) < 0.08,
        `${framework} third click explodes again`
      );
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
      expect(coverObj.position.y, `${framework} TopCover restored`).toBeCloseTo(0.6, 2);
      expect(rotorObj.position.x, `${framework} Rotor restored`).toBeCloseTo(0, 2);
      expect(capObj.position.y, `${framework} BottomCap restored`).toBeCloseTo(-0.6, 2);

      // Replace GLB with version missing BottomCap -> displays missing-part warning, preserves config, recovers on restore
      await clickTreeItem(mounted.host, "Motor");
      await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
      const reimported = await reopened.reimportGlbAsset({
        assetId: "motor-glb",
        ownerObjectId: "motor",
        source: motorV2MissingCap,
        loader: new ThreeGltfLoaderAdapter()
      });
      expect(reimported.ok, `${framework} reimport motor without BottomCap`).toBe(true);
      const expectedWarning = locale === "en"
        ? "One or more explode parts are currently unavailable or cannot be transformed independently. Restore or replace them."
        : "有一个或多个展开部件暂时无法解析或无法独立变换，请恢复或重新选择部件。";
      await waitForCondition(
        () => Boolean(mounted.host.textContent?.includes(expectedWarning)),
        `${framework} displays missing explode part warning`
      );
      expect(getNodeMotions(reopened.getSnapshot().nodes.motor)).toMatchObject([
        {
          kind: "explode",
          parts: [
            { nodeId: coverId, distance: 1.8 },
            { nodeId: rotorId, distance: 1.2 },
            { nodeId: capId, distance: 1.0 }
          ]
        }
      ]);

      const restoredOriginal = await reopened.reimportGlbAsset({
        assetId: "motor-glb",
        ownerObjectId: "motor",
        source: motorV1,
        loader: new ThreeGltfLoaderAdapter()
      });
      expect(restoredOriginal.ok, `${framework} restore original motor GLB`).toBe(true);
      await waitForCondition(
        () => !mounted.host.textContent?.includes(expectedWarning) &&
          runtime.getNodeMotionPreviewState?.("motor", 0) === "ready",
        `${framework} recovers after original motor GLB restored`
      );

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("authors scan-light and pipe/conveyor flow-indicator, updates flow speed and color from live device data in presentation, and round-trips .ek3d across React and Vue", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error");
    try {
    installStyles("ek-browser-react-styles", [ReactWorkbenchStyles, ReactInspectorStyles]);
    const equipmentGlb = createBoxMeshBrowserGlb("ScannerUnit", [2, 3, 2]);
    const pipeGlb = createBoxMeshBrowserGlb("ConveyorPipe", [5, 0.8, 0.8]);

    let telemetry = { flowRate: 25, temperature: 30 };
    const createExecutor = (): DataRequestExecutor => async () => ({
      ok: true,
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        deviceId: "pipe-01",
        flowRate: telemetry.flowRate,
        temperature: telemetry.temperature
      })
    } as DataResponseDescriptor);

    const author = createEditor({ executor: createExecutor() });
    const importEq = await author.importGlbAsset({
      objectId: "equipment",
      name: "Equipment",
      asset: { id: "equipment-glb", kind: "glb", label: "equipment.glb", source: equipmentGlb },
      loader: new ThreeGltfLoaderAdapter()
    });
    expect(importEq.ok).toBe(true);
    const importPipe = await author.importGlbAsset({
      objectId: "pipe",
      name: "PipeLine",
      asset: { id: "pipe-glb", kind: "glb", label: "pipe.glb", source: pipeGlb },
      loader: new ThreeGltfLoaderAdapter()
    });
    expect(importPipe.ok).toBe(true);
    expect(author.dispatch({
      type: "set-transform",
      objectId: "pipe",
      transform: { position: [0, -1.8, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
    }).ok).toBe(true);

    const connCmd = buildSaveDataConnectionCommand(author.getSnapshot(), {
      id: "conn-flow",
      name: "Flow API",
      baseUrl: "https://telemetry.example.com",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 5000
    });
    expect(connCmd.ok && author.dispatch(connCmd.command).ok).toBe(true);
    const queryCmd = buildSaveDataQueryCommand(author.getSnapshot(), {
      id: "query-flow",
      connectionId: "conn-flow",
      name: "Pipe Telemetry",
      method: "GET",
      readOnly: true,
      path: "/pipe-01",
      headers: {},
      parameters: [],
      successCondition: null,
      mapping: {
        mode: "single",
        root: [],
        identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
        displayName: null,
        properties: [
          { key: "flowRate", label: "Flow rate", type: "number", nullable: false, unit: "L/min", source: [{ kind: "key", key: "flowRate" }], transform: { kind: "number" }, range: null, allowed: null },
          { key: "temperature", label: "Temperature", type: "number", nullable: false, unit: "°C", source: [{ kind: "key", key: "temperature" }], transform: { kind: "number" }, range: null, allowed: null }
        ],
        observedAt: null,
        sourceQuality: null
      },
      updatePolicy: createDefaultDataQueryUpdatePolicy()
    });
    expect(queryCmd.ok && author.dispatch(queryCmd.command).ok).toBe(true);
    const bindCmd = buildSaveDataObjectBindingCommand(author.getSnapshot(), {
      objectNodeId: "pipe",
      queryId: "query-flow",
      deviceId: "pipe-01",
      enabled: true,
      details: [{ key: "flowRate" }, { key: "temperature" }]
    });
    expect(bindCmd.ok && author.dispatch(bindCmd.command).ok).toBe(true);

    const authored = await mountFrameworkHost("react", author, "en");
    cleanup = authored.cleanup;
    const authorRuntime = author.getRuntime()!;
    await waitForCondition(
      () => authorRuntime.getNodeMotionPreviewState?.("equipment") === "ready" &&
        authorRuntime.getNodeMotionPreviewState?.("pipe") === "ready",
      "author runtime ready for equipment and pipe"
    );

    const findOverlays = (rt: NonNullable<ReturnType<EditorWithGlbImport["getRuntime"]>>, kind: "scan-light" | "flow-indicator") => {
      const meshes: Mesh[] = [];
      rt.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === kind) {
          meshes.push(obj as Mesh);
        }
      });
      return meshes;
    };

    // 1. Author and preview scan light on Equipment, verify parameter changes & stop cleanup
    await clickTreeItem(authored.host, "Equipment");
    await clickByText(authored.host, "Motion");
    await clickByText(authored.host, "Add scan light");
    await waitForCondition(() => getNodeMotions(author.getSnapshot().nodes.equipment).length === 1, "scan-light added");

    const bandLengthInput = findSpinbutton(authored.host, "Band length (%)");
    await userEvent.clear(bandLengthInput);
    await userEvent.type(bandLengthInput, "30{Enter}");
    const scanSpeedInput = findSpinbutton(authored.host, "Scan speed (cycles/s)");
    await userEvent.clear(scanSpeedInput);
    await userEvent.type(scanSpeedInput, "2{Enter}");
    await waitForCondition(() => {
      const m = getNodeMotions(author.getSnapshot().nodes.equipment)[0];
      return m?.kind === "scan-light" && m.bandLength === 0.3 && m.speed === 2;
    }, "scan-light params committed");

    await clickByText(authored.host, "Preview");
    await waitForCondition(() => findOverlays(authorRuntime, "scan-light").length > 0, "scan-light overlay mounted");
    const scanOverlay1 = findOverlays(authorRuntime, "scan-light")[0]!;
    const scanMat1 = scanOverlay1.material as { uniforms: Record<string, { value: unknown }> };
    const initialCenter = scanMat1.uniforms.uBandCenter!.value as number;
    await waitForCondition(
      () => Math.abs((scanMat1.uniforms.uBandCenter!.value as number) - initialCenter) > 0.05,
      "scan-light band sweeps across model"
    );
    await clickByText(authored.host, "Stop");
    await waitForCondition(() => findOverlays(authorRuntime, "scan-light").length === 0, "scan-light cleaned up on stop");

    // Adjust scan-light axis -> x, direction -> reverse and re-verify
    await selectComboboxOption(authored.host, "Local axis", "x");
    await selectComboboxOption(authored.host, "Scan direction", "reverse");
    await waitForCondition(() => {
      const m = getNodeMotions(author.getSnapshot().nodes.equipment)[0];
      return m?.kind === "scan-light" && m.axis === "x" && m.direction === "reverse";
    }, "scan-light axis/direction updated");
    await clickByText(authored.host, "Preview");
    await waitForCondition(() => findOverlays(authorRuntime, "scan-light").length > 0, "updated scan-light overlay mounted");
    const scanMat2 = findOverlays(authorRuntime, "scan-light")[0]!.material as { uniforms: Record<string, { value: unknown }> };
    expect((scanMat2.uniforms.uAxisVec!.value as Vector3).toArray()).toEqual([1, 0, 0]);
    expect(scanMat2.uniforms.uDirection!.value).toBe(-1);
    await clickByText(authored.host, "Stop");
    await waitForCondition(() => findOverlays(authorRuntime, "scan-light").length === 0, "updated scan-light cleaned up");

    // 2. Author flow indicator on PipeLine (linear-cylinder forward, then verify linear-plane reverse), then add speed & color data mappings
    await clickTreeItem(authored.host, "PipeLine");
    await clickByText(authored.host, "Motion");
    await clickByText(authored.host, "Add flow indicator");
    await waitForCondition(() => getNodeMotions(author.getSnapshot().nodes.pipe).length === 1, "flow-indicator added");

    await selectComboboxOption(authored.host, "Flow shape", "linear-cylinder");
    await selectComboboxOption(authored.host, "Flow direction", "forward");
    await waitForCondition(() => {
      const m = getNodeMotions(author.getSnapshot().nodes.pipe)[0];
      return m?.kind === "flow-indicator" && m.shape === "linear-cylinder" && m.direction === "forward";
    }, "flow-indicator linear-cylinder forward committed");

    await clickByText(authored.host, "Preview");
    await waitForCondition(() => findOverlays(authorRuntime, "flow-indicator").length === 1, "pipe flow overlay mounted");
    const pipeFlowMat = findOverlays(authorRuntime, "flow-indicator")[0]!.material as { uniforms: Record<string, { value: unknown }> };
    const phaseForward0 = pipeFlowMat.uniforms.uPhase!.value as number;
    await waitForCondition(
      () => (pipeFlowMat.uniforms.uPhase!.value as number) - phaseForward0 > 0.08,
      "pipe flow advances in forward (+X) direction"
    );
    await clickByText(authored.host, "Stop");
    await waitForCondition(() => findOverlays(authorRuntime, "flow-indicator").length === 0, "pipe flow cleaned up on stop");

    // Verify conveyor linear-plane reverse direction
    await selectComboboxOption(authored.host, "Flow shape", "linear-plane");
    await selectComboboxOption(authored.host, "Flow direction", "reverse");
    await clickByText(authored.host, "Preview");
    await waitForCondition(() => findOverlays(authorRuntime, "flow-indicator").length === 1, "conveyor flow overlay mounted");
    const conveyorFlowMat = findOverlays(authorRuntime, "flow-indicator")[0]!.material as { uniforms: Record<string, { value: unknown }> };
    expect(conveyorFlowMat.uniforms.uShapeMode!.value).toBe(0);
    expect(conveyorFlowMat.uniforms.uArrowDir!.value).toBe(-1);
    const phaseRev0 = conveyorFlowMat.uniforms.uPhase!.value as number;
    await waitForCondition(
      () => (conveyorFlowMat.uniforms.uPhase!.value as number) - phaseRev0 < -0.08,
      "conveyor flow advances in reverse (-X) direction"
    );
    await clickByText(authored.host, "Stop");
    await waitForCondition(() => findOverlays(authorRuntime, "flow-indicator").length === 0, "conveyor flow cleaned up on stop");

    // Switch back to linear-cylinder forward and attach flow-speed + flow-color data mappings
    await selectComboboxOption(authored.host, "Flow shape", "linear-cylinder");
    await selectComboboxOption(authored.host, "Flow direction", "forward");
    expect(author.dispatch({
      type: "set-node-motions",
      nodeId: "pipe",
      motions: [
        ...getNodeMotions(author.getSnapshot().nodes.pipe),
        {
          id: "map-flow-speed",
          kind: "data-mapping",
          propertyKey: "flowRate",
          property: "flow-speed",
          inputMin: 0,
          inputMax: 100,
          outputMin: 0,
          outputMax: 4,
          clamp: true
        },
        {
          id: "map-flow-color",
          kind: "data-mapping",
          propertyKey: "temperature",
          property: "flow-color",
          colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
        }
      ]
    }).ok).toBe(true);

    // 3. Export .ek3d and reopen in BOTH React (en) and Vue (zh-CN) with real WebGL
    const exported = author.exportProject();
    expect(exported.ok).toBe(true);
    const packageBytes = exported.packageBytes!;
    authored.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      telemetry = { flowRate: 25, temperature: 30 };
      installStyles(
        `ek-browser-${framework}-styles`,
        framework === "react"
          ? [ReactWorkbenchStyles, ReactInspectorStyles]
          : [VueWorkbenchStyles, VueInspectorStyles]
      );
      const reopened = createEditor({ executor: createExecutor() });
      expect(reopened.importProject(packageBytes).ok, `${framework} import .ek3d`).toBe(true);
      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.("equipment", 0) === "ready" &&
          runtime.getNodeMotionPreviewState?.("pipe", 0) === "ready",
        `${framework} restored scene ready`
      );

      // Reopened edit preview of scan light works and cleans up on Stop
      await clickTreeItem(mounted.host, "Equipment");
      await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
      await clickByText(mounted.host, locale === "en" ? "Preview" : "预览");
      await waitForCondition(() => findOverlays(runtime, "scan-light").length > 0, `${framework} reopened scan-light preview`);
      await clickByText(mounted.host, locale === "en" ? "Stop" : "停止");
      await waitForCondition(() => findOverlays(runtime, "scan-light").length === 0, `${framework} reopened scan-light stop cleanup`);

      // Presentation mode: verify flow speed & flow color update independently from live device data
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation active`);
      await waitForCondition(
        () => findOverlays(runtime, "flow-indicator").length === 1 && findOverlays(runtime, "scan-light").length > 0,
        `${framework} presentation scan-light and flow auto-started`
      );
      const flowMat = findOverlays(runtime, "flow-indicator")[0]!.material as {
        uniforms: Record<string, { value: { getHexString?(): string } | number }>;
      };
      const readHex = () => (flowMat.uniforms.uColor!.value as { getHexString(): string }).getHexString();
      const readPhase = () => flowMat.uniforms.uPhase!.value as number;

      // Measure initial rate at flowRate=25 (speed = 1.0) and base color #22c55e
      await waitForCondition(() => readHex() === "22c55e", `${framework} initial base flow color`);
      const pSlowStart = readPhase();
      const tSlowStart = performance.now();
      await waitFrames(8);
      const slowRate = (readPhase() - pSlowStart) / Math.max(0.01, (performance.now() - tSlowStart) / 1000);
      expect(slowRate, `${framework} slow flow rate ~1`).toBeGreaterThan(0.4);
      expect(slowRate, `${framework} slow flow rate < 2`).toBeLessThan(2.0);

      // Update device speed ONLY (flowRate = 90 -> speed = 3.6), color stays #22c55e
      telemetry = { flowRate: 90, temperature: 30 };
      await reopened.getDataService!().refreshPreview();
      const pFastStart = readPhase();
      const tFastStart = performance.now();
      await waitFrames(8);
      const fastRate = (readPhase() - pFastStart) / Math.max(0.01, (performance.now() - tFastStart) / 1000);
      expect(fastRate, `${framework} fast flow rate significantly faster`).toBeGreaterThan(slowRate * 2);
      expect(readHex(), `${framework} color unchanged during speed update`).toBe("22c55e");

      // Update device color (temperature = 90 -> #ef4444)
      telemetry = { flowRate: 90, temperature: 90 };
      await reopened.getDataService!().refreshPreview();
      await waitForCondition(() => readHex() === "ef4444", `${framework} flow color updated to alarm red`);

      // Exit presentation mode -> all temporary scan-light and flow overlays cleaned up
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
      expect(findOverlays(runtime, "scan-light")).toHaveLength(0);
      expect(findOverlays(runtime, "flow-indicator")).toHaveLength(0);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
    const shaderErrors = consoleErrorSpy.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === "string" && arg.includes("WebGLProgram"))
    );
    expect(shaderErrors).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  }, 60000);

  it("authors steam particle emission, previews and restores edit state, and starts/stops via viewport click after .ek3d reopen across React and Vue", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error");
    try {
      installStyles("ek-browser-react-styles", [ReactWorkbenchStyles, ReactInspectorStyles]);
      const boilerGlb = createBoxMeshBrowserGlb("SteamBoiler", [2, 2, 2]);
      const author = createEditor();
      const imported = await author.importGlbAsset({
        objectId: "boiler",
        name: "SteamBoiler",
        asset: { id: "boiler-glb", kind: "glb", label: "boiler.glb", source: boilerGlb },
        loader: new ThreeGltfLoaderAdapter()
      });
      expect(imported.ok).toBe(true);

      const authored = await mountFrameworkHost("react", author, "en");
      cleanup = authored.cleanup;
      const authorRuntime = author.getRuntime()!;
      await waitForCondition(
        () => authorRuntime.getNodeMotionPreviewState?.("boiler") === "ready",
        "author runtime ready for boiler"
      );

      const findParticles = (rt: NonNullable<ReturnType<EditorWithGlbImport["getRuntime"]>>) => {
        const result: Points[] = [];
        rt.scene.traverse((obj) => {
          if ((obj as Points).isPoints && obj.userData.runtimeMotionEffect === "particle") {
            result.push(obj as Points);
          }
        });
        return result;
      };

      // 1. Author steam emitter in React Workbench & adjust emission range, count, lifetime, speed, direction
      await clickTreeItem(authored.host, "SteamBoiler");
      await clickByText(authored.host, "Motion");
      await clickByText(authored.host, "Add particle emitter");
      await waitForCondition(() => getNodeMotions(author.getSnapshot().nodes.boiler).length === 1, "particle added");

      const rangeInput = findSpinbutton(authored.host, "Emission range (units)");
      await userEvent.clear(rangeInput);
      await userEvent.type(rangeInput, "0.5{Enter}");
      const countInput = findSpinbutton(authored.host, "Particle count");
      await userEvent.clear(countInput);
      await userEvent.type(countInput, "64{Enter}");
      const lifetimeInput = findSpinbutton(authored.host, "Lifetime (s)");
      await userEvent.clear(lifetimeInput);
      await userEvent.type(lifetimeInput, "0.6{Enter}");
      const speedInput = findSpinbutton(authored.host, "Speed (units/s)");
      await userEvent.clear(speedInput);
      await userEvent.type(speedInput, "1.6{Enter}");
      const dirXInput = findSpinbutton(authored.host, "Direction X");
      await userEvent.clear(dirXInput);
      await userEvent.type(dirXInput, "0.25{Enter}");

      await waitForCondition(() => {
        const m = getNodeMotions(author.getSnapshot().nodes.boiler)[0];
        return m?.kind === "particle" &&
          m.preset === "steam" &&
          m.emissionRange === 0.5 &&
          m.count === 64 &&
          m.lifetimeSeconds === 0.6 &&
          m.speed === 1.6 &&
          m.direction[0] === 0.25;
      }, "particle config committed");

      // 2. Edit preview spawns live rising steam particles; stopping cleans up cleanly
      await clickByText(authored.host, "Preview");
      await waitForCondition(() => {
        const pts = findParticles(authorRuntime);
        return pts.length === 1 && pts[0]!.userData.emitting === true && (pts[0]!.userData.aliveCount as number) > 0;
      }, "edit preview steam emitting");
      await waitFrames(6);
      await clickByText(authored.host, "Stop");
      await waitForCondition(() => findParticles(authorRuntime).length === 0, "edit preview steam cleaned up");

      // 3. Export .ek3d and reopen across React (EN) and Vue (ZH-CN)
      const exported = author.exportProject();
      expect(exported.ok).toBe(true);
      const packageBytes = exported.packageBytes!;
      authored.cleanup();
      cleanup = null;
      document.body.innerHTML = "";

      for (const framework of ["react", "vue"] as const) {
        const locale: WorkbenchLocale = framework === "react" ? "en" : "zh-CN";
        installStyles(
          `ek-browser-${framework}-styles`,
          framework === "react"
            ? [ReactWorkbenchStyles, ReactInspectorStyles]
            : [VueWorkbenchStyles, VueInspectorStyles]
        );
        const reopened = createEditor();
        expect(reopened.importProject(packageBytes).ok).toBe(true);
        const restored = getNodeMotions(reopened.getSnapshot().nodes.boiler)[0];
        expect(restored).toMatchObject({
          kind: "particle",
          preset: "steam",
          emissionRange: 0.5,
          count: 64,
          lifetimeSeconds: 0.6,
          speed: 1.6,
          direction: [0.25, 1, 0]
        });

        const mounted = await mountFrameworkHost(framework, reopened, locale);
        cleanup = mounted.cleanup;
        const runtime = reopened.getRuntime()!;
        await waitForCondition(
          () => runtime.getNodeMotionPreviewState?.("boiler") === "ready",
          `${framework} boiler ready`
        );

        // Enter presentation mode: steam is initially off until triggered
        await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
        await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation active`);
        expect(findParticles(runtime)).toHaveLength(0);

        // Click the boiler in the real WebGL viewport -> starts steam emission
        const canvas = mounted.host.querySelector("canvas")!;
        expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();
        await waitForCondition(
          () => canvas.getBoundingClientRect().width >= 1000,
          `${framework} presentation viewport expanded`
        );
        runtime.resetCamera();
        await waitFrames(2);
        const canvasCenter = () => {
          const rect = canvas.getBoundingClientRect();
          return { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
        };
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitForCondition(() => {
          const pts = findParticles(runtime);
          return pts.length === 1 && pts[0]!.userData.emitting === true && (pts[0]!.userData.aliveCount as number) > 0;
        }, `${framework} viewport click started steam`);
        await waitFrames(6);

        // Second click on boiler -> stops emission, existing steam dissipates and cleans up
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitForCondition(() => {
          const pts = findParticles(runtime);
          return pts.length === 0 || pts[0]!.userData.emitting === false;
        }, `${framework} second click stopped emission`);
        await waitForCondition(
          () => findParticles(runtime).length === 0,
          `${framework} stopped steam finished draining and cleaned up`
        );

        // Third click starts steam again, then exiting presentation mode immediately cleans up
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitForCondition(() => {
          const pts = findParticles(runtime);
          return pts.length === 1 && pts[0]!.userData.emitting === true;
        }, `${framework} third click restarted steam`);
        await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
        await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
        expect(findParticles(runtime)).toHaveLength(0);

        mounted.cleanup();
        cleanup = null;
        document.body.innerHTML = "";
      }

      const shaderErrors = consoleErrorSpy.mock.calls.filter((args) =>
        args.some((arg) => typeof arg === "string" && arg.includes("WebGLProgram"))
      );
      expect(shaderErrors).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  }, 60000);

  it("authors camera transitions between saved views, previews and restores edit browse state, transitions via viewport click after .ek3d reopen, and diagnoses missing views across React and Vue", async () => {
    const deviceGlb = createNamedPanelGlb("PumpPanel", 2.4);
    const authorEditor = createEditor();
    const importPump = await authorEditor.importGlbAsset({
      objectId: "pump",
      name: "Pump",
      loader: new ThreeGltfLoaderAdapter(),
      asset: { id: "pump-glb", kind: "glb", label: "pump.glb", source: deviceGlb }
    });
    expect(importPump.ok, "import Pump GLB").toBe(true);
    expect(authorEditor.dispatch({
      type: "create-camera-view",
      view: {
        id: "view-pump",
        name: "Pump View",
        projection: { kind: "perspective", fov: 48 },
        position: [0, 1.5, 6],
        target: [0, 0, 0],
        near: 0.1,
        far: 150
      }
    }).ok).toBe(true);
    expect(authorEditor.dispatch({
      type: "create-camera-view",
      view: {
        id: "view-valve",
        name: "Valve Close-up",
        projection: { kind: "perspective", fov: 34 },
        position: [6, 3, 2],
        target: [1, 0.5, 0],
        near: 0.2,
        far: 200
      }
    }).ok).toBe(true);

    // 1. Author camera transition on Pump in React Workbench, preview & restore browse state, export .ek3d
    const authorHost = await mountFrameworkHost("react", authorEditor, "en");
    cleanup = authorHost.cleanup;
    const authorRuntime = authorEditor.getRuntime()!;
    await waitForCondition(
      () => authorRuntime.getNodeMotionPreviewState?.("pump") === "ready",
      "Pump runtime target ready"
    );

    await clickTreeItem(authorHost.host, "Pump");
    await clickByText(authorHost.host, "Motion");
    await clickByText(authorHost.host, "Add camera transition");
    await waitForCondition(
      () => getNodeMotions(authorEditor.getSnapshot().nodes.pump).length === 1,
      "camera transition added"
    );
    const card = () => authorHost.host.querySelector<HTMLElement>("[data-motion-index='0']")!;
    await selectComboboxOption(card(), "Target camera view", "view-valve");
    await selectComboboxOption(card(), "Easing", "ease-out");
    const durationInput = findSpinbutton(card(), "Duration (s)");
    await userEvent.clear(durationInput);
    await userEvent.fill(durationInput, "0.2");
    await userEvent.keyboard("{Enter}");
    await waitForCondition(() => {
      const m = getNodeMotions(authorEditor.getSnapshot().nodes.pump)[0];
      return m?.kind === "camera-transition" && m.cameraViewId === "view-valve" && m.durationSeconds === 0.2 && m.easing === "ease-out";
    }, "camera transition configured");

    // Establish edit browsing view, preview transition to Valve Close-up, then stop and verify exact restore
    authorRuntime.applyCameraView({
      id: "edit-browse",
      name: "Edit Browse",
      projection: { kind: "perspective", fov: 52 },
      position: [0, 0, 5],
      target: [0, 0, 0],
      near: 0.1,
      far: 120
    });
    await clickByText(card(), "Preview");
    await waitForCondition(() => {
      const captured = authorRuntime.captureCameraView();
      return captured.ok &&
        Math.abs((captured.view.position?.[0] ?? 0) - 6) < 0.1 &&
        Math.abs((captured.view.position?.[1] ?? 0) - 3) < 0.1 &&
        Math.abs((captured.view.position?.[2] ?? 0) - 2) < 0.1 &&
        Math.abs((captured.view.projection?.fov ?? 0) - 34) < 0.2;
    }, "edit preview transitions camera to Valve Close-up");

    await clickByText(card(), "Stop");
    await waitForCondition(() => {
      const captured = authorRuntime.captureCameraView();
      return captured.ok &&
        Math.abs((captured.view.position?.[0] ?? 99) - 0) < 0.05 &&
        Math.abs((captured.view.position?.[1] ?? 99) - 0) < 0.05 &&
        Math.abs((captured.view.position?.[2] ?? 99) - 5) < 0.05 &&
        Math.abs((captured.view.projection?.fov ?? 0) - 52) < 0.1;
    }, "edit preview stop restores prior browsing camera state");

    const exported = authorEditor.exportProject();
    expect(exported.ok, "export camera transition .ek3d").toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    authorHost.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    // 2. Reopen in both React (en) and Vue (zh-CN) with real WebGL viewports
    for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
      const reopened = createEditor();
      const restored = reopened.importProject(new Uint8Array(packageBytes));
      expect(restored.ok, `${framework} import camera transition .ek3d`).toBe(true);
      expect(getNodeMotions(reopened.getSnapshot().nodes.pump)).toMatchObject([{
        kind: "camera-transition",
        cameraViewId: "view-valve",
        durationSeconds: 0.2,
        easing: "ease-out"
      }]);

      const mounted = await mountFrameworkHost(framework, reopened, locale);
      cleanup = mounted.cleanup;
      const runtime = reopened.getRuntime()!;
      await waitForCondition(
        () => runtime.getNodeMotionPreviewState?.("pump", 0) === "ready",
        `${framework} pump camera transition ready`
      );

      runtime.applyCameraView({
        id: "start-browse",
        name: "Start Browse",
        projection: { kind: "perspective", fov: 50 },
        position: [0, 0, 5],
        target: [0, 0, 0],
        near: 0.1,
        far: 120
      });
      await waitFrames(2);

      const canvas = mounted.host.querySelector("canvas")!;
      expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();
      const canvasCenter = () => {
        const rect = canvas.getBoundingClientRect();
        return { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
      };

      // Enter presentation mode and click Pump in WebGL viewport -> camera smoothly moves to Valve Close-up
      await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
      await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation active`);

      await userEvent.click(canvas, { position: canvasCenter() });
      await waitForCondition(() => {
        const captured = runtime.captureCameraView();
        return captured.ok &&
          Math.abs((captured.view.position?.[0] ?? 0) - 6) < 0.1 &&
          Math.abs((captured.view.position?.[1] ?? 0) - 3) < 0.1 &&
          Math.abs((captured.view.position?.[2] ?? 0) - 2) < 0.1 &&
          Math.abs((captured.view.target?.[0] ?? 0) - 1) < 0.1 &&
          Math.abs((captured.view.projection?.fov ?? 0) - 34) < 0.2;
      }, `${framework} click transitions camera smoothly to Valve Close-up`);

      // Exit presentation mode restores pre-transition browsing camera state
      await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
      await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exit presentation`);
      await waitForCondition(() => {
        const captured = runtime.captureCameraView();
        return captured.ok &&
          Math.abs((captured.view.position?.[0] ?? 99) - 0) < 0.05 &&
          Math.abs((captured.view.position?.[2] ?? 99) - 5) < 0.05 &&
          Math.abs((captured.view.projection?.fov ?? 0) - 50) < 0.1;
      }, `${framework} exit presentation restores camera browse state`);

      // Delete target camera view -> missing-camera warning & locatable config problem; undo restores
      await clickTreeItem(mounted.host, "Pump");
      await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
      expect(reopened.dispatch({ type: "delete-camera-view", viewId: "view-valve" }).ok).toBe(true);
      const expectedWarning = locale === "en"
        ? "The referenced camera view is missing. Restore it or choose another saved camera view."
        : "引用的相机视角暂时缺失，请恢复该视角或重新选择已保存的相机视角。";
      await waitForCondition(
        () => Boolean(mounted.host.textContent?.includes(expectedWarning)),
        `${framework} displays missing camera view warning`
      );
      expect(buildDataConfigProblems(reopened.getSnapshot())).toMatchObject([{
        code: "config-motion-camera-missing",
        target: { kind: "object", objectId: "pump" }
      }]);

      expect(reopened.undo().ok).toBe(true);
      await waitForCondition(
        () => !mounted.host.textContent?.includes(expectedWarning) &&
          runtime.getNodeMotionPreviewState?.("pump", 0) === "ready",
        `${framework} recovers after camera view restore`
      );
      expect(buildDataConfigProblems(reopened.getSnapshot())).toEqual([]);

      mounted.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 60000);

  it("authors preset UV motion, previews in WebGL without shader errors, round-trips .ek3d across React and Vue, toggles via valve click, runs alongside material transition, and diagnoses missing UVs", async () => {
    await page.viewport(1440, 900);
    installStyles("node-motion-uv-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const consoleErrors: string[] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      consoleErrors.push(args.map((arg) => String(arg)).join(" "));
    });

    try {
      const uvPipeGlb = createUvBoxMeshBrowserGlb("UvPipe", [2, 1, 1]);
      const uvValveGlb = createUvBoxMeshBrowserGlb("Valve", [1.4, 1.4, 1.4]);
      const noUvPipeGlb = createBoxMeshBrowserGlb("NoUvPipe", [1.5, 0.8, 0.8]);

      const authorEditor = createEditor();
      expect((await authorEditor.importGlbAsset({
        objectId: "auto-pipe",
        name: "AutoPipe",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "auto-pipe-glb", kind: "glb", label: "auto-pipe.glb", source: uvPipeGlb }
      })).ok, "import auto-pipe GLB").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "valve",
        name: "Valve",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "valve-glb", kind: "glb", label: "valve.glb", source: uvValveGlb }
      })).ok, "import valve GLB").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "valved-pipe",
        name: "ValvedPipe",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "valved-pipe-glb", kind: "glb", label: "valved-pipe.glb", source: uvPipeGlb }
      })).ok, "import valved-pipe GLB").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "no-uv-pipe",
        name: "NoUvPipe",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "no-uv-pipe-glb", kind: "glb", label: "no-uv-pipe.glb", source: noUvPipeGlb }
      })).ok, "import no-uv-pipe GLB").toBe(true);

      // Place Valve at origin so a WebGL canvas center click raycasts it cleanly; spread pipes around it
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "auto-pipe", transform: { position: [-2.8, 0, 0] } }).ok).toBe(true);
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "valved-pipe", transform: { position: [2.8, 0, 0] } }).ok).toBe(true);
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "no-uv-pipe", transform: { position: [0, 2.5, 0] } }).ok).toBe(true);

      // 1. Author in React Workbench (en):
      //    - AutoPipe: default scene-load water UV motion + parallel scene-load red material transition
      //    - ValvedPipe: arrows UV motion (axis=v, reverse, speed=2, repeat 6x2, opacity=0.75, toggle on Valve click)
      //    - NoUvPipe: UV motion saves cleanly and reports missing-UV diagnostic
      const authorHost = await mountFrameworkHost("react", authorEditor, "en");
      cleanup = authorHost.cleanup;
      const authorRuntime = authorEditor.getRuntime()!;
      await waitForCondition(
        () => Boolean(authorRuntime.getNodeTarget("auto-pipe") && authorRuntime.getNodeTarget("valved-pipe") && authorRuntime.getNodeTarget("no-uv-pipe")),
        "UV browser scene targets ready"
      );

      const findUvOverlays = (runtimeScene: { traverse(fn: (obj: Object3D) => void): void }, nodeId?: string): Mesh[] => {
        const meshes: Mesh[] = [];
        runtimeScene.traverse((obj) => {
          if (
            (obj as Mesh).isMesh &&
            obj.userData.runtimeMotionEffect === "uv-motion" &&
            (nodeId === undefined || obj.userData.nodeId === nodeId)
          ) {
            meshes.push(obj as Mesh);
          }
        });
        return meshes;
      };

      // Configure AutoPipe: UV motion (default scene-load water) + parallel color material transition
      await clickTreeItem(authorHost.host, "AutoPipe");
      await clickByText(authorHost.host, "Motion");
      await clickByText(authorHost.host, "Add UV motion");
      await waitForCondition(
        () => getNodeMotions(authorEditor.getSnapshot().nodes["auto-pipe"]).some((m) => m.kind === "uv-motion"),
        "AutoPipe UV motion added"
      );
      expect(authorEditor.dispatch({
        type: "set-node-motions",
        nodeId: "auto-pipe",
        motions: [
          ...getNodeMotions(authorEditor.getSnapshot().nodes["auto-pipe"]),
          {
            id: "mat-red",
            kind: "material-transition",
            property: "color",
            color: "#ef4444",
            durationSeconds: 0.2,
            easing: "linear",
            trigger: { kind: "scene-load" }
          }
        ]
      }).ok).toBe(true);

      // Configure ValvedPipe completely via React Workbench UI and test edit preview in real WebGL
      await clickTreeItem(authorHost.host, "ValvedPipe");
      await clickByText(authorHost.host, "Motion");
      await clickByText(authorHost.host, "Add UV motion");
      await waitForCondition(
        () => getNodeMotions(authorEditor.getSnapshot().nodes["valved-pipe"]).length === 1,
        "ValvedPipe UV motion added"
      );
      const valvedCard = () => authorHost.host.querySelector<HTMLElement>("[data-motion-index='0']")!;
      await selectComboboxOption(valvedCard(), "Pattern preset", "arrows");
      await selectComboboxOption(valvedCard(), "Flow axis", "v");
      await selectComboboxOption(valvedCard(), "Flow direction", "reverse");

      const fillSpin = async (label: string, value: string) => {
        const input = findSpinbutton(valvedCard(), label);
        await userEvent.clear(input);
        await userEvent.fill(input, value);
        await userEvent.keyboard("{Enter}");
      };
      await fillSpin("Flow speed (cycles/s)", "2");
      await fillSpin("Repeat along flow", "6");
      await fillSpin("Repeat across flow", "2");
      await fillSpin("Opacity", "0.75");
      await selectComboboxOption(valvedCard(), "Playback action", "toggle");
      await selectComboboxOption(valvedCard(), "Trigger", "click");
      await selectComboboxOption(valvedCard(), "Trigger object", "valve");

      await waitForCondition(() => {
        const m = getNodeMotions(authorEditor.getSnapshot().nodes["valved-pipe"])[0];
        return m?.kind === "uv-motion" &&
          m.preset === "arrows" &&
          m.axis === "v" &&
          m.direction === "reverse" &&
          m.speed === 2 &&
          m.repeatAlong === 6 &&
          m.repeatAcross === 2 &&
          m.opacity === 0.75 &&
          m.action === "toggle" &&
          m.trigger?.kind === "click" &&
          m.trigger.targetNodeId === "valve";
      }, "ValvedPipe UV motion configured");

      // Single-item edit preview renders overlay immediately in real WebGL and advances uPhase across frames
      const valvedSourceMesh = findFirstMesh(authorRuntime.getNodeTarget("valved-pipe")!)!;
      const valvedOriginalMat = valvedSourceMesh.material;
      await clickByText(valvedCard(), "Preview");
      await waitForCondition(
        () => findUvOverlays(authorRuntime.scene, "valved-pipe").length === 1,
        "ValvedPipe edit preview UV overlay created"
      );
      const previewOverlay = findUvOverlays(authorRuntime.scene, "valved-pipe")[0]!;
      const previewUniforms = (previewOverlay.material as { uniforms: Record<string, { value: number }> }).uniforms;
      const initialPhase = previewUniforms.uPhase!.value;
      await waitForCondition(
        () => previewUniforms.uPhase!.value !== initialPhase,
        "ValvedPipe UV overlay uPhase animates in real WebGL"
      );
      expect(valvedSourceMesh.material).toBe(valvedOriginalMat);

      await clickByText(valvedCard(), "Stop");
      await waitForCondition(
        () => findUvOverlays(authorRuntime.scene).length === 0,
        "ValvedPipe edit preview stop removes UV overlay"
      );

      // Configure NoUvPipe -> saves cleanly & shows missing-UV warning in Motion panel
      await clickTreeItem(authorHost.host, "NoUvPipe");
      await clickByText(authorHost.host, "Motion");
      await clickByText(authorHost.host, "Add UV motion");
      await waitForCondition(
        () => getNodeMotions(authorEditor.getSnapshot().nodes["no-uv-pipe"]).length === 1,
        "NoUvPipe UV motion saved"
      );
      await waitForCondition(
        () => Boolean(authorHost.host.textContent?.includes("Flow indicator")),
        "NoUvPipe shows missing-UV warning suggesting Flow indicator"
      );

      // Export .ek3d and verify zero runtime leakage
      const exported = authorEditor.exportProject();
      expect(exported.ok, "export UV motion .ek3d").toBe(true);
      expect(JSON.stringify(authorEditor.getSnapshot())).not.toContain("runtimeMotionEffect");
      expect(JSON.stringify(authorEditor.getSnapshot())).not.toContain("uPhase");
      const packageBytes = new Uint8Array(exported.packageBytes!);
      authorHost.cleanup();
      cleanup = null;
      document.body.innerHTML = "";

      // 2. Reopen the exact .ek3d in both React (en) and Vue (zh-CN) with real WebGL viewports
      for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
        const reopened = createEditor();
        const restored = reopened.importProject(new Uint8Array(packageBytes));
        expect(restored.ok, `${framework} import UV motion .ek3d`).toBe(true);

        const mounted = await mountFrameworkHost(framework, reopened, locale);
        cleanup = mounted.cleanup;
        const runtime = reopened.getRuntime()!;
        await waitForCondition(
          () => runtime.getNodeMotionPreviewState?.("auto-pipe", 0) === "ready" &&
            runtime.getNodeMotionPreviewState?.("valved-pipe", 0) === "ready" &&
            runtime.getNodeMotionPreviewState?.("no-uv-pipe", 0) === "uv-missing",
          `${framework} UV targets resolved and diagnosed`
        );

        const canvas = mounted.host.querySelector("canvas")!;
        expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

        const autoMesh = findFirstMesh(runtime.getNodeTarget("auto-pipe")!)!;
        const autoOriginalMat = autoMesh.material;
        const snapshotBefore = reopened.getSnapshot();
        expect(getNodeMotions(snapshotBefore.nodes["valved-pipe"])[0]).toMatchObject({
          kind: "uv-motion",
          preset: "arrows",
          axis: "v",
          direction: "reverse",
          action: "toggle",
          trigger: { kind: "click", targetNodeId: "valve" }
        });

        // Enter presentation mode and wait for presentation viewport resize before aiming camera
        await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
        await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
        await waitForCondition(
          () => canvas.getBoundingClientRect().width >= 1000,
          `${framework} presentation viewport expanded`
        );

        // Position camera cleanly facing Valve at origin
        runtime.applyCameraView({
          id: "uv-view",
          name: "UV View",
          projection: { kind: "perspective", fov: 50 },
          position: [0, 0, 6],
          target: [0, 0, 0],
          near: 0.1,
          far: 120
        });
        await waitFrames(2);

        // AutoPipe immediately starts UV water flow AND transitions to red in parallel
        await waitForCondition(
          () => findUvOverlays(runtime.scene, "auto-pipe").length === 1,
          `${framework} AutoPipe auto-starts UV overlay`
        );
        const autoOverlay = findUvOverlays(runtime.scene, "auto-pipe")[0]!;
        const autoUniforms = (autoOverlay.material as { uniforms: Record<string, { value: number }> }).uniforms;
        const autoStartPhase = autoUniforms.uPhase!.value;
        await waitForCondition(
          () => autoUniforms.uPhase!.value !== autoStartPhase &&
            (autoMesh.material as MeshStandardMaterial).color.getHexString() === "ef4444",
          `${framework} AutoPipe UV flow and red material transition run in parallel`
        );

        // ValvedPipe starts OFF; NoUvPipe skips safely with zero overlays
        expect(findUvOverlays(runtime.scene, "valved-pipe"), `${framework} ValvedPipe initially off`).toHaveLength(0);
        expect(findUvOverlays(runtime.scene, "no-uv-pipe"), `${framework} NoUvPipe safely skipped`).toHaveLength(0);

        // Click Valve in the real WebGL viewport -> toggles ValvedPipe arrows overlay ON
        const canvasCenter = () => {
          const rect = canvas.getBoundingClientRect();
          return { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
        };
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitForCondition(
          () => findUvOverlays(runtime.scene, "valved-pipe").length === 1,
          `${framework} Valve click toggles ValvedPipe UV overlay ON`
        );
        const valvedOverlay = findUvOverlays(runtime.scene, "valved-pipe")[0]!;
        const valvedUniforms = (valvedOverlay.material as { uniforms: Record<string, { value: number }> }).uniforms;
        expect(valvedUniforms.uPreset!.value).toBe(1); // arrows
        const valvedStartPhase = valvedUniforms.uPhase!.value;
        await waitForCondition(
          () => valvedUniforms.uPhase!.value !== valvedStartPhase,
          `${framework} ValvedPipe arrows animate in real WebGL`
        );

        // Second click on Valve -> toggles ValvedPipe overlay OFF restoring clean pipe wall
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitForCondition(
          () => findUvOverlays(runtime.scene, "valved-pipe").length === 0,
          `${framework} second Valve click toggles ValvedPipe UV overlay OFF`
        );

        // Exit presentation mode -> removes all overlays and restores materials cleanly
        await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
        await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exited presentation mode`);
        expect(findUvOverlays(runtime.scene), `${framework} all UV overlays cleaned up`).toHaveLength(0);
        expect(autoMesh.material, `${framework} AutoPipe material restored`).toBe(autoOriginalMat);
        expect(reopened.getSnapshot()).toBe(snapshotBefore);

        // Verify localized missing-UV warning in Motion panel on NoUvPipe
        await clickTreeItem(mounted.host, "NoUvPipe");
        await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
        const expectedDiagnostic = locale === "en" ? "Flow indicator" : "流向指示";
        await waitForCondition(
          () => Boolean(mounted.host.textContent?.includes(expectedDiagnostic)),
          `${framework} shows localized missing-UV diagnostic`
        );

        mounted.cleanup();
        cleanup = null;
        document.body.innerHTML = "";
      }

      const webglErrors = consoleErrors.filter((line) =>
        /webgl|shader|gl_invalid|program/i.test(line)
      );
      expect(webglErrors, `Expected zero WebGL shader/program errors, got: ${webglErrors.join("\n")}`).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  }, 60000);

  it("authors node-texture UV scrolling with shared-texture isolation, pause-in-place resume, and missing-texture diagnostics in React and Vue real WebGL viewports", async () => {
    await page.viewport(1440, 900);
    installStyles("ek-uv-texture-browser-test-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles,
      "html, body, #app { margin: 0; padding: 0; width: 100%; height: 100%; }"
    ]);

    const consoleErrors: string[] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      consoleErrors.push(args.map(String).join(" "));
    });

    try {
      const texturePng = await createStripedPngBytes();
      const uvBeltGlb = createUvBoxMeshBrowserGlb("BeltMesh", [2.4, 1.4, 0.8]);

      const authorEditor = createEditor();
      expect(authorEditor.dispatch({
        type: "register-asset",
        asset: { id: "belt-tex", kind: "texture", label: "belt.png", source: texturePng }
      }).ok, "register shared belt texture asset").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "belt-a",
        name: "BeltA",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "belt-a-glb", kind: "glb", label: "belt-a.glb", source: uvBeltGlb }
      })).ok, "import belt-a GLB").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "belt-b",
        name: "BeltB",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "belt-b-glb", kind: "glb", label: "belt-b.glb", source: uvBeltGlb }
      })).ok, "import belt-b GLB").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "plain-belt",
        name: "PlainBelt",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "plain-belt-glb", kind: "glb", label: "plain-belt.glb", source: uvBeltGlb }
      })).ok, "import plain-belt GLB").toBe(true);

      // Assign identical shared texture asset & clamp wrap + intrinsic repeat/offset to BOTH BeltA and BeltB
      const sharedTexturePatch = {
        textures: {
          map: {
            assetId: "belt-tex",
            wrapS: "clamp-to-edge" as const,
            wrapT: "clamp-to-edge" as const,
            transform: { repeat: [2, 3] as [number, number], offset: [0.15, 0.25] as [number, number] }
          }
        }
      };
      expect(authorEditor.dispatch({ type: "set-material", target: { kind: "object", objectId: "belt-a" }, material: sharedTexturePatch }).ok).toBe(true);
      expect(authorEditor.dispatch({ type: "set-material", target: { kind: "object", objectId: "belt-b" }, material: sharedTexturePatch }).ok).toBe(true);

      // Place BeltA at origin for direct WebGL canvas center clicks, BeltB and PlainBelt off to the sides
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "belt-a", transform: { position: [0, 0, 0] } }).ok).toBe(true);
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "belt-b", transform: { position: [3.2, 0, 0] } }).ok).toBe(true);
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "plain-belt", transform: { position: [-3.2, 0, 0] } }).ok).toBe(true);

      // 1. Author in React Workbench (en)
      const authorHost = await mountFrameworkHost("react", authorEditor, "en");
      cleanup = authorHost.cleanup;
      const authorRuntime = authorEditor.getRuntime()!;
      await waitForCondition(() => {
        const meshA = authorRuntime.getNodeTarget("belt-a") ? findFirstMesh(authorRuntime.getNodeTarget("belt-a")!) : null;
        const meshB = authorRuntime.getNodeTarget("belt-b") ? findFirstMesh(authorRuntime.getNodeTarget("belt-b")!) : null;
        return Boolean((meshA?.material as MeshStandardMaterial | undefined)?.map && (meshB?.material as MeshStandardMaterial | undefined)?.map);
      }, "BeltA and BeltB shared textures loaded");

      await clickTreeItem(authorHost.host, "BeltA");
      await clickByText(authorHost.host, "Motion");
      await clickByText(authorHost.host, "Add UV motion");
      await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes["belt-a"]).length === 1, "BeltA UV motion added");

      const beltCard = () => authorHost.host.querySelector<HTMLElement>("[data-motion-index='0']")!;
      await selectComboboxOption(beltCard(), "Pattern source", "texture");
      await waitForCondition(() => {
        const m = getNodeMotions(authorEditor.getSnapshot().nodes["belt-a"])[0];
        return m?.kind === "uv-motion" && m.source === "texture" && m.textureSlot === "map" && m.repeatAlong === 1 && m.repeatAcross === 1;
      }, "BeltA switched to node-texture mode with 1x1 defaults");
      expect(beltCard().querySelector("[role='combobox'][aria-label='Pattern preset']")).toBeNull();
      expect(beltCard().querySelector("[role='combobox'][aria-label='Texture slot']")).not.toBeNull();

      const fillSpin = async (label: string, value: string) => {
        const input = findSpinbutton(beltCard(), label);
        await userEvent.clear(input);
        await userEvent.fill(input, value);
        await userEvent.keyboard("{Enter}");
      };
      await fillSpin("Flow speed (cycles/s)", "2");
      await fillSpin("Repeat along flow", "1.5");
      await fillSpin("Repeat across flow", "2");
      await selectComboboxOption(beltCard(), "Playback action", "toggle");
      await selectComboboxOption(beltCard(), "Trigger", "click");
      await waitForCondition(() => {
        const m = getNodeMotions(authorEditor.getSnapshot().nodes["belt-a"])[0];
        return m?.kind === "uv-motion" && m.speed === 2 && m.repeatAlong === 1.5 && m.repeatAcross === 2 && m.action === "toggle" && m.trigger?.kind === "click";
      }, "BeltA texture UV parameters committed");
      await waitForCondition(
        () => authorRuntime.getNodeMotionPreviewState?.("belt-a", 0) === "ready",
        "BeltA settled and ready for preview"
      );

      // Capture settled authored materials & shared texture right before edit preview
      const authorMeshA = findFirstMesh(authorRuntime.getNodeTarget("belt-a")!)!;
      const authorMeshB = findFirstMesh(authorRuntime.getNodeTarget("belt-b")!)!;
      const authorMatA = authorMeshA.material as MeshStandardMaterial;
      const authorMatB = authorMeshB.material as MeshStandardMaterial;
      const sharedTexture = authorMatA.map!;
      expect(authorMatB.map, "MaterialResourceManager shares the texture instance across BeltA and BeltB").toBe(sharedTexture);

      // Edit preview clones BeltA material/texture while BeltB's shared texture stays completely untouched
      await clickByText(beltCard(), "Preview");
      await waitForCondition(() => authorMeshA.material !== authorMatA, "BeltA cloned material active in edit preview");
      const previewMapA = (authorMeshA.material as MeshStandardMaterial).map!;
      expect(previewMapA).not.toBe(sharedTexture);
      expect(previewMapA.source).toBe(sharedTexture.source);
      expect(previewMapA.wrapS).toBe(RepeatWrapping);
      expect(previewMapA.wrapT).toBe(RepeatWrapping);
      expect(previewMapA.repeat.x).toBeCloseTo(3, 5);
      expect(previewMapA.repeat.y).toBeCloseTo(6, 5);
      const previewStartX = previewMapA.offset.x;
      await waitForCondition(() => previewMapA.offset.x !== previewStartX, "BeltA texture offset animates in real WebGL");
      expect(authorMeshB.material).toBe(authorMatB);
      expect(sharedTexture.wrapS).toBe(ClampToEdgeWrapping);
      expect(sharedTexture.offset.x).toBeCloseTo(0.15, 5);

      await clickByText(beltCard(), "Stop");
      await waitForCondition(() => authorMeshA.material === authorMatA, "BeltA edit material restored after preview stop");

      // Configure PlainBelt with node-texture UV motion -> saves cleanly & shows missing-texture warning
      await clickTreeItem(authorHost.host, "PlainBelt");
      await clickByText(authorHost.host, "Motion");
      await clickByText(authorHost.host, "Add UV motion");
      await waitForCondition(() => getNodeMotions(authorEditor.getSnapshot().nodes["plain-belt"]).length === 1, "PlainBelt UV motion added");
      await selectComboboxOption(authorHost.host.querySelector<HTMLElement>("[data-motion-index='0']")!, "Pattern source", "texture");
      await waitForCondition(
        () => Boolean(authorHost.host.textContent?.includes("no valid texture")),
        "PlainBelt shows missing-texture warning"
      );

      // Export .ek3d and verify clean cross-framework restore in both React (en) and Vue (zh-CN)
      const exported = authorEditor.exportProject();
      expect(exported.ok, "export node-texture UV .ek3d").toBe(true);
      const packageBytes = new Uint8Array(exported.packageBytes!);
      authorHost.cleanup();
      cleanup = null;
      document.body.innerHTML = "";

      for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
        const reopened = createEditor();
        expect(reopened.importProject(new Uint8Array(packageBytes)).ok, `${framework} import node-texture .ek3d`).toBe(true);
        const mounted = await mountFrameworkHost(framework, reopened, locale);
        cleanup = mounted.cleanup;
        const runtime = reopened.getRuntime()!;
        await waitForCondition(
          () => runtime.getNodeMotionPreviewState?.("belt-a", 0) === "ready" &&
            runtime.getNodeMotionPreviewState?.("plain-belt", 0) === "texture-missing",
          `${framework} node-texture targets resolved and diagnosed`
        );

        const meshA = findFirstMesh(runtime.getNodeTarget("belt-a")!)!;
        const meshB = findFirstMesh(runtime.getNodeTarget("belt-b")!)!;
        const origMatA = meshA.material as MeshStandardMaterial;
        const origMatB = meshB.material as MeshStandardMaterial;
        const origTex = origMatA.map!;
        expect(origMatB.map, `${framework} shared texture instance across BeltA and BeltB`).toBe(origTex);

        const canvas = mounted.host.querySelector("canvas")!;
        await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
        await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
        await waitForCondition(() => canvas.getBoundingClientRect().width >= 1000, `${framework} presentation viewport expanded`);

        runtime.applyCameraView({
          id: "belt-view",
          name: "Belt View",
          projection: { kind: "perspective", fov: 50 },
          position: [0, 0, 5],
          target: [0, 0, 0],
          near: 0.1,
          far: 120
        });
        await waitFrames(2);

        const canvasCenter = () => {
          const rect = canvas.getBoundingClientRect();
          return { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) };
        };

        // Click 1 on BeltA -> starts texture UV scrolling while BeltB stays untouched
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitForCondition(() => meshA.material !== origMatA, `${framework} BeltA click starts node-texture UV scrolling`);
        const presMapA = (meshA.material as MeshStandardMaterial).map!;
        await waitForCondition(() => Math.abs(presMapA.offset.x - 0.15) > 0.05, `${framework} BeltA texture offset advances`);
        expect(meshB.material, `${framework} BeltB remains isolated`).toBe(origMatB);
        expect(origTex.offset.x, `${framework} original shared texture offset untouched`).toBeCloseTo(0.15, 5);

        // Click 2 on BeltA -> pauses in place at current offset without disappearing
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitFrames(2);
        const heldOffset = (meshA.material as MeshStandardMaterial).map!.offset.x;
        await waitFrames(8);
        expect((meshA.material as MeshStandardMaterial).map!.offset.x, `${framework} paused texture holds offset`).toBeCloseTo(heldOffset, 5);

        // Click 3 on BeltA -> resumes smoothly from paused offset
        await userEvent.click(canvas, { position: canvasCenter() });
        await waitForCondition(
          () => Math.abs((meshA.material as MeshStandardMaterial).map!.offset.x - heldOffset) > 0.05,
          `${framework} resumed texture advances from held offset`
        );

        // Exit presentation mode -> full edit-state restoration
        await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
        await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exited presentation mode`);
        expect(meshA.material, `${framework} BeltA edit material restored`).toBe(origMatA);
        expect(meshB.material, `${framework} BeltB edit material untouched`).toBe(origMatB);
        expect(origTex.wrapS, `${framework} original wrapS untouched`).toBe(ClampToEdgeWrapping);

        // Verify localized missing-texture warning on PlainBelt
        await clickTreeItem(mounted.host, "PlainBelt");
        await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
        const expectedDiagnostic = locale === "en" ? "no valid texture" : "没有有效贴图";
        await waitForCondition(
          () => Boolean(mounted.host.textContent?.includes(expectedDiagnostic)),
          `${framework} shows localized missing-texture diagnostic`
        );

        mounted.cleanup();
        cleanup = null;
        document.body.innerHTML = "";
      }

      const webglErrors = consoleErrors.filter((line) =>
        /webgl|shader|gl_invalid|program/i.test(line)
      );
      expect(webglErrors, `Expected zero WebGL shader/program errors, got: ${webglErrors.join("\n")}`).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  }, 60000);

  it("authors material-slot scoped UV motions with parallel Cold/Hot playback, overlap handoff, and GLB reimport remap recovery in React and Vue real WebGL viewports", async () => {
    await page.viewport(1440, 900);
    installStyles("ek-uv-material-slot-browser-test-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles,
      "html, body, #app { margin: 0; padding: 0; width: 100%; height: 100%; }"
    ]);

    const consoleErrors: string[] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      consoleErrors.push(args.map(String).join(" "));
    });

    try {
      const texturePng = await createStripedPngBytes();
      const threeSlotPipeGlb = createMultiSlotPipeBrowserGlb(true);
      const twoSlotPipeGlb = createMultiSlotPipeBrowserGlb(false);
      const switchBoxGlb = createUvBoxMeshBrowserGlb("SwitchBox", [1.6, 1.6, 0.8]);

      const authorEditor = createEditor();
      expect(authorEditor.dispatch({
        type: "register-asset",
        asset: { id: "hot-tex", kind: "texture", label: "hot.png", source: texturePng }
      }).ok, "register hot pipe texture asset").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "dual-pipe",
        name: "DualPipe",
        expandImportedTargets: true,
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "dual-pipe-glb", kind: "glb", label: "dual-pipe.glb", source: threeSlotPipeGlb }
      })).ok, "import 3-slot DualPipe GLB").toBe(true);
      expect((await authorEditor.importGlbAsset({
        objectId: "switch-box",
        name: "SwitchBox",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "switch-box-glb", kind: "glb", label: "switch-box.glb", source: switchBoxGlb }
      })).ok, "import SwitchBox trigger GLB").toBe(true);

      const slots = getNodeAvailableMaterialSlots(authorEditor.getSnapshot(), "dual-pipe");
      const coldSlotKey = slots.find((slot) => slot.label === "ColdPipe")!.slotKey;
      const hotSlotKey = slots.find((slot) => slot.label === "HotPipe")!.slotKey;

      // Assign striped texture ONLY to HotPipe material slot; Flange & ColdPipe remain textureless.
      expect(authorEditor.dispatch({
        type: "set-material",
        target: { kind: "material-slot", objectId: "dual-pipe", slotId: hotSlotKey },
        material: {
          textures: {
            map: {
              assetId: "hot-tex",
              wrapS: "clamp-to-edge",
              wrapT: "clamp-to-edge",
              transform: { repeat: [2, 1], offset: [0.15, 0.2] }
            }
          }
        }
      }).ok, "assign texture to HotPipe slot").toBe(true);

      // Put SwitchBox at origin for direct WebGL center-click raycasting; move DualPipe slightly above.
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "switch-box", transform: { position: [0, 0, 0] } }).ok).toBe(true);
      expect(authorEditor.dispatch({ type: "set-node-transform", nodeId: "dual-pipe", transform: { position: [0, 1.8, 0] } }).ok).toBe(true);

      const findUvOverlays = (runtimeScene: { traverse(fn: (obj: Object3D) => void): void }, nodeId?: string): Mesh[] => {
        const overlays: Mesh[] = [];
        runtimeScene.traverse((obj) => {
          if (
            (obj as Mesh).isMesh &&
            obj.userData.runtimeMotionEffect === "uv-motion" &&
            (nodeId === undefined || obj.userData.nodeId === nodeId)
          ) {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };
      const collectChildMeshes = (root: Object3D): Mesh[] => {
        const meshes: Mesh[] = [];
        root.traverse((obj) => {
          if ((obj as Mesh).isMesh && !obj.userData?.runtimeOnly) {
            meshes.push(obj as Mesh);
          }
        });
        return meshes;
      };

      // 1. Author in React Workbench (en):
      //    - Card 0: ColdPipe preset arrows (forward, scene-load)
      //    - Card 1: HotPipe node-texture scrolling (reverse, scene-load)
      //    - Card 2: All meshes preset stripes (click SwitchBox -> overlapping handoff)
      const authorHost = await mountFrameworkHost("react", authorEditor, "en");
      cleanup = authorHost.cleanup;
      const authorRuntime = authorEditor.getRuntime()!;
      await waitForCondition(() => {
        const target = authorRuntime.getNodeTarget("dual-pipe");
        if (!target) return false;
        const meshes = collectChildMeshes(target);
        return meshes.length === 3 && Boolean((meshes[2]?.material as MeshStandardMaterial | undefined)?.map);
      }, "DualPipe 3 primitive meshes and HotPipe texture loaded");

      await clickTreeItem(authorHost.host, "DualPipe");
      await clickByText(authorHost.host, "Motion");
      await clickByText(authorHost.host, "Add UV motion");
      await clickByText(authorHost.host, "Add UV motion");
      await waitForCondition(
        () => getNodeMotions(authorEditor.getSnapshot().nodes["dual-pipe"]).length === 2,
        "DualPipe 2 UV motions added"
      );

      const cardAt = (index: number) => authorHost.host.querySelector<HTMLElement>(`[data-motion-index='${index}']`)!;
      await selectComboboxOption(cardAt(0), "Target scope", coldSlotKey);
      await selectComboboxOption(cardAt(0), "Pattern preset", "arrows");
      await selectComboboxOption(cardAt(1), "Target scope", hotSlotKey);
      await selectComboboxOption(cardAt(1), "Pattern source", "texture");
      await selectComboboxOption(cardAt(1), "Flow direction", "reverse");
      await waitForCondition(() => {
        const list = getNodeMotions(authorEditor.getSnapshot().nodes["dual-pipe"]);
        return list[0]?.kind === "uv-motion" && list[0].materialSlotKey === coldSlotKey && list[0].preset === "arrows" &&
          list[1]?.kind === "uv-motion" && list[1].materialSlotKey === hotSlotKey && list[1].source === "texture" && list[1].direction === "reverse";
      }, "ColdPipe and HotPipe UV motions configured");
      await waitForCondition(
        () => authorRuntime.getNodeMotionPreviewState?.("dual-pipe") === "ready",
        "DualPipe settled and ready for Preview all"
      );

      const authorMeshes = collectChildMeshes(authorRuntime.getNodeTarget("dual-pipe")!);
      const [authorFlangeMesh, authorColdMesh, authorHotMesh] = authorMeshes as [Mesh, Mesh, Mesh];
      const authorFlangeMat = authorFlangeMesh.material;
      const authorColdMat = authorColdMesh.material;
      const authorHotMat = authorHotMesh.material as MeshStandardMaterial;
      const authorHotTex = authorHotMat.map!;

      // Preview all runs ColdPipe preset overlay + HotPipe texture scroll in parallel while Flange stays static
      await clickByText(authorHost.host, "Preview all");
      await waitForCondition(
        () => findUvOverlays(authorRuntime.scene, "dual-pipe").length === 1 && authorHotMesh.material !== authorHotMat,
        "Preview all starts ColdPipe overlay and HotPipe texture scroll"
      );
      const previewOverlay = findUvOverlays(authorRuntime.scene, "dual-pipe")[0]!;
      expect(previewOverlay.geometry).toBe(authorColdMesh.geometry);
      const previewUniforms = (previewOverlay.material as { uniforms: Record<string, { value: number }> }).uniforms;
      const previewHotMap = (authorHotMesh.material as MeshStandardMaterial).map!;
      expect(previewHotMap.wrapS).toBe(RepeatWrapping);
      const startPhase = previewUniforms.uPhase!.value;
      const startOffset = previewHotMap.offset.x;
      await waitForCondition(
        () => previewUniforms.uPhase!.value !== startPhase && previewHotMap.offset.x !== startOffset,
        "ColdPipe preset uPhase and HotPipe texture offset animate in parallel in real WebGL"
      );
      expect(authorFlangeMesh.material).toBe(authorFlangeMat);
      expect(authorColdMesh.material).toBe(authorColdMat);
      expect(authorHotTex.offset.x).toBeCloseTo(0.15, 5);
      expect(authorHotTex.wrapS).toBe(ClampToEdgeWrapping);

      await clickByText(authorHost.host, "Stop");
      await waitForCondition(
        () => findUvOverlays(authorRuntime.scene).length === 0 && authorHotMesh.material === authorHotMat,
        "Stop cleans up Preview all cleanly"
      );

      // Add Card 2 (All meshes preset stripes, click SwitchBox) for overlapping presentation handoff
      await clickByText(authorHost.host, "Add UV motion");
      await waitForCondition(
        () => getNodeMotions(authorEditor.getSnapshot().nodes["dual-pipe"]).length === 3,
        "Card 2 added"
      );
      await selectComboboxOption(cardAt(2), "Pattern preset", "stripes");
      await selectComboboxOption(cardAt(2), "Trigger", "click");
      await selectComboboxOption(cardAt(2), "Trigger object", "switch-box");
      await waitForCondition(() => {
        const m = getNodeMotions(authorEditor.getSnapshot().nodes["dual-pipe"])[2];
        return m?.kind === "uv-motion" && m.preset === "stripes" && m.trigger?.kind === "click" && m.trigger.targetNodeId === "switch-box";
      }, "Card 2 configured");

      // Export .ek3d and verify zero runtime leakage
      const exported = authorEditor.exportProject();
      expect(exported.ok, "export material-slot UV .ek3d").toBe(true);
      expect(JSON.stringify(authorEditor.getSnapshot())).not.toContain("runtimeMotionEffect");
      expect(JSON.stringify(authorEditor.getSnapshot())).not.toContain("uPhase");
      const packageBytes = new Uint8Array(exported.packageBytes!);
      authorHost.cleanup();
      cleanup = null;
      document.body.innerHTML = "";

      // 2. Restore exact .ek3d in both React (en) and Vue (zh-CN) with real WebGL viewports
      for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
        const reopened = createEditor();
        expect(reopened.importProject(new Uint8Array(packageBytes)).ok, `${framework} import material-slot .ek3d`).toBe(true);
        const mounted = await mountFrameworkHost(framework, reopened, locale);
        cleanup = mounted.cleanup;
        const runtime = reopened.getRuntime()!;
        await waitForCondition(
          () => runtime.getNodeMotionPreviewState?.("dual-pipe", 0) === "ready" &&
            runtime.getNodeMotionPreviewState?.("dual-pipe", 1) === "ready" &&
            runtime.getNodeMotionPreviewState?.("dual-pipe", 2) === "ready",
          `${framework} all 3 DualPipe UV motions ready`
        );

        const meshes = collectChildMeshes(runtime.getNodeTarget("dual-pipe")!);
        expect(meshes, `${framework} 3 primitive meshes`).toHaveLength(3);
        const [flangeMesh, coldMesh, hotMesh] = meshes as [Mesh, Mesh, Mesh];
        const origFlangeMat = flangeMesh.material;
        const origColdMat = coldMesh.material;
        const origHotMat = hotMesh.material as MeshStandardMaterial;
        const origHotTex = origHotMat.map!;

        const canvas = mounted.host.querySelector("canvas")!;
        expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

        await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
        await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation mode active`);
        await waitForCondition(() => canvas.getBoundingClientRect().width >= 1000, `${framework} presentation viewport expanded`);

        runtime.applyCameraView({
          id: "slot-view",
          name: "Slot View",
          projection: { kind: "perspective", fov: 50 },
          position: [0, 0, 6],
          target: [0, 0, 0],
          near: 0.1,
          far: 120
        });
        await waitFrames(2);

        // On enter: ColdPipe preset (1 mesh) + HotPipe texture scroll run in parallel while Flange stays untouched
        await waitForCondition(
          () => findUvOverlays(runtime.scene, "dual-pipe").length === 1 && hotMesh.material !== origHotMat,
          `${framework} ColdPipe preset and HotPipe texture auto-start in parallel`
        );
        const coldOverlay = findUvOverlays(runtime.scene, "dual-pipe")[0]!;
        expect(coldOverlay.geometry).toBe(coldMesh.geometry);
        const coldUniforms = (coldOverlay.material as { uniforms: Record<string, { value: number }> }).uniforms;
        const presHotMap = (hotMesh.material as MeshStandardMaterial).map!;
        const coldPhase0 = coldUniforms.uPhase!.value;
        await waitForCondition(
          () => coldUniforms.uPhase!.value !== coldPhase0 && Math.abs(presHotMap.offset.x - 0.15) > 0.03,
          `${framework} ColdPipe overlay and HotPipe texture animate concurrently`
        );
        expect(flangeMesh.material).toBe(origFlangeMat);
        expect(coldMesh.material).toBe(origColdMat);
        expect(origHotTex.offset.x).toBeCloseTo(0.15, 5);

        // Click SwitchBox at canvas center -> Card 2 (All meshes) takes over both ColdPipe & HotPipe cleanly
        const rect = canvas.getBoundingClientRect();
        await userEvent.click(canvas, { position: { x: Math.round(rect.width / 2), y: Math.round(rect.height / 2) } });
        await waitForCondition(
          () => findUvOverlays(runtime.scene, "dual-pipe").length === 3 && hotMesh.material === origHotMat,
          `${framework} All-meshes UV motion takes over overlapping ColdPipe & HotPipe scopes`
        );

        // Exit presentation mode -> full restoration
        await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
        await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} exited presentation mode`);
        expect(findUvOverlays(runtime.scene), `${framework} 0 UV overlays after exit`).toHaveLength(0);
        expect(flangeMesh.material).toBe(origFlangeMat);
        expect(coldMesh.material).toBe(origColdMat);
        expect(hotMesh.material).toBe(origHotMat);

        // Reimport 2-slot GLB dropping HotPipe -> preserves saved slot, shows localized warning, recovers on repair
        await clickTreeItem(mounted.host, "DualPipe");
        await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
        const dropped = await reopened.reimportGlbAsset({
          assetId: "dual-pipe-glb",
          ownerObjectId: "dual-pipe",
          source: twoSlotPipeGlb,
          loader: new ThreeGltfLoaderAdapter()
        });
        expect(dropped.ok, `${framework} reimport GLB dropping HotPipe`).toBe(true);
        const expectedSlotWarning = locale === "en"
          ? "The selected material slot could not be resolved in the current asset. Choose another scope or restore the asset."
          : "所选材质槽在当前资产中无法解析，播放时已安全跳过。请切换作用范围或修复资产。";
        await waitForCondition(
          () => Boolean(mounted.host.textContent?.includes(expectedSlotWarning)) &&
            runtime.getNodeMotionPreviewState?.("dual-pipe", 1) === "material-slot-unresolved" &&
            runtime.getNodeMotionPreviewState?.("dual-pipe", 0) === "ready",
          `${framework} shows localized unresolved material slot diagnostic while ColdPipe stays ready`
        );
        expect((getNodeMotions(reopened.getSnapshot().nodes["dual-pipe"])[1] as { materialSlotKey?: string }).materialSlotKey).toBe(hotSlotKey);

        // Repair asset restoring 3-slot GLB -> warning clears and HotPipe recovers
        const repaired = await reopened.reimportGlbAsset({
          assetId: "dual-pipe-glb",
          ownerObjectId: "dual-pipe",
          source: threeSlotPipeGlb,
          loader: new ThreeGltfLoaderAdapter()
        });
        expect(repaired.ok, `${framework} reimport repaired 3-slot GLB`).toBe(true);
        await waitForCondition(
          () => !mounted.host.textContent?.includes(expectedSlotWarning) &&
            runtime.getNodeMotionPreviewState?.("dual-pipe", 1) === "ready",
          `${framework} recovers after 3-slot GLB restore`
        );

        mounted.cleanup();
        cleanup = null;
        document.body.innerHTML = "";
      }

      const webglErrors = consoleErrors.filter((line) =>
        /webgl|shader|gl_invalid|program/i.test(line)
      );
      expect(webglErrors, `Expected zero WebGL shader/program errors, got: ${webglErrors.join("\n")}`).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  }, 60000);

  it("drives preset and node-texture UV motions via live flow-speed/flow-color mappings (positive, zero freeze visible, negative reversal, texture color protection) after .ek3d reopen across React and Vue", async () => {
    const consoleErrors: string[] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      consoleErrors.push(args.map((a) => String(a)).join(" "));
    });
    try {
      const texturePng = await createStripedPngBytes();
      const uvPipeGlb = createUvBoxMeshBrowserGlb("PipeMesh", [2.6, 0.9, 0.9]);
      let telemetry = { flowRate: 25, temperature: 30 };
      const createExecutor = (): DataRequestExecutor => async () => ({
        ok: true,
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ deviceId: "uv-pipe-01", ...telemetry })
      } as DataResponseDescriptor);

      const author = createEditor({ executor: createExecutor() });
      expect(author.dispatch({
        type: "register-asset",
        asset: { id: "uv-pipe-tex", kind: "texture", label: "pipe.png", source: texturePng }
      }).ok).toBe(true);
      expect((await author.importGlbAsset({
        objectId: "preset-pipe",
        name: "PresetPipe",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "preset-pipe-glb", kind: "glb", label: "preset-pipe.glb", source: uvPipeGlb }
      })).ok).toBe(true);
      expect((await author.importGlbAsset({
        objectId: "tex-pipe",
        name: "TexPipe",
        loader: new ThreeGltfLoaderAdapter(),
        asset: { id: "tex-pipe-glb", kind: "glb", label: "tex-pipe.glb", source: uvPipeGlb }
      })).ok).toBe(true);
      expect(author.dispatch({
        type: "set-material",
        target: { kind: "object", objectId: "tex-pipe" },
        material: {
          color: "#3b82f6",
          textures: {
            map: {
              assetId: "uv-pipe-tex",
              wrapS: "clamp-to-edge",
              wrapT: "clamp-to-edge",
              transform: { repeat: [1, 1], offset: [0.2, 0.1] }
            }
          }
        }
      }).ok).toBe(true);
      expect(author.dispatch({ type: "set-node-transform", nodeId: "preset-pipe", transform: { position: [-1.8, 0, 0] } }).ok).toBe(true);
      expect(author.dispatch({ type: "set-node-transform", nodeId: "tex-pipe", transform: { position: [1.8, 0, 0] } }).ok).toBe(true);

      const connCmd = buildSaveDataConnectionCommand(author.getSnapshot(), {
        id: "conn-uv-browser",
        name: "UV Telemetry",
        baseUrl: "https://uv-browser.example.com",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && author.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(author.getSnapshot(), {
        id: "query-uv-browser",
        connectionId: "conn-uv-browser",
        name: "UV Pipe Data",
        method: "GET",
        readOnly: true,
        path: "/uv-pipe",
        headers: {},
        parameters: [],
        successCondition: null,
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "flowRate", label: "Flow rate", type: "number", nullable: false, unit: "m3/h", source: [{ kind: "key", key: "flowRate" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "temperature", label: "Temperature", type: "number", nullable: false, unit: "C", source: [{ kind: "key", key: "temperature" }], transform: { kind: "raw" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(queryCmd.ok && author.dispatch(queryCmd.command).ok).toBe(true);

      for (const objectNodeId of ["preset-pipe", "tex-pipe"] as const) {
        const bindCmd = buildSaveDataObjectBindingCommand(author.getSnapshot(), {
          objectNodeId,
          queryId: "query-uv-browser",
          deviceId: "uv-pipe-01",
          enabled: true,
          details: [{ key: "flowRate" }, { key: "temperature" }]
        });
        expect(bindCmd.ok && author.dispatch(bindCmd.command).ok).toBe(true);
      }

      expect(author.dispatch({
        type: "set-node-motions",
        nodeId: "preset-pipe",
        motions: [
          {
            id: "uv-preset",
            kind: "uv-motion",
            source: "preset",
            preset: "arrows",
            axis: "u",
            direction: "forward",
            speed: 0.5,
            repeatAlong: 4,
            repeatAcross: 1,
            color: "#0ea5e9",
            opacity: 0.85,
            trigger: { kind: "scene-load" }
          },
          {
            id: "map-preset-speed",
            kind: "data-mapping",
            propertyKey: "flowRate",
            property: "flow-speed",
            flowMotionId: "uv-preset",
            inputMin: -100,
            inputMax: 100,
            outputMin: -4,
            outputMax: 4,
            clamp: true
          },
          {
            id: "map-preset-color",
            kind: "data-mapping",
            propertyKey: "temperature",
            property: "flow-color",
            flowMotionId: "uv-preset",
            colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
          }
        ]
      }).ok).toBe(true);

      expect(author.dispatch({
        type: "set-node-motions",
        nodeId: "tex-pipe",
        motions: [
          {
            id: "uv-tex",
            kind: "uv-motion",
            source: "texture",
            preset: "water",
            textureSlot: "map",
            axis: "u",
            direction: "forward",
            speed: 0.5,
            repeatAlong: 1,
            repeatAcross: 1,
            color: "#0ea5e9",
            opacity: 0.85,
            trigger: { kind: "scene-load" }
          },
          {
            id: "map-tex-speed",
            kind: "data-mapping",
            propertyKey: "flowRate",
            property: "flow-speed",
            flowMotionId: "uv-tex",
            inputMin: -100,
            inputMax: 100,
            outputMin: -4,
            outputMax: 4,
            clamp: true
          },
          {
            id: "map-tex-color",
            kind: "data-mapping",
            propertyKey: "temperature",
            property: "flow-color",
            flowMotionId: "uv-tex",
            colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
          }
        ]
      }).ok).toBe(true);

      const exported = author.exportProject();
      expect(exported.ok).toBe(true);
      const packageBytes = exported.packageBytes!;
      author.dispose();

      for (const [framework, locale] of [["react", "en"], ["vue", "zh-CN"]] as const) {
        telemetry = { flowRate: 25, temperature: 30 };
        installStyles(
          `ek-browser-${framework}-styles`,
          framework === "react"
            ? [ReactWorkbenchStyles, ReactInspectorStyles]
            : [VueWorkbenchStyles, VueInspectorStyles]
        );
        const reopened = createEditor({ executor: createExecutor() });
        expect(reopened.importProject(packageBytes).ok, `${framework} import .ek3d`).toBe(true);
        const mounted = await mountFrameworkHost(framework, reopened, locale);
        cleanup = mounted.cleanup;
        const runtime = reopened.getRuntime()!;
        const canvas = mounted.host.querySelector("canvas")!;
        expect(canvas.getContext("webgl2") ?? canvas.getContext("webgl"), `${framework} WebGL context`).toBeTruthy();

        await waitForCondition(
          () => runtime.getNodeMotionPreviewState?.("preset-pipe", 0) === "ready" &&
            runtime.getNodeMotionPreviewState?.("tex-pipe", 0) === "ready",
          `${framework} UV pipes ready`
        );

        // Verify Inspector displays localized applicability warning on tex-pipe flow-color card
        await clickTreeItem(mounted.host, "TexPipe");
        await clickByText(mounted.host, locale === "en" ? "Motion" : "动效");
        const expectedTexColorHint = locale === "en"
          ? "Color overrides are ignored in Node texture mode"
          : "目标处于「节点自身贴图」模式时将忽略颜色覆盖";
        await waitForCondition(
          () => Boolean(mounted.host.textContent?.includes(expectedTexColorHint)),
          `${framework} tex-pipe flow-color applicability hint visible`
        );

        const findUvOverlays = () => {
          const overlays: Mesh[] = [];
          runtime.scene.traverse((obj) => {
            if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
              overlays.push(obj as Mesh);
            }
          });
          return overlays;
        };

        const texMesh = findFirstMesh(runtime.getNodeTarget("tex-pipe")!)!;
        const authoredTexMat = texMesh.material as MeshStandardMaterial;
        const authoredColorHex = authoredTexMat.color.getHexString();

        // Enter presentation mode
        await clickByText(mounted.host, locale === "en" ? "Presentation mode" : "展示模式");
        await waitForCondition(() => Boolean(runtime.isPresentationMode?.()), `${framework} presentation entered`);
        await waitForCondition(() => findUvOverlays().length === 1, `${framework} preset UV overlay mounted`);
        await waitForCondition(() => (texMesh.material as MeshStandardMaterial) !== authoredTexMat, `${framework} tex UV cloned`);

        const presetOverlay = findUvOverlays()[0]!;
        const presetMat = presetOverlay.material as { uniforms: Record<string, { value: unknown }> };
        const readHex = () => (presetMat.uniforms.uColor!.value as { getHexString(): string }).getHexString();
        const readPhase = () => presetMat.uniforms.uPhase!.value as number;
        const readTexOffset = () => (texMesh.material as MeshStandardMaterial).map!.offset.x;

        // 1. Positive speed (+1.0) & base color (#0ea5e9)
        await waitForCondition(() => readHex() === "0ea5e9" && presetMat.uniforms.uFlowDir!.value === 1, `${framework} initial preset flow`);
        const pPos0 = readPhase();
        await waitForCondition(() => {
          const forwardDelta = (readPhase() - pPos0 + 1) % 1;
          return forwardDelta > 0.02 && forwardDelta < 0.5;
        }, `${framework} preset positive phase advances`);

        // 2. Zero speed (0) -> both freeze in place while preset overlay remains VISIBLE
        telemetry = { flowRate: 0, temperature: 30 };
        await reopened.getDataService!().refreshPreview();
        await waitFrames(2);
        const pZero = readPhase();
        const tZero = readTexOffset();
        await waitFrames(6);
        expect(presetOverlay.visible, `${framework} preset overlay stays visible at speed 0`).toBe(true);
        expect(readPhase(), `${framework} preset phase frozen at speed 0`).toBeCloseTo(pZero, 4);
        expect(readTexOffset(), `${framework} tex offset frozen at speed 0`).toBeCloseTo(tZero, 4);

        // 3. Negative speed (-2.0) + alarm (90 -> #ef4444) -> both reverse smoothly, preset arrow flips & turns red, tex color untouched
        telemetry = { flowRate: -50, temperature: 90 };
        await reopened.getDataService!().refreshPreview();
        await waitForCondition(
          () => presetMat.uniforms.uFlowDir!.value === -1 && readHex() === "ef4444",
          `${framework} negative speed flip and alarm color`
        );
        const pNeg0 = readPhase();
        const tNeg0 = readTexOffset();
        await waitForCondition(() => {
          const presetReverseDelta = (pNeg0 - readPhase() + 1) % 1;
          const texReverseOffsetDelta = (readTexOffset() - tNeg0 + 1) % 1;
          return presetReverseDelta > 0.02 && presetReverseDelta < 0.5 &&
            texReverseOffsetDelta > 0.02 && texReverseOffsetDelta < 0.5;
        }, `${framework} both preset and texture UV reverse smoothly`);
        expect((texMesh.material as MeshStandardMaterial).color.getHexString(), `${framework} tex color protected from flow-color`).toBe(authoredColorHex);

        // 4. Stop data preview -> restores base speed (0.5 forward, uFlowDir = +1) & base color (#0ea5e9)
        reopened.getDataService!().stopPreview();
        await waitForCondition(
          () => readHex() === "0ea5e9" && presetMat.uniforms.uFlowDir!.value === 1,
          `${framework} stopPreview restores base color and direction`
        );

        // 5. Exit presentation -> clean restore
        await clickByText(mounted.host, locale === "en" ? "Exit presentation" : "退出展示");
        await waitForCondition(() => !runtime.isPresentationMode?.(), `${framework} presentation exited`);
        expect(findUvOverlays()).toHaveLength(0);
        expect(texMesh.material).toBe(authoredTexMat);

        mounted.cleanup();
        cleanup = null;
        document.body.innerHTML = "";
      }

      const webglErrors = consoleErrors.filter((line) =>
        /webgl|shader|gl_invalid|program/i.test(line)
      );
      expect(webglErrors, `Expected zero WebGL shader/program errors, got: ${webglErrors.join("\n")}`).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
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

  const loader = new ThreeGltfLoaderAdapter();
  if (framework === "react") {
    const root = createRoot(host);
    root.render(<ReactWorkbench editor={editor} locale={locale} loader={loader} />);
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
    locale,
    loader: markRaw(loader)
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
  return buildQuadAssemblyGlb(1, [
    { name: "DoorLeaf", children: [2] },
    { name: "DoorFrame", translation: [3, 0, 0], children: [3] },
    { name: "DoorLeafPanel", mesh: 0 },
    { name: "DoorFramePanel", mesh: 0 }
  ], [0, 1], "PanelMesh");
}

/**
 * Builds a valid binary GLB with StartButton at origin, Cylinder at +X, and AutoSlider at -X.
 */
function createStationAssemblyGlb(): Uint8Array<ArrayBuffer> {
  return buildQuadAssemblyGlb(0.8, [
    { name: "StartButton", children: [3] },
    { name: "Cylinder", translation: [2.5, 0, 0], children: [4] },
    { name: "AutoSlider", translation: [-2.5, 0, 0], children: [5] },
    { name: "StartButtonCap", mesh: 0 },
    { name: "CylinderRod", mesh: 0 },
    { name: "AutoSliderCarriage", mesh: 0 }
  ], [0, 1, 2], "PartMesh");
}

function createParallelSceneGlb(): Uint8Array<ArrayBuffer> {
  return buildQuadAssemblyGlb(0.7, [
    { name: "FanBlade", translation: [-2, 0, 0], children: [3] },
    { name: "DoorLeaf", translation: [0, 0, 0], children: [4] },
    { name: "Indicator", translation: [2, 0, 0], children: [5] },
    { name: "FanBladeMesh", mesh: 0 },
    { name: "DoorLeafMesh", mesh: 0 },
    { name: "IndicatorMesh", mesh: 0 }
  ], [0, 1, 2], "CellPartMesh");
}

function createScaleSceneGlb(): Uint8Array<ArrayBuffer> {
  return buildQuadAssemblyGlb(0.7, [
    { name: "Beacon", translation: [-2, 0, 0], children: [3] },
    { name: "TriggerButton", translation: [0, 0, 0], children: [4] },
    { name: "PopMarker", translation: [2, 0, 0], children: [5] },
    { name: "BeaconMesh", mesh: 0 },
    { name: "TriggerButtonMesh", mesh: 0 },
    { name: "PopMarkerMesh", mesh: 0 }
  ], [0, 1, 2], "MarkerPartMesh");
}

function createValveStationGlb(): Uint8Array<ArrayBuffer> {
  return buildQuadAssemblyGlb(0.9, [
    { name: "ValveHandle", translation: [0, 0, 0], children: [2] },
    { name: "AlarmBeacon", translation: [2.5, 0, 0], children: [3] },
    { name: "ValveHandleMesh", mesh: 0 },
    { name: "AlarmBeaconMesh", mesh: 0 }
  ], [0, 1], "ValvePartMesh");
}

function createBoxMeshBrowserGlb(name: string, size: readonly [number, number, number]): Uint8Array<ArrayBuffer> {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  const positions = new Float32Array([
    -hx, -hy, -hz,  hx, -hy, -hz,  hx,  hy, -hz, -hx,  hy, -hz,
    -hx, -hy,  hz,  hx, -hy,  hz,  hx,  hy,  hz, -hx,  hy,  hz
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5
  ]);
  const binLength = positions.byteLength + indices.byteLength;
  const binPadded = Math.ceil(binLength / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  new Uint8Array(binBuffer, 0, positions.byteLength).set(new Uint8Array(positions.buffer));
  new Uint8Array(binBuffer, positions.byteLength, indices.byteLength).set(new Uint8Array(indices.buffer));
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name: `${name}Mesh`, primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-hx, -hy, -hz], max: [hx, hy, hz] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR", min: [0], max: [7] }
    ]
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

function createUvBoxMeshBrowserGlb(name: string, size: readonly [number, number, number]): Uint8Array<ArrayBuffer> {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  const positions = new Float32Array([
    -hx, -hy, -hz,  hx, -hy, -hz,  hx,  hy, -hz, -hx,  hy, -hz,
    -hx, -hy,  hz,  hx, -hy,  hz,  hx,  hy,  hz, -hx,  hy,  hz
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5
  ]);
  const binLength = positions.byteLength + uvs.byteLength + indices.byteLength;
  const binPadded = Math.ceil(binLength / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  new Uint8Array(binBuffer, 0, positions.byteLength).set(new Uint8Array(positions.buffer));
  new Uint8Array(binBuffer, positions.byteLength, uvs.byteLength).set(new Uint8Array(uvs.buffer));
  new Uint8Array(binBuffer, positions.byteLength + uvs.byteLength, indices.byteLength).set(new Uint8Array(indices.buffer));
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name: `${name}Mesh`, primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2 }] }],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: uvs.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength + uvs.byteLength, byteLength: indices.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-hx, -hy, -hz], max: [hx, hy, hz] },
      { bufferView: 1, componentType: 5126, count: 8, type: "VEC2", min: [0, 0], max: [1, 1] },
      { bufferView: 2, componentType: 5123, count: 36, type: "SCALAR", min: [0], max: [7] }
    ]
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

function createMultiSlotPipeBrowserGlb(includeHot: boolean): Uint8Array<ArrayBuffer> {
  const parts: {
    name: string;
    centerX: number;
    size: readonly [number, number, number];
    color: readonly [number, number, number, number];
  }[] = [
    { name: "Flange", centerX: -1.8, size: [0.6, 1.0, 1.0], color: [0.4, 0.45, 0.55, 1] },
    { name: "ColdPipe", centerX: 0, size: [1.4, 0.8, 0.8], color: [0.5, 0.7, 0.85, 1] },
    ...(includeHot
      ? [{ name: "HotPipe", centerX: 1.8, size: [1.4, 0.8, 0.8] as const, color: [0.95, 0.5, 0.2, 1] as const }]
      : [])
  ];
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1
  ]);
  const chunks: { bytes: Uint8Array; target: number }[] = [
    { bytes: new Uint8Array(indices.buffer), target: 34963 },
    { bytes: new Uint8Array(uvs.buffer), target: 34962 }
  ];
  const accessors: Record<string, unknown>[] = [
    { bufferView: 0, componentType: 5123, count: 36, type: "SCALAR", min: [0], max: [7] },
    { bufferView: 1, componentType: 5126, count: 8, type: "VEC2", min: [0, 0], max: [1, 1] }
  ];
  const primitives: Record<string, unknown>[] = [];
  const materials: Record<string, unknown>[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]!;
    const hx = part.size[0] / 2;
    const hy = part.size[1] / 2;
    const hz = part.size[2] / 2;
    const cx = part.centerX;
    const positions = new Float32Array([
      cx - hx, -hy, -hz,  cx + hx, -hy, -hz,  cx + hx,  hy, -hz,  cx - hx,  hy, -hz,
      cx - hx, -hy,  hz,  cx + hx, -hy,  hz,  cx + hx,  hy,  hz,  cx - hx,  hy,  hz
    ]);
    const viewIndex = chunks.length;
    chunks.push({ bytes: new Uint8Array(positions.buffer), target: 34962 });
    const posAccessorIndex = accessors.length;
    accessors.push({
      bufferView: viewIndex,
      componentType: 5126,
      count: 8,
      type: "VEC3",
      min: [cx - hx, -hy, -hz],
      max: [cx + hx, hy, hz]
    });
    primitives.push({ attributes: { POSITION: posAccessorIndex, TEXCOORD_0: 1 }, indices: 0, material: i });
    materials.push({ name: part.name, pbrMetallicRoughness: { baseColorFactor: part.color } });
  }

  const bufferViews: Record<string, unknown>[] = [];
  let offset = 0;
  for (const chunk of chunks) {
    offset = Math.ceil(offset / 4) * 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: chunk.bytes.byteLength, target: chunk.target });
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
    nodes: [{ name: "DualPipeBody", mesh: 0 }],
    meshes: [{ name: "DualPipeMesh", primitives }],
    materials,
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

function createAnimatedForkliftBrowserGlb(): Uint8Array<ArrayBuffer> {
  const halfAngle = (30 * Math.PI / 180) / 2;
  return buildAnimatedQuadGlb(
    1.1,
    [
      { name: "Fork", children: [3] },
      { name: "Mast", translation: [0, 0, -0.5], children: [4] },
      { name: "Chassis", translation: [0, -0.5, 0], children: [5] },
      { name: "ForkPlate", mesh: 0 },
      { name: "MastColumn", mesh: 0 },
      { name: "ChassisBody", mesh: 0 }
    ],
    [0, 1, 2],
    "ForkliftPartMesh",
    [
      { name: "LiftForks", targetNode: 0, path: "translation", times: [0, 0.4], values: [0, 0, 0, 0, 2, 0] },
      { name: "TiltMast", targetNode: 1, path: "rotation", times: [0, 0.4], values: [0, 0, 0, 1, Math.sin(halfAngle), 0, 0, Math.cos(halfAngle)] },
      { name: "LowerForks", targetNode: 0, path: "translation", times: [0, 0.4], values: [0, 2, 0, 0, 0, 0] }
    ]
  );
}

function createForkliftReplacementBrowserGlb(): Uint8Array<ArrayBuffer> {
  return buildAnimatedQuadGlb(
    1.1,
    [
      { name: "Fork", children: [3] },
      { name: "Mast", translation: [0, 0, -0.5], children: [4] },
      { name: "Chassis", translation: [0, -0.5, 0], children: [5] },
      { name: "ForkPlate", mesh: 0 },
      { name: "MastColumn", mesh: 0 },
      { name: "ChassisBody", mesh: 0 }
    ],
    [0, 1, 2],
    "ForkliftPartMesh",
    [
      { name: "Drive", targetNode: 2, path: "translation", times: [0, 0.4], values: [0, -0.5, 0, 0, -0.5, 2] }
    ]
  );
}

function buildAnimatedQuadGlb(
  halfSize: number,
  nodes: Record<string, unknown>[],
  rootNodes: number[],
  meshName: string,
  clips: readonly {
    name: string;
    targetNode: number;
    path: "translation" | "rotation";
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

function findFirstMesh(root: { traverse(fn: (obj: unknown) => void): void }): Mesh | null {
  let found: Mesh | null = null;
  root.traverse((entry) => {
    if (!found && (entry as Mesh).isMesh) found = entry as Mesh;
  });
  return found;
}

async function createStripedPngBytes(): Promise<Uint8Array<ArrayBuffer>> {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0ea5e9";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = "#e0f2fe";
  ctx.fillRect(0, 0, 6, 16);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("PNG encode failed"))), "image/png")
  );
  return new Uint8Array(await blob.arrayBuffer());
}

function buildQuadAssemblyGlb(
  halfSize: number,
  nodes: Record<string, unknown>[],
  rootNodes: number[],
  meshName: string
): Uint8Array<ArrayBuffer> {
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
    scenes: [{ nodes: rootNodes }],
    nodes,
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

async function selectComboboxOption(host: HTMLElement, label: string, value: string): Promise<void> {
  const trigger = () => host.querySelector<HTMLElement>(`[role='combobox'][aria-label='${label}']`);
  await waitForCondition(() => trigger() !== null, `combobox "${label}"`);
  await userEvent.click(trigger()!);
  const option = () => document.querySelector<HTMLElement>(`[role='option'][data-ek-value='${value}']`);
  await waitForCondition(() => option() !== null, `option "${value}" for "${label}"`);
  await userEvent.click(option()!);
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
  const startedAt = performance.now();
  while (performance.now() - startedAt < 10_000) {
    const found = find();
    if (found) {
      await userEvent.click(found);
      return;
    }
    const collapsedToggle = host.querySelector<HTMLButtonElement>(".ek-workbench__tree-toggle[aria-expanded='false']");
    if (collapsedToggle) {
      await userEvent.click(collapsedToggle);
    }
    await waitFrames(1);
  }
  throw new Error(`Timed out waiting for treeitem "${label}"`);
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
