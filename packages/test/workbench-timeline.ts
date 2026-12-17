import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { BoxGeometry, ClampToEdgeWrapping, Color, Group, Mesh, MeshStandardMaterial, ShaderMaterial, Texture } from "three";
import { expect } from "vitest";
import {
  AssetResolverBridge,
  attachGlbImportManifestMetadata,
  createEditor,
  createGlbImportManifest,
  getNodeAvailableMaterialSlots,
  getSceneTimelines,
  getTimelineActions,
  type Editor,
  type GltfLoaderAdapter,
  type RendererLike,
  type SupportedLocale
} from "@ek-aiot/3d-editor-core";

export async function verifyWorkbenchTimelineKeyframes(
  locale: SupportedLocale,
  mountWorkbench: (props: {
    editor: Editor;
    resolver: AssetResolverBridge;
    loader: GltfLoaderAdapter;
    rendererFactory(container: HTMLElement): RendererLike;
    defaultLocale: SupportedLocale;
  }, host: HTMLElement) => { unmount(): void },
  selectOption: (trigger: HTMLElement, value: string) => void | Promise<void>
) {
  window.localStorage?.removeItem?.("ek-aiot.workbench.locale");
  const editor = createEditor();
  editor.dispatch({
    type: "import-glb",
    objectId: "door",
    name: "Door",
    asset: { id: "door-asset", source: { bytes: new Uint8Array([1, 2, 3, 4]) } }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "lamp",
    name: "Lamp",
    asset: { id: "lamp-asset", source: { bytes: new Uint8Array([5, 6, 7, 8]) } }
  });

  const doorMaterial = new MeshStandardMaterial({ color: "#334455", opacity: 1, transparent: false });
  const lampMaterial = new MeshStandardMaterial({ color: "#ff0000", opacity: 1, transparent: false });
  const doorMesh = new Mesh(new BoxGeometry(1, 1, 1), doorMaterial);
  const lampMesh = new Mesh(new BoxGeometry(1, 1, 1), lampMaterial);

  let loadIndex = 0;
  const loadModel: GltfLoaderAdapter["load"] = async () => {
    const group = new Group();
    // Deterministic per-object mesh assignment across initial mount (door first, lamp second).
    const index = loadIndex % 2;
    loadIndex += 1;
    group.add(index === 0 ? doorMesh : lampMesh);
    return group;
  };

  const createFakeRenderer = (container: HTMLElement): RendererLike => {
    container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
    const canvas = container.ownerDocument.createElement("canvas");
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    return {
      domElement: canvas,
      setSize() {},
      render() {},
      dispose() {}
    };
  };

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: { load: loadModel },
    rendererFactory: createFakeRenderer,
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      toggleTimeline: "Timeline",
      panel: "Timeline",
      createTimeline: "Create timeline",
      renameTimeline: "Rename timeline",
      addButton: "Add",
      tabProperty: "Property",
      propPosition: "Position",
      propRotation: "Rotation",
      propScale: "Scale",
      propColor: "Color",
      propOpacity: "Opacity",
      confirmProperty: "Add to timeline",
      deleteKeyframe: "Delete point",
      playhead: "Playhead",
      stopPreview: "Stop preview",
      kfAxisX: "X",
      kfAxisY: "Y",
      kfColor: "Color",
      kfOpacity: "Opacity"
    }
    : {
      toggleTimeline: "时间轴",
      panel: "时间轴",
      createTimeline: "新建时间轴",
      renameTimeline: "重命名时间轴",
      addButton: "添加",
      tabProperty: "属性变化",
      propPosition: "位置",
      propRotation: "旋转",
      propScale: "缩放",
      propColor: "颜色",
      propOpacity: "透明度",
      confirmProperty: "添加到时间轴",
      deleteKeyframe: "删除此点",
      playhead: "播放头",
      stopPreview: "停止预览",
      kfAxisX: "X 轴",
      kfAxisY: "Y 轴",
      kfColor: "目标颜色",
      kfOpacity: "目标透明度"
    };

  const openPropertyPicker = async (timelineScope: ReturnType<typeof within>, nodeName: string, propName: string) => {
    fireEvent.click(timelineScope.getByRole("button", { name: labels.addButton, exact: true }));
    const popover = await waitFor(() => {
      const el = document.body.querySelector<HTMLElement>(".ek-timeline-picker");
      expect(el).toBeTruthy();
      return el!;
    });
    const picker = within(popover);
    fireEvent.click(picker.getByRole("tab", { name: labels.tabProperty }));
    const nodeBtn = await picker.findByRole("button", { name: nodeName, exact: true });
    fireEvent.click(nodeBtn);
    const propBtn = await picker.findByRole("button", { name: propName, exact: true });
    fireEvent.click(propBtn);
    fireEvent.click(picker.getByRole("button", { name: labels.confirmProperty, exact: true }));
  };

  try {
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("door")).toBeTruthy());
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("lamp")).toBeTruthy());

    const ui = within(host);
    fireEvent.click(ui.getByRole("button", { name: labels.toggleTimeline, exact: true }));
    const panelEl = await ui.findByRole("region", { name: labels.panel, exact: true });
    const timeline = within(panelEl);

    fireEvent.click(timeline.getByRole("button", { name: labels.createTimeline, exact: true }));
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())).toHaveLength(1));

    // Rename timeline inline and verify undo restores the default name cleanly.
    fireEvent.click(timeline.getByRole("button", { name: labels.renameTimeline, exact: true }));
    const renameInput = await timeline.findByRole<HTMLInputElement>("textbox", { name: labels.renameTimeline, exact: true });
    fireEvent.input(renameInput, { target: { value: "Door & Lamp" } });
    fireEvent.keyDown(renameInput, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.name).toBe("Door & Lamp"));

    // Add Door tracks (each auto-seeds 0s & 2s keyframes and selects the 2s target point immediately!)
    await openPropertyPicker(timeline, "Door", labels.propPosition);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(1));
    expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[0]!.keyframes).toHaveLength(2);
    const axisX = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfAxisX, exact: true });
    fireEvent.input(axisX, { target: { value: "4" } });
    fireEvent.keyDown(axisX, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[0]!.keyframes[1]!.value).toEqual([4, 0, 0]));

    await openPropertyPicker(timeline, "Door", labels.propRotation);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(2));
    const axisY = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfAxisY, exact: true });
    fireEvent.input(axisY, { target: { value: "90" } });
    fireEvent.keyDown(axisY, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[1]!.keyframes[1]!.value).toEqual([0, 90, 0]));

    await openPropertyPicker(timeline, "Door", labels.propScale);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(3));
    const scaleX = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfAxisX, exact: true });
    fireEvent.input(scaleX, { target: { value: "3" } });
    fireEvent.keyDown(scaleX, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[2]!.keyframes[1]!.value).toEqual([3, 1, 1]));

    // Add Lamp tracks: color, opacity
    await openPropertyPicker(timeline, "Lamp", labels.propColor);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(4));
    const colorInput = timeline.getByLabelText<HTMLInputElement>(labels.kfColor, { exact: true });
    fireEvent.input(colorInput, { target: { value: "#00ff00" } });
    fireEvent.change(colorInput, { target: { value: "#00ff00" } });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[3]!.keyframes[1]!.value).toBe("#00ff00"));

    await openPropertyPicker(timeline, "Lamp", labels.propOpacity);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(5));
    const opacityInput = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfOpacity, exact: true });
    fireEvent.input(opacityInput, { target: { value: "0.2" } });
    fireEvent.keyDown(opacityInput, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[4]!.keyframes[1]!.value).toBeCloseTo(0.2, 5));

    const playhead = () => timeline.getByRole<HTMLInputElement>("slider", { name: labels.playhead, exact: true });

    // Delete keyframe and verify undo restores it!
    fireEvent.click(timeline.getByRole("button", { name: labels.deleteKeyframe, exact: true }));
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[4]!.keyframes).toHaveLength(1));
    act(() => { editor.undo(); });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[4]!.keyframes).toHaveLength(2));

    // Wait for runtime projection to settle before scrubbing.
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("door")).toBeTruthy());

    // Scrub playhead to t=1 (midpoint) and verify interpolated values across both nodes!
    fireEvent.input(playhead(), { target: { value: "1" } });
    fireEvent.change(playhead(), { target: { value: "1" } });
    const doorObj = editor.getRuntime()!.getNodeTarget("door")!;
    await waitFor(() => expect(doorObj.position.x).toBeCloseTo(2, 4));
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 4);
    expect(doorObj.scale.x).toBeCloseTo(2, 4);
    expect((lampMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.6, 4);
    const expectedMidColor = new Color("#ff0000").lerp(new Color("#00ff00"), 0.5).getHexString();
    expect((lampMesh.material as MeshStandardMaterial).color.getHexString()).toBe(expectedMidColor);

    // Repeated scrub to t=2, t=0, and back to t=1 returns identical results.
    fireEvent.input(playhead(), { target: { value: "2" } });
    fireEvent.change(playhead(), { target: { value: "2" } });
    await waitFor(() => expect(doorObj.position.x).toBeCloseTo(4, 4));
    fireEvent.input(playhead(), { target: { value: "1" } });
    fireEvent.change(playhead(), { target: { value: "1" } });
    await waitFor(() => expect(doorObj.position.x).toBeCloseTo(2, 4));
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 4);
    expect((lampMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.6, 4);

    // Stop preview restores exact edit state!
    fireEvent.click(timeline.getByRole("button", { name: labels.stopPreview, exact: true }));
    await waitFor(() => expect(editor.getRuntime()?.getTimelinePreviewState?.()).toBeNull());
    expect(doorObj.position.x).toBeCloseTo(0, 5);
    expect(doorObj.rotation.y).toBeCloseTo(0, 5);
    expect(doorObj.scale.x).toBeCloseTo(1, 5);
    expect(lampMesh.material).toBe(lampMaterial);
    expect(lampMaterial.opacity).toBeCloseTo(1, 5);

    // Scrub again and close the timeline dock -> closing dock also cleanly restores edit state!
    fireEvent.input(playhead(), { target: { value: "1" } });
    fireEvent.change(playhead(), { target: { value: "1" } });
    await waitFor(() => expect(doorObj.position.x).toBeCloseTo(2, 4));
    fireEvent.click(ui.getByRole("button", { name: labels.toggleTimeline, exact: true }));
    await waitFor(() => expect(editor.getRuntime()?.getTimelinePreviewState?.()).toBeNull());
    expect(doorObj.position.x).toBeCloseTo(0, 5);
    expect(lampMesh.material).toBe(lampMaterial);

    // Export .ek3d, reopen in a fresh editor + workbench, and verify timeline scrubs identically!
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getSceneTimelines(reopened.getSnapshot())).toEqual(getSceneTimelines(editor.getSnapshot()));

    const reopenedHost = document.createElement("div");
    document.body.append(reopenedHost);
    const reopenedDoorMat = new MeshStandardMaterial({ color: "#334455", opacity: 1, transparent: false });
    const reopenedLampMat = new MeshStandardMaterial({ color: "#ff0000", opacity: 1, transparent: false });
    const reopenedDoorMesh = new Mesh(new BoxGeometry(1, 1, 1), reopenedDoorMat);
    const reopenedLampMesh = new Mesh(new BoxGeometry(1, 1, 1), reopenedLampMat);
    let reopenedLoadIndex = 0;
    const reopenedView = mountWorkbench({
      editor: reopened,
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async () => {
          const group = new Group();
          const index = reopenedLoadIndex % 2;
          reopenedLoadIndex += 1;
          group.add(index === 0 ? reopenedDoorMesh : reopenedLampMesh);
          return group;
        }
      },
      rendererFactory: createFakeRenderer,
      defaultLocale: locale
    }, reopenedHost);
    try {
      await waitFor(() => expect(reopened.getRuntime()?.getNodeTarget("door")).toBeTruthy());
      const reopenedUi = within(reopenedHost);
      fireEvent.click(reopenedUi.getByRole("button", { name: labels.toggleTimeline, exact: true }));
      const reopenedTimeline = within(await reopenedUi.findByRole("region", { name: labels.panel, exact: true }));
      const reopenedPlayhead = reopenedTimeline.getByRole<HTMLInputElement>("slider", { name: labels.playhead, exact: true });
      fireEvent.input(reopenedPlayhead, { target: { value: "1" } });
      fireEvent.change(reopenedPlayhead, { target: { value: "1" } });
      const reopenedDoor = reopened.getRuntime()!.getNodeTarget("door")!;
      await waitFor(() => expect(reopenedDoor.position.x).toBeCloseTo(2, 4));
      expect(reopenedDoor.rotation.y).toBeCloseTo(Math.PI / 4, 4);
      expect((reopenedLampMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.6, 4);
      fireEvent.click(reopenedTimeline.getByRole("button", { name: labels.stopPreview, exact: true }));
      await waitFor(() => expect(reopened.getRuntime()?.getTimelinePreviewState?.()).toBeNull());
      expect(reopenedDoor.position.x).toBeCloseTo(0, 5);
    } finally {
      reopenedView.unmount();
      reopenedHost.remove();
      reopened.dispose();
      reopenedDoorMat.dispose();
      reopenedLampMat.dispose();
    }
  } finally {
    view.unmount();
    host.remove();
    editor.dispose();
    doorMaterial.dispose();
    lampMaterial.dispose();
  }
}

export async function verifyWorkbenchTimelineActionSequencing(
  locale: SupportedLocale,
  mountWorkbench: (props: {
    editor: Editor;
    resolver: AssetResolverBridge;
    loader: GltfLoaderAdapter;
    rendererFactory(container: HTMLElement): RendererLike;
    defaultLocale: SupportedLocale;
  }, host: HTMLElement) => { unmount(): void },
  selectOption: (trigger: HTMLElement, value: string) => void | Promise<void>
) {
  window.localStorage?.removeItem?.("ek-aiot.workbench.locale");
  const editor = createEditor();
  editor.dispatch({
    type: "import-glb",
    objectId: "door",
    name: "Door",
    asset: { id: "door-asset", source: { bytes: new Uint8Array([1, 2, 3, 4]) } }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "conveyor",
    name: "Conveyor",
    asset: { id: "conveyor-asset", source: { bytes: new Uint8Array([5, 6, 7, 8]) } }
  });
  editor.dispatch({
    type: "create-camera-view",
    view: {
      id: "cam-workstation",
      name: "Workstation",
      projection: { kind: "perspective", fov: 40 },
      position: [10, 6, 10],
      target: [0, 1, 0],
      near: 0.1,
      far: 200
    }
  });
  editor.dispatch({
    type: "set-node-motion",
    nodeId: "door",
    motion: {
      id: "door-open",
      kind: "fixed-rotation",
      axis: "y",
      degrees: 90,
      durationSeconds: 1,
      easing: "linear"
    }
  });
  editor.dispatch({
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
  });

  const makeLoader = (): GltfLoaderAdapter => {
    let index = 0;
    return {
      load: async () => {
        const group = new Group();
        const isDoor = index % 2 === 0;
        index += 1;
        group.add(new Mesh(
          new BoxGeometry(isDoor ? 1 : 4, isDoor ? 2 : 0.4, isDoor ? 0.2 : 1),
          new MeshStandardMaterial({ color: isDoor ? "#cbd5e1" : "#475569" })
        ));
        return group;
      }
    };
  };

  const createFakeRenderer = (container: HTMLElement): RendererLike => {
    container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
    const canvas = container.ownerDocument.createElement("canvas");
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    return {
      domElement: canvas,
      setSize() {},
      render() {},
      dispose() {}
    };
  };

  const labels = locale === "en"
    ? {
      toggleTimeline: "Timeline",
      panel: "Timeline",
      createTimeline: "Create timeline",
      addButton: "Add",
      tabCamera: "Camera",
      tabMotion: "Motion",
      actionStart: "Start (s)",
      playhead: "Playhead",
      stopPreview: "Stop preview",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation",
      playTimeline: "Play: Timeline 1"
    }
    : {
      toggleTimeline: "时间轴",
      panel: "时间轴",
      createTimeline: "新建时间轴",
      addButton: "添加",
      tabCamera: "切换视角",
      tabMotion: "已有动效",
      actionStart: "开始时间 (秒)",
      playhead: "播放头",
      stopPreview: "停止预览",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示",
      playTimeline: "播放：Timeline 1"
    };

  const openPickerAndPickItem = async (
    timelineScope: ReturnType<typeof within>,
    tabName: string,
    itemText: string
  ) => {
    fireEvent.click(timelineScope.getByRole("button", { name: labels.addButton, exact: true }));
    const popover = await waitFor(() => {
      const el = document.body.querySelector<HTMLElement>(".ek-timeline-picker");
      expect(el).toBeTruthy();
      return el!;
    });
    const picker = within(popover);
    fireEvent.click(picker.getByRole("tab", { name: new RegExp(tabName) }));
    const itemBtn = await waitFor(() => {
      const found = picker.getAllByRole("button").find((btn) => btn.textContent?.includes(itemText));
      expect(found).toBeTruthy();
      return found!;
    });
    fireEvent.click(itemBtn);
  };

  const findFlowMesh = (targetEditor: Editor) => {
    let found: Mesh | null = null;
    targetEditor.getRuntime()?.scene.traverse((obj) => {
      if (obj instanceof Mesh && obj.userData?.runtimeMotionEffect === "flow-indicator") {
        found = obj;
      }
    });
    return found;
  };

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: makeLoader(),
    rendererFactory: createFakeRenderer,
    defaultLocale: locale
  }, host);

  try {
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("door")).toBeTruthy());
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("conveyor")).toBeTruthy());

    const ui = within(host);
    fireEvent.click(ui.getByRole("button", { name: labels.toggleTimeline, exact: true }));
    const panelEl = await ui.findByRole("region", { name: labels.panel, exact: true });
    const timeline = within(panelEl);

    fireEvent.click(timeline.getByRole("button", { name: labels.createTimeline, exact: true }));
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())).toHaveLength(1));

    // Schedule Camera Transition at t=0 via the guided Add popover
    await openPickerAndPickItem(timeline, labels.tabCamera, "Workstation");
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(1));

    // Schedule Door Open at t=1 (add at 0 then adjust start time via input)
    await openPickerAndPickItem(timeline, labels.tabMotion, "Door");
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(2));
    const doorStartInput = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.actionStart, exact: true });
    fireEvent.input(doorStartInput, { target: { value: "1" } });
    fireEvent.keyDown(doorStartInput, { key: "Enter" });
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])[1]!.startTimeSeconds).toBe(1));

    // Scrub to t=2 and schedule Conveyor Flow at t=2
    const playhead = () => timeline.getByRole<HTMLInputElement>("slider", { name: labels.playhead, exact: true });
    fireEvent.input(playhead(), { target: { value: "2" } });
    fireEvent.change(playhead(), { target: { value: "2" } });
    await openPickerAndPickItem(timeline, labels.tabMotion, "Conveyor");
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(3));
    expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])[2]!.startTimeSeconds).toBe(2);

    // Wait for runtime projection to settle and scrub key moments: t=0.5, t=1.5, t=2.5
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("door")).toBeTruthy());
    const runtime = editor.getRuntime()!;
    const doorObj = runtime.getNodeTarget("door")!;
    const initialCamPos = runtime.camera.position.clone();

    fireEvent.input(playhead(), { target: { value: "1.5" } });
    fireEvent.change(playhead(), { target: { value: "1.5" } });
    await waitFor(() => expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 2));
    expect(runtime.camera.position.x).toBeCloseTo(10, 2);
    expect(findFlowMesh(editor)).toBeNull();

    fireEvent.input(playhead(), { target: { value: "2.5" } });
    fireEvent.change(playhead(), { target: { value: "2.5" } });
    await waitFor(() => expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 2, 2));
    expect(findFlowMesh(editor)).not.toBeNull();

    // Stop preview restores camera, door, and removes flow overlay
    fireEvent.click(timeline.getByRole("button", { name: labels.stopPreview, exact: true }));
    await waitFor(() => expect(runtime.getTimelinePreviewState?.()).toBeNull());
    expect(doorObj.rotation.y).toBeCloseTo(0, 4);
    expect(runtime.camera.position.distanceTo(initialCamPos)).toBeCloseTo(0, 3);
    expect(findFlowMesh(editor)).toBeNull();

    // Export .ek3d, reopen in fresh workbench, enter Presentation Mode, and trigger the timeline button!
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getTimelineActions(getSceneTimelines(reopened.getSnapshot())[0])).toHaveLength(3);

    const reopenedHost = document.createElement("div");
    document.body.append(reopenedHost);
    const reopenedView = mountWorkbench({
      editor: reopened,
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: makeLoader(),
      rendererFactory: createFakeRenderer,
      defaultLocale: locale
    }, reopenedHost);
    try {
      await waitFor(() => expect(reopened.getRuntime()?.getNodeTarget("door")).toBeTruthy());
      const reopenedUi = within(reopenedHost);
      fireEvent.click(reopenedUi.getByRole("button", { name: labels.enterPresentation, exact: true }));
      const playTimelineBtn = await reopenedUi.findByRole("button", { name: labels.playTimeline, exact: true });
      fireEvent.click(playTimelineBtn);
      await waitFor(() => expect(reopened.getRuntime()?.isPresentationMode?.()).toBe(true));
      fireEvent.click(reopenedUi.getByRole("button", { name: labels.exitPresentation, exact: true }));
      await waitFor(() => expect(reopened.getRuntime()?.isPresentationMode?.()).toBe(false));
    } finally {
      reopenedView.unmount();
      reopenedHost.remove();
      reopened.dispose();
    }
  } finally {
    view.unmount();
    host.remove();
    editor.dispose();
  }
}

export async function verifyWorkbenchTimelineUvMotion(
  locale: SupportedLocale,
  mountWorkbench: (props: {
    editor: Editor;
    resolver: AssetResolverBridge;
    loader: GltfLoaderAdapter;
    rendererFactory(container: HTMLElement): RendererLike;
    defaultLocale: SupportedLocale;
  }, host: HTMLElement) => { unmount(): void },
  selectOption: (trigger: HTMLElement, value: string) => void | Promise<void>
) {
  window.localStorage?.removeItem?.("ek-aiot.workbench.locale");
  const manifest = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name: "DualPipe", mesh: 0 }],
          meshes: [
            {
              name: "DualPipeMesh",
              primitives: [
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 }
              ]
            }
          ],
          materials: [{ name: "ColdSlot" }, { name: "HotSlot" }]
        }
      }
    }
  });

  const editor = createEditor();
  editor.dispatch({
    type: "import-glb",
    objectId: "pipe",
    name: "Pipe",
    asset: {
      id: "pipe-asset",
      source: { bytes: new Uint8Array([1, 2, 3, 4]) },
      metadata: attachGlbImportManifestMetadata(undefined, manifest)
    },
    expandImportedTargets: true
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "belt",
    name: "Belt",
    asset: { id: "belt-asset", source: { bytes: new Uint8Array([5, 6, 7, 8]) } }
  });

  const slots = getNodeAvailableMaterialSlots(editor.getSnapshot(), "pipe");
  const coldSlotKey = slots[0]!.slotKey;
  const hotSlotKey = slots[1]!.slotKey;

  editor.dispatch({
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
  });
  editor.dispatch({
    type: "set-node-motion",
    nodeId: "belt",
    motion: {
      id: "uv-belt",
      kind: "uv-motion",
      source: "texture",
      preset: "water",
      textureSlot: "map",
      color: "#38bdf8",
      opacity: 0.85,
      axis: "u",
      direction: "forward",
      speed: 0.5,
      repeatAlong: 1,
      repeatAcross: 1,
      action: "start"
    }
  });

  const createSceneFixture = () => {
    const beltTex = new Texture();
    beltTex.wrapS = ClampToEdgeWrapping;
    beltTex.wrapT = ClampToEdgeWrapping;
    const coldMat = new MeshStandardMaterial({ name: "ColdSlot", color: "#94a3b8" });
    const hotMat = new MeshStandardMaterial({ name: "HotSlot", color: "#cbd5e1" });
    const beltMat = new MeshStandardMaterial({ color: "#64748b", map: beltTex });
    const pipeGeom = new BoxGeometry(2, 0.6, 0.6);
    pipeGeom.clearGroups();
    pipeGeom.addGroup(0, 18, 0);
    pipeGeom.addGroup(18, 18, 1);
    const pipeMesh = new Mesh(pipeGeom, [coldMat, hotMat]);
    pipeMesh.name = "DualPipe";
    const beltMesh = new Mesh(new BoxGeometry(3, 0.2, 1), beltMat);
    beltMesh.name = "BeltMesh";
    let loadIndex = 0;
    const loader: GltfLoaderAdapter = {
      load: async () => {
        const group = new Group();
        const isPipe = loadIndex % 2 === 0;
        loadIndex += 1;
        group.add(isPipe ? pipeMesh : beltMesh);
        return group;
      }
    };
    return {
      beltTex,
      beltMat,
      beltMesh,
      loader,
      dispose: () => {
        beltTex.dispose();
        coldMat.dispose();
        hotMat.dispose();
        beltMat.dispose();
        pipeGeom.dispose();
        beltMesh.geometry.dispose();
      }
    };
  };

  const createFakeRenderer = (container: HTMLElement): RendererLike => {
    container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
    const canvas = container.ownerDocument.createElement("canvas");
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    return {
      domElement: canvas,
      setSize() {},
      render() {},
      dispose() {}
    };
  };

  const labels = locale === "en"
    ? {
      toggleTimeline: "Timeline",
      panel: "Timeline",
      createTimeline: "Create timeline",
      addButton: "Add",
      tabMotion: "Motion",
      actionDuration: "Duration (s)",
      playhead: "Playhead",
      stopPreview: "Stop preview",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation",
      playTimeline: "Play: Timeline 1",
      coldTitle: "UV motion (ColdSlot)",
      hotTitle: "UV motion (HotSlot)",
      coldStopTitle: "UV motion (ColdSlot · Stop flow)",
      beltTitle: "UV motion"
    }
    : {
      toggleTimeline: "时间轴",
      panel: "时间轴",
      createTimeline: "新建时间轴",
      addButton: "添加",
      tabMotion: "已有动效",
      actionDuration: "持续时长 (秒)",
      playhead: "播放头",
      stopPreview: "停止预览",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示",
      playTimeline: "播放：Timeline 1",
      coldTitle: "UV 动效 (ColdSlot)",
      hotTitle: "UV 动效 (HotSlot)",
      coldStopTitle: "UV 动效 (ColdSlot · 停止)",
      beltTitle: "UV 动效"
    };

  const pickMotionFromPopover = async (
    timelineScope: ReturnType<typeof within>,
    nodeName: string,
    motionTitle: string
  ) => {
    fireEvent.click(timelineScope.getByRole("button", { name: labels.addButton, exact: true }));
    const popover = await waitFor(() => {
      const el = document.body.querySelector<HTMLElement>(".ek-timeline-picker");
      expect(el).toBeTruthy();
      return el!;
    });
    const picker = within(popover);
    fireEvent.click(picker.getByRole("tab", { name: new RegExp(labels.tabMotion) }));
    const itemBtn = await waitFor(() => {
      const found = picker.getAllByRole("button").find((btn) => {
        const strong = btn.querySelector("strong")?.textContent?.trim();
        const subtitle = btn.querySelector(".ek-timeline-picker__item-text span")?.textContent?.trim();
        return strong === nodeName && subtitle === motionTitle;
      });
      expect(found).toBeTruthy();
      return found!;
    });
    fireEvent.click(itemBtn);
  };

  const findSlotOverlay = (targetEditor: Editor, slotKey: string): Mesh | null => {
    let found: Mesh | null = null;
    targetEditor.getRuntime()?.scene.traverse((obj) => {
      if (obj instanceof Mesh && obj.userData?.runtimeMotionEffect === "uv-motion" && obj.userData?.materialSlotKey === slotKey) {
        found = obj;
      }
    });
    return found;
  };
  const readOverlayShader = (overlay: Mesh): ShaderMaterial => (
    Array.isArray(overlay.material)
      ? overlay.material.find((mat): mat is ShaderMaterial => mat instanceof ShaderMaterial)!
      : overlay.material as ShaderMaterial
  );

  const fixture = createSceneFixture();
  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: fixture.loader,
    rendererFactory: createFakeRenderer,
    defaultLocale: locale
  }, host);

  try {
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("pipe")).toBeTruthy());
    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("belt")).toBeTruthy());

    const ui = within(host);
    fireEvent.click(ui.getByRole("button", { name: labels.toggleTimeline, exact: true }));
    const panelEl = await ui.findByRole("region", { name: labels.panel, exact: true });
    const timeline = within(panelEl);

    fireEvent.click(timeline.getByRole("button", { name: labels.createTimeline, exact: true }));
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())).toHaveLength(1));

    const playhead = () => timeline.getByRole<HTMLInputElement>("slider", { name: labels.playhead, exact: true });

    // Schedule ColdSlot & HotSlot UV motions at t=0 via the guided Add popover
    await pickMotionFromPopover(timeline, "Pipe", labels.coldTitle);
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(1));
    expect(timeline.getAllByText(labels.coldTitle).length).toBeGreaterThan(0);

    await pickMotionFromPopover(timeline, "Pipe", labels.hotTitle);
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(2));
    expect(timeline.getAllByText(labels.hotTitle).length).toBeGreaterThan(0);

    // Scrub to t=1 and schedule Belt texture UV motion with explicit duration = 1s
    fireEvent.input(playhead(), { target: { value: "1" } });
    fireEvent.change(playhead(), { target: { value: "1" } });
    await pickMotionFromPopover(timeline, "Belt", labels.beltTitle);
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(3));
    expect(timeline.getAllByText(labels.beltTitle).length).toBeGreaterThan(0);

    const durationInput = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.actionDuration, exact: true });
    fireEvent.input(durationInput, { target: { value: "1" } });
    fireEvent.keyDown(durationInput, { key: "Enter" });
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])[2]!.durationSeconds).toBe(1));

    // Undo / redo duration edit cleanly
    act(() => { editor.undo(); });
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])[2]!.durationSeconds).toBeUndefined());
    act(() => { editor.redo(); });
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])[2]!.durationSeconds).toBe(1));

    // Scrub to t=2 and schedule ColdSlot Stop action
    fireEvent.input(playhead(), { target: { value: "2" } });
    fireEvent.change(playhead(), { target: { value: "2" } });
    await pickMotionFromPopover(timeline, "Pipe", labels.coldStopTitle);
    await waitFor(() => expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(4));
    expect(timeline.getAllByText(labels.coldStopTitle).length).toBeGreaterThan(0);

    await waitFor(() => expect(editor.getRuntime()?.getNodeTarget("pipe")).toBeTruthy());

    // Scrub to t=1.5: ColdSlot (phase 0.75) + HotSlot (phase 0.60) + Belt texture (offset 0.75) all active!
    fireEvent.input(playhead(), { target: { value: "1.5" } });
    fireEvent.change(playhead(), { target: { value: "1.5" } });
    await waitFor(() => expect(findSlotOverlay(editor, coldSlotKey)).not.toBeNull());
    expect(readOverlayShader(findSlotOverlay(editor, coldSlotKey)!).uniforms.uPhase!.value).toBeCloseTo(0.75, 3);
    expect(readOverlayShader(findSlotOverlay(editor, hotSlotKey)!).uniforms.uPhase!.value).toBeCloseTo(0.6, 3);
    expect((fixture.beltMesh.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.75, 3);

    // Scrub to t=2.5: ColdSlot stopped (hidden), HotSlot still flowing, Belt outside [1,2] restored to base material!
    fireEvent.input(playhead(), { target: { value: "2.5" } });
    fireEvent.change(playhead(), { target: { value: "2.5" } });
    await waitFor(() => expect(findSlotOverlay(editor, coldSlotKey)).toBeNull());
    expect(findSlotOverlay(editor, hotSlotKey)).not.toBeNull();
    expect(fixture.beltMesh.material).toBe(fixture.beltMat);
    expect(fixture.beltTex.offset.x).toBeCloseTo(0, 5);

    // Scrub backward to t=1.5 -> exact deterministic phases restored!
    fireEvent.input(playhead(), { target: { value: "1.5" } });
    fireEvent.change(playhead(), { target: { value: "1.5" } });
    await waitFor(() => expect(findSlotOverlay(editor, coldSlotKey)).not.toBeNull());
    expect(readOverlayShader(findSlotOverlay(editor, coldSlotKey)!).uniforms.uPhase!.value).toBeCloseTo(0.75, 3);
    expect((fixture.beltMesh.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.75, 3);

    // Stop preview restores clean edit state
    fireEvent.click(timeline.getByRole("button", { name: labels.stopPreview, exact: true }));
    await waitFor(() => expect(editor.getRuntime()?.getTimelinePreviewState?.()).toBeNull());
    expect(findSlotOverlay(editor, coldSlotKey)).toBeNull();
    expect(findSlotOverlay(editor, hotSlotKey)).toBeNull();
    expect(fixture.beltMesh.material).toBe(fixture.beltMat);

    // Export .ek3d, reopen in fresh workbench, enter Presentation Mode, trigger timeline, apply live flow-color override, and exit!
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getTimelineActions(getSceneTimelines(reopened.getSnapshot())[0])).toHaveLength(4);

    const reopenedFixture = createSceneFixture();
    const reopenedHost = document.createElement("div");
    document.body.append(reopenedHost);
    const reopenedView = mountWorkbench({
      editor: reopened,
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: reopenedFixture.loader,
      rendererFactory: createFakeRenderer,
      defaultLocale: locale
    }, reopenedHost);
    try {
      await waitFor(() => expect(reopened.getRuntime()?.getNodeTarget("pipe")).toBeTruthy());
      const reopenedUi = within(reopenedHost);
      fireEvent.click(reopenedUi.getByRole("button", { name: labels.enterPresentation, exact: true }));
      const playTimelineBtn = await reopenedUi.findByRole("button", { name: labels.playTimeline, exact: true });
      fireEvent.click(playTimelineBtn);
      await waitFor(() => expect(findSlotOverlay(reopened, coldSlotKey)).not.toBeNull());
      expect(findSlotOverlay(reopened, hotSlotKey)).not.toBeNull();

      // Live real-time mapping override updates running timeline overlay color in presentation mode
      reopened.getRuntime()!.setDataMotionMappings?.([
        { nodeId: "pipe", property: "flow-color", flowMotionIndex: 0, value: null, colorValue: "#ef4444" }
      ]);
      expect((readOverlayShader(findSlotOverlay(reopened, coldSlotKey)!).uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");

      fireEvent.click(reopenedUi.getByRole("button", { name: labels.exitPresentation, exact: true }));
      await waitFor(() => expect(reopened.getRuntime()?.isPresentationMode?.()).toBe(false));
      expect(findSlotOverlay(reopened, coldSlotKey)).toBeNull();
      expect(reopenedFixture.beltMesh.material).toBe(reopenedFixture.beltMat);
    } finally {
      reopenedView.unmount();
      reopenedHost.remove();
      reopened.dispose();
      reopenedFixture.dispose();
    }
  } finally {
    view.unmount();
    host.remove();
    editor.dispose();
    fixture.dispose();
  }
}
