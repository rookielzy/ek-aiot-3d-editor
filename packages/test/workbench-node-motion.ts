import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { AnimationClip, BoxGeometry, ClampToEdgeWrapping, Group, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, QuaternionKeyframeTrack, RepeatWrapping, ShaderMaterial, Texture, Vector3, VectorKeyframeTrack } from "three";
import { expect } from "vitest";
import {
  AssetResolverBridge, attachGlbImportManifestMetadata, buildDataConfigProblems, buildDeleteNodeDeviceBindingCommand, buildSaveDataConnectionCommand, buildSaveNodeDeviceBindingCommand, createEditor, createGlbImportManifest, getNodeAvailableMaterialSlots, getNodeMotions, planGlbImportRemap,
  type DataRequestExecutor, type DataResponseDescriptor, type Editor, type GltfLoaderAdapter, type NodeMotion, type RendererLike, type SceneImportedGlbNode, type SupportedLocale
} from "@ek-aiot/3d-editor-core";

export async function verifyWorkbenchNodeMotion(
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
    type: "import-glb", objectId: "fan", name: "Fan", expandImportedTargets: true,
    asset: { id: "fan-asset", metadata: glbMetadata(["Blade"]) }
  });
  editor.dispatch({
    type: "import-glb", objectId: "incomplete", name: "Incomplete model", expandImportedTargets: true,
    asset: { id: "incomplete-asset", metadata: glbMetadata(["Holder", "Missing blade"]) }
  });
  const bladeId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Blade")!.id;
  const missingId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Missing blade")!.id;
  editor.dispatch({ type: "set-node-motion", nodeId: missingId, motion: { kind: "continuous-spin", axis: "x", degreesPerSecond: 30 } });
  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: { load: async (asset) => {
      const model = new Group();
      if (asset.uri === "/fan-asset.glb") {
        const blade = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
        blade.name = "Blade";
        model.add(blade);
      }
      return model;
    } },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);
  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      add: "Add continuous spin",
      addPingPong: "Add ping-pong translation",
      addFixedRotation: "Add fixed-angle rotation",
      addOneWayTranslation: "Add one-way translation",
      kind: "Motion type",
      localAxis: "Local axis",
      parentAxis: "Parent axis",
      speed: "Speed (°/s)",
      degrees: "Target angle (°)",
      distance: "Distance (units)",
      duration: "One-way duration (s)",
      fixedDuration: "Duration (s)",
      easing: "Easing",
      playbackMode: "Playback",
      delay: "Start delay (s)",
      endBehavior: "End behavior",
      trigger: "Trigger",
      triggerTarget: "Trigger object",
      invalidDegrees: "Enter a finite target angle. Use 0 to return to the edit pose or a negative value to rotate in the opposite direction.",
      invalidDistance: "Enter a finite, nonzero distance. Use a negative value to move in the opposite direction.",
      invalidDuration: "Enter a finite duration greater than zero.",
      invalidDelay: "Enter a finite delay of zero or greater.",
      preview: "Preview",
      stop: "Stop",
      transform: "Transform",
      remove: "Remove",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation",
      missing: "The GLB target could not be resolved for preview."
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      add: "添加持续自转",
      addPingPong: "添加往返移动",
      addFixedRotation: "添加定角旋转",
      addOneWayTranslation: "添加单程移动",
      kind: "动效类型",
      localAxis: "局部轴",
      parentAxis: "父级轴",
      speed: "转速 (°/秒)",
      degrees: "目标角度 (°)",
      distance: "位移 (场景单位)",
      duration: "单程时长 (秒)",
      fixedDuration: "时长 (秒)",
      easing: "缓动",
      playbackMode: "播放方式",
      delay: "启动延迟 (秒)",
      endBehavior: "末帧行为",
      trigger: "触发方式",
      triggerTarget: "触发对象",
      invalidDegrees: "请输入有限的目标角度。0 表示回到编辑姿态，负值表示反方向旋转。",
      invalidDistance: "请输入有限的非零位移。负值表示沿该轴反方向移动。",
      invalidDuration: "请输入有限且大于零的时长。",
      invalidDelay: "请输入有限且大于等于零的延迟时间。",
      preview: "预览",
      stop: "停止",
      transform: "变换",
      remove: "移除",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示",
      missing: "无法解析 GLB 子节点，暂时无法预览。"
    };
  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(bladeId)).toBe("ready"));
    const canvas = host.querySelector("canvas")!;
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 1 });
    expect(editor.getSnapshot().selection.nodeId).toBe("fan");
    fireEvent.dblClick(canvas, { clientX: 120, clientY: 120, button: 0 });
    expect(editor.getSnapshot().selection.nodeId).toBe(bladeId);
    const motionTab = await inspector.findByRole("tab", { name: labels.tab, exact: true });
    fireEvent.click(motionTab);
    const motion = within(await inspector.findByRole("tabpanel", { name: labels.tab, exact: true }));
    const button = (name: string) => motion.getByRole<HTMLButtonElement>("button", { name, exact: true });
    const combobox = (name: string) => motion.getByRole<HTMLElement>("combobox", { name, exact: true });
    const numberInput = (name: string) => motion.getByRole<HTMLInputElement>("spinbutton", { name, exact: true });
    const speed = () => numberInput(labels.speed);
    const degrees = () => numberInput(labels.degrees);
    const distance = () => numberInput(labels.distance);
    const duration = () => numberInput(labels.duration);
    const fixedDuration = () => numberInput(labels.fixedDuration);
    fireEvent.click(button(labels.add));
    await waitFor(() => expect(speed().value).toBe("90"));

    fireEvent.input(speed(), { target: { value: "0" } });
    fireEvent.keyDown(speed(), { key: "Enter" });
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.degreesPerSecond", 90);
    await motion.findByRole("alert");
    fireEvent.input(speed(), { target: { value: "-45" } });
    fireEvent.keyDown(speed(), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.degreesPerSecond", -45));

    await waitFor(() => expect(button(labels.preview).disabled).toBe(false));
    fireEvent.click(button(labels.preview));
    await waitFor(() => expect(button(labels.stop).disabled).toBe(false));
    expect(speed().disabled).toBe(true);
    fireEvent.click(button(labels.stop));
    await waitFor(() => expect(speed().disabled).toBe(false));
    fireEvent.click(button(labels.preview));
    await motion.findByRole("button", { name: labels.stop, exact: true });
    fireEvent.click(inspector.getByRole("tab", { name: labels.transform, exact: true }));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(bladeId)).toBe("ready"));
    fireEvent.click(motionTab);
    await waitFor(() => expect(speed().disabled).toBe(false));

    // Switch from continuous spin to ping-pong translation (defaults) and verify single undo restores spin.
    await selectOption(combobox(labels.kind), "ping-pong-translation");
    await waitFor(() => expect(distance().value).toBe("1"));
    expect(duration().value).toBe("2");
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion", {
      kind: "ping-pong-translation",
      axis: "x",
      distance: 1,
      durationSeconds: 2
    });
    act(() => { editor.undo(); });
    await waitFor(() => expect(speed().value).toBe("-45"));
    act(() => { editor.redo(); });
    await waitFor(() => expect(distance().value).toBe("1"));

    // Validate distance (finite, nonzero) and duration (finite, positive).
    fireEvent.input(distance(), { target: { value: "0" } });
    fireEvent.keyDown(distance(), { key: "Enter" });
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.distance", 1);
    expect((await motion.findByRole("alert")).textContent).toBe(labels.invalidDistance);
    fireEvent.input(distance(), { target: { value: "-1.5" } });
    fireEvent.keyDown(distance(), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.distance", -1.5));

    fireEvent.input(duration(), { target: { value: "0" } });
    fireEvent.keyDown(duration(), { key: "Enter" });
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.durationSeconds", 2);
    expect((await motion.findByRole("alert")).textContent).toBe(labels.invalidDuration);
    fireEvent.input(duration(), { target: { value: "-2" } });
    fireEvent.keyDown(duration(), { key: "Enter" });
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.durationSeconds", 2);
    fireEvent.input(duration(), { target: { value: "1.5" } });
    fireEvent.keyDown(duration(), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.durationSeconds", 1.5));

    await selectOption(combobox(labels.parentAxis), "z");
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion", {
      kind: "ping-pong-translation",
      axis: "z",
      distance: -1.5,
      durationSeconds: 1.5
    }));

    // Switch back from ping-pong to continuous spin (defaults) and verify single undo restores ping-pong.
    await selectOption(combobox(labels.kind), "continuous-spin");
    await waitFor(() => expect(speed().value).toBe("90"));
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion", {
      kind: "continuous-spin",
      axis: "y",
      degreesPerSecond: 90
    });
    act(() => { editor.undo(); });
    await waitFor(() => expect(distance().value).toBe("-1.5"));
    expect(duration().value).toBe("1.5");

    // Preview locks ping-pong controls and stops when clicking stop or leaving the Motion tab.
    fireEvent.click(button(labels.preview));
    await waitFor(() => expect(button(labels.stop).disabled).toBe(false));
    expect(distance().disabled).toBe(true);
    expect(duration().disabled).toBe(true);
    fireEvent.click(button(labels.stop));
    await waitFor(() => expect(distance().disabled).toBe(false));
    fireEvent.click(button(labels.preview));
    await motion.findByRole("button", { name: labels.stop, exact: true });
    fireEvent.click(inspector.getByRole("tab", { name: labels.transform, exact: true }));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(bladeId)).toBe("ready"));
    fireEvent.click(motionTab);
    await waitFor(() => expect(distance().disabled).toBe(false));

    // Switch to fixed-angle rotation, validate fields (axis, target angle, duration, easing), preview & stop.
    await selectOption(combobox(labels.kind), "fixed-rotation");
    await waitFor(() => expect(degrees().value).toBe("90"));
    expect(fixedDuration().value).toBe("1");
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion", {
      kind: "fixed-rotation",
      axis: "y",
      degrees: 90,
      durationSeconds: 1,
      easing: "ease-in-out"
    });
    fireEvent.input(degrees(), { target: { value: "" } });
    fireEvent.keyDown(degrees(), { key: "Enter" });
    expect((await motion.findByRole("alert")).textContent).toBe(labels.invalidDegrees);
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.degrees", 90);
    fireEvent.input(degrees(), { target: { value: "0" } });
    fireEvent.keyDown(degrees(), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.degrees", 0));
    fireEvent.input(degrees(), { target: { value: "-90" } });
    fireEvent.keyDown(degrees(), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.degrees", -90));
    fireEvent.input(degrees(), { target: { value: "90" } });
    fireEvent.keyDown(degrees(), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.degrees", 90));
    fireEvent.input(fixedDuration(), { target: { value: "1.5" } });
    fireEvent.keyDown(fixedDuration(), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion.durationSeconds", 1.5));
    await selectOption(combobox(labels.easing), "ease-out");
    await selectOption(combobox(labels.localAxis), "z");
    await waitFor(() => expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion", {
      kind: "fixed-rotation",
      axis: "z",
      degrees: 90,
      durationSeconds: 1.5,
      easing: "ease-out"
    }));
    fireEvent.click(button(labels.preview));
    await waitFor(() => expect(button(labels.stop).disabled).toBe(false));
    expect(degrees().disabled).toBe(true);
    expect(fixedDuration().disabled).toBe(true);
    fireEvent.click(button(labels.stop));
    await waitFor(() => expect(degrees().disabled).toBe(false));

    // Enter presentation mode from the toolbar: edit controls hide, runtime enters presentation mode, and exit restores them.
    const snapshotBeforePresentation = editor.getSnapshot();
    const enterButton = ui.getByRole("button", { name: labels.enterPresentation, exact: true });
    fireEvent.click(enterButton);
    await waitFor(() => expect(editor.getRuntime()?.isPresentationMode?.()).toBe(true));
    expect(ui.queryByRole("complementary", { name: labels.inspector, exact: true })).toBeNull();
    expect(ui.queryByRole("tree")).toBeNull();
    // Dragging the viewport in presentation mode does not trigger or mutate selection.
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 2 });
    fireEvent.pointerMove(canvas, { clientX: 160, clientY: 120, button: 0, buttons: 1, pointerId: 2 });
    fireEvent.pointerUp(canvas, { clientX: 160, clientY: 120, button: 0, pointerId: 2 });
    // Clicking the door in presentation mode leaves durable snapshot untouched.
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 3 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 3 });
    expect(editor.getSnapshot()).toBe(snapshotBeforePresentation);
    const exitButton = ui.getByRole("button", { name: labels.exitPresentation, exact: true });
    fireEvent.click(exitButton);
    await waitFor(() => expect(editor.getRuntime()?.isPresentationMode?.()).toBe(false));
    expect(ui.getByRole("complementary", { name: labels.inspector, exact: true })).toBeTruthy();
    expect(ui.getByRole("tree")).toBeTruthy();
    expect(editor.getSnapshot()).toBe(snapshotBeforePresentation);

    // Unresolved GLB target retains its saved motion and can be removed; fixed-rotation and ping-pong can be added directly.
    const treeAfterExit = within(ui.getByRole("tree"));
    await expandTreeRow(treeAfterExit, "Incomplete model");
    fireEvent.click(await treeAfterExit.findByRole("treeitem", { name: "Missing blade" }));
    const inspectorAfterExit = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    fireEvent.click(await inspectorAfterExit.findByRole("tab", { name: labels.tab, exact: true }));
    const motionAfterExit = within(await inspectorAfterExit.findByRole("tabpanel", { name: labels.tab, exact: true }));
    await waitFor(() => expect(motionAfterExit.getByRole<HTMLInputElement>("spinbutton", { name: labels.speed, exact: true }).value).toBe("30"));
    await motionAfterExit.findByText(labels.missing);
    expect(motionAfterExit.getByRole<HTMLButtonElement>("button", { name: labels.preview, exact: true }).disabled).toBe(true);
    fireEvent.click(motionAfterExit.getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(editor.getSnapshot().nodes[missingId]).not.toHaveProperty("motion"));
    fireEvent.click(motionAfterExit.getByRole("button", { name: labels.addFixedRotation, exact: true }));
    await waitFor(() => expect(editor.getSnapshot().nodes[missingId]).toHaveProperty("motion", {
      kind: "fixed-rotation",
      axis: "y",
      degrees: 90,
      durationSeconds: 1,
      easing: "ease-in-out"
    }));
    fireEvent.click(motionAfterExit.getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(editor.getSnapshot().nodes[missingId]).not.toHaveProperty("motion"));
    fireEvent.click(motionAfterExit.getByRole("button", { name: labels.addOneWayTranslation, exact: true }));
    await waitFor(() => expect(editor.getSnapshot().nodes[missingId]).toHaveProperty("motion", {
      kind: "one-way-translation",
      axis: "x",
      distance: 1,
      durationSeconds: 1,
      easing: "ease-in-out"
    }));
    fireEvent.click(motionAfterExit.getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(editor.getSnapshot().nodes[missingId]).not.toHaveProperty("motion"));
    fireEvent.click(motionAfterExit.getByRole("button", { name: labels.addPingPong, exact: true }));
    await waitFor(() => expect(motionAfterExit.getByRole<HTMLInputElement>("spinbutton", { name: labels.distance, exact: true }).value).toBe("1"));
    expect(motionAfterExit.getByRole<HTMLInputElement>("spinbutton", { name: labels.duration, exact: true }).value).toBe("2");
    expect(editor.getSnapshot().nodes[missingId]).toHaveProperty("motion", {
      kind: "ping-pong-translation",
      axis: "x",
      distance: 1,
      durationSeconds: 2
    });
    expect(editor.getSnapshot().nodes[bladeId]).toHaveProperty("motion", {
      kind: "fixed-rotation",
      axis: "z",
      degrees: 90,
      durationSeconds: 1.5,
      easing: "ease-out"
    });
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

function glbMetadata(names: string[]) {
  return attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
    gltf: { parser: { json: { scenes: [{ nodes: names.map((_, index) => index) }], nodes: names.map((name) => ({ name })) } } }
  }));
}

export function createDoorProjectPackage(): {
  packageBytes: Uint8Array;
  doorLeafId: string;
  spinNodeId: string;
  pingPongNodeId: string;
  legacyPackageBytes: Uint8Array;
} {
  const doorAuthor = createEditor();
  const doorPayload = new Uint8Array([103, 108, 84, 70]);
  doorAuthor.dispatch({
    type: "import-glb",
    objectId: "door",
    name: "Door",
    expandImportedTargets: true,
    asset: { id: "door-asset", source: doorPayload, metadata: glbMetadata(["DoorLeaf", "DoorFrame"]) }
  });
  const doorLeafId = Object.values(doorAuthor.getSnapshot().nodes).find((node) => node.name === "DoorLeaf")!.id;
  const doorMotion: NodeMotion = {
    kind: "fixed-rotation",
    axis: "y",
    degrees: 90,
    durationSeconds: 0.2,
    easing: "ease-in-out"
  };
  expect(doorAuthor.dispatch({ type: "set-node-motion", nodeId: doorLeafId, motion: doorMotion }).ok).toBe(true);
  const doorExport = doorAuthor.exportProject();
  expect(doorExport.ok).toBe(true);
  const packageBytes = new Uint8Array(doorExport.packageBytes!);
  doorAuthor.dispose();

  const legacyAuthor = createEditor();
  legacyAuthor.dispatch({
    type: "import-glb",
    objectId: "machine",
    name: "Machine",
    expandImportedTargets: true,
    asset: { id: "machine-asset", source: doorPayload, metadata: glbMetadata(["Blade", "Carriage"]) }
  });
  const spinNodeId = Object.values(legacyAuthor.getSnapshot().nodes).find((node) => node.name === "Blade")!.id;
  const pingPongNodeId = Object.values(legacyAuthor.getSnapshot().nodes).find((node) => node.name === "Carriage")!.id;
  expect(legacyAuthor.dispatch({
    type: "set-node-motion",
    nodeId: spinNodeId,
    motion: { kind: "continuous-spin", axis: "y", degreesPerSecond: 90 }
  }).ok).toBe(true);
  expect(legacyAuthor.dispatch({
    type: "set-node-motion",
    nodeId: pingPongNodeId,
    motion: { kind: "ping-pong-translation", axis: "x", distance: 1, durationSeconds: 1 }
  }).ok).toBe(true);
  const legacyExport = legacyAuthor.exportProject();
  expect(legacyExport.ok).toBe(true);
  const legacyPackageBytes = new Uint8Array(legacyExport.packageBytes!);
  legacyAuthor.dispose();

  return { packageBytes, doorLeafId, spinNodeId, pingPongNodeId, legacyPackageBytes };
}

export async function verifyWorkbenchPresentationRoundtrip(
  locale: SupportedLocale,
  mountWorkbench: (props: {
    editor: Editor;
    resolver: AssetResolverBridge;
    loader: GltfLoaderAdapter;
    rendererFactory(container: HTMLElement): RendererLike;
    defaultLocale: SupportedLocale;
  }, host: HTMLElement) => { unmount(): void }
) {
  window.localStorage?.removeItem?.("ek-aiot.workbench.locale");
  const { packageBytes, doorLeafId, spinNodeId, pingPongNodeId, legacyPackageBytes } = createDoorProjectPackage();
  const editor = createEditor();
  expect(editor.importProject(packageBytes).ok).toBe(true);
  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const leaf = new Mesh(new BoxGeometry(1.5, 2, 0.2), new MeshBasicMaterial());
        leaf.name = "DoorLeaf";
        const frame = new Mesh(new BoxGeometry(0.2, 2, 0.2), new MeshBasicMaterial());
        frame.name = "DoorFrame";
        frame.position.set(3, 0, 0);
        model.add(leaf, frame);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      Object.defineProperty(container, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(container, "clientHeight", { configurable: true, value: 240 });
      const canvas = container.ownerDocument.createElement("canvas");
      Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 240 });
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);
  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(doorLeafId)).toBe("ready"));
    const runtime = editor.getRuntime()!;
    const leaf = runtime.getNodeTarget(doorLeafId)!;
    const baseQuat = leaf.quaternion.clone();
    const snapshotBefore = editor.getSnapshot();
    const canvas = host.querySelector("canvas")!;

    // Edit controls are available in edit mode.
    expect(ui.getByRole("complementary", { name: labels.inspector, exact: true })).toBeTruthy();

    // Enter presentation mode, verify edit controls hide, drag does not trigger, click opens door to 90° and holds.
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    expect(ui.queryByRole("complementary", { name: labels.inspector, exact: true })).toBeNull();

    // Camera drag must not open the door.
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 165, clientY: 120, button: 0, buttons: 1, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 165, clientY: 120, button: 0, pointerId: 1 });
    expect(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI)).toBeLessThan(0.5);

    // Click the door to play 90° rotation and hold open.
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 2 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 2 });
    await waitFor(() => {
      expect(new Vector3(1, 0, 0).applyQuaternion(leaf.quaternion).z).toBeCloseTo(-1, 1);
    }, { timeout: 3000 });
    expect(editor.getSnapshot()).toBe(snapshotBefore);

    // Exit presentation mode restores base pose and edit controls.
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(leaf.quaternion.equals(baseQuat)).toBe(true);
    expect(ui.getByRole("complementary", { name: labels.inspector, exact: true })).toBeTruthy();

    // Legacy continuous-spin and ping-pong-translation projects still import and remain previewable.
    act(() => {
      expect(editor.importProject(legacyPackageBytes).ok).toBe(true);
    });
    expect(editor.getSnapshot().nodes[spinNodeId]).toHaveProperty("motion.kind", "continuous-spin");
    expect(editor.getSnapshot().nodes[pingPongNodeId]).toHaveProperty("motion.kind", "ping-pong-translation");
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }

  // Verify scene-load auto-start + separate click trigger target (StartButton -> Cylinder) roundtrip.
  const stationAuthor = createEditor();
  const payload = new Uint8Array([103, 108, 84, 70]);
  stationAuthor.dispatch({
    type: "import-glb",
    objectId: "station",
    name: "Station",
    expandImportedTargets: true,
    asset: { id: "station-asset", source: payload, metadata: glbMetadata(["StartButton", "Cylinder", "AutoSlider"]) }
  });
  const stationNodes = Object.values(stationAuthor.getSnapshot().nodes);
  const buttonId = stationNodes.find((node) => node.name === "StartButton")!.id;
  const cylinderId = stationNodes.find((node) => node.name === "Cylinder")!.id;
  const sliderId = stationNodes.find((node) => node.name === "AutoSlider")!.id;
  expect(stationAuthor.dispatch({
    type: "set-node-motion",
    nodeId: cylinderId,
    motion: {
      kind: "one-way-translation",
      axis: "y",
      distance: 1.5,
      durationSeconds: 0.15,
      easing: "linear",
      playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
      trigger: { kind: "click", targetNodeId: buttonId }
    }
  }).ok).toBe(true);
  expect(stationAuthor.dispatch({
    type: "set-node-motion",
    nodeId: sliderId,
    motion: {
      kind: "one-way-translation",
      axis: "x",
      distance: 1,
      durationSeconds: 0.15,
      easing: "linear",
      playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" },
      trigger: { kind: "scene-load" }
    }
  }).ok).toBe(true);
  const stationBytes = new Uint8Array(stationAuthor.exportProject().packageBytes!);
  stationAuthor.dispose();

  const stationEditor = createEditor();
  expect(stationEditor.importProject(stationBytes).ok).toBe(true);
  const stationHost = document.createElement("div");
  document.body.append(stationHost);
  const stationView = mountWorkbench({
    editor: stationEditor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const button = new Mesh(new BoxGeometry(1.5, 1.5, 0.2), new MeshBasicMaterial());
        button.name = "StartButton";
        const cylinder = new Mesh(new BoxGeometry(1, 1, 0.2), new MeshBasicMaterial());
        cylinder.name = "Cylinder";
        cylinder.position.set(2.5, 0, 0);
        const slider = new Mesh(new BoxGeometry(1, 1, 0.2), new MeshBasicMaterial());
        slider.name = "AutoSlider";
        slider.position.set(-2.5, 0, 0);
        model.add(button, cylinder, slider);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      Object.defineProperty(container, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(container, "clientHeight", { configurable: true, value: 240 });
      const canvas = container.ownerDocument.createElement("canvas");
      Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 240 });
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, stationHost);

  try {
    const ui = within(stationHost);
    await waitFor(() => expect(stationEditor.getRuntime()?.getNodeMotionPreviewState?.(cylinderId)).toBe("ready"));
    const runtime = stationEditor.getRuntime()!;
    const cylinder = runtime.getNodeTarget(cylinderId)!;
    const slider = runtime.getNodeTarget(sliderId)!;
    const cylinderBase = cylinder.position.clone();
    const sliderBase = slider.position.clone();
    const canvas = stationHost.querySelector("canvas")!;

    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));

    // AutoSlider starts automatically on entering presentation mode.
    await waitFor(() => expect(Math.abs(slider.position.x - sliderBase.x)).toBeGreaterThan(0.05), { timeout: 3000 });
    expect(cylinder.position.equals(cylinderBase)).toBe(true);

    // Clicking StartButton (at origin/center of canvas) triggers Cylinder to move +1.5 along Y and hold.
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 10 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 10 });
    await waitFor(() => expect(cylinder.position.y).toBeCloseTo(cylinderBase.y + 1.5, 1), { timeout: 3000 });

    // Exit restores both nodes cleanly.
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(cylinder.position.equals(cylinderBase)).toBe(true);
    expect(slider.position.equals(sliderBase)).toBe(true);
  } finally {
    stationView.unmount();
    stationEditor.dispose();
    stationHost.remove();
  }
}

export async function verifyWorkbenchOneWayMotionAndTriggers(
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
    type: "import-glb", objectId: "station", name: "Station", expandImportedTargets: true,
    asset: { id: "station-asset", metadata: glbMetadata(["StartButton", "Cylinder"]) }
  });
  const buttonId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "StartButton")!.id;
  const cylinderId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Cylinder")!.id;
  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const button = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
        button.name = "StartButton";
        button.position.set(-2, 0, 0);
        const cylinder = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
        cylinder.name = "Cylinder";
        model.add(button, cylinder);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);
  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addOneWay: "Add one-way translation",
      parentAxis: "Parent axis",
      distance: "Distance (units)",
      duration: "Duration (s)",
      easing: "Easing",
      playbackMode: "Playback",
      delay: "Start delay (s)",
      endBehavior: "End behavior",
      trigger: "Trigger",
      triggerTarget: "Trigger object",
      invalidDelay: "Enter a finite delay of zero or greater.",
      preview: "Preview",
      stop: "Stop"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addOneWay: "添加单程移动",
      parentAxis: "父级轴",
      distance: "位移 (场景单位)",
      duration: "时长 (秒)",
      easing: "缓动",
      playbackMode: "播放方式",
      delay: "启动延迟 (秒)",
      endBehavior: "末帧行为",
      trigger: "触发方式",
      triggerTarget: "触发对象",
      invalidDelay: "请输入有限且大于等于零的延迟时间。",
      preview: "预览",
      stop: "停止"
    };
  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(cylinderId)).toBe("ready"));
    await expandTreeRow(tree, "Station");
    fireEvent.click(await tree.findByRole("treeitem", { name: "Cylinder" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motion = within(await inspector.findByRole("tabpanel", { name: labels.tab, exact: true }));
    const button = (name: string) => motion.getByRole<HTMLButtonElement>("button", { name, exact: true });
    const combobox = (name: string) => motion.getByRole<HTMLElement>("combobox", { name, exact: true });
    const numberInput = (name: string) => motion.getByRole<HTMLInputElement>("spinbutton", { name, exact: true });

    fireEvent.click(button(labels.addOneWay));
    await waitFor(() => expect(numberInput(labels.distance).value).toBe("1"));
    expect(numberInput(labels.duration).value).toBe("1");
    expect(numberInput(labels.delay).value).toBe("0");
    expect(combobox(labels.endBehavior)).toBeTruthy();
    expect(combobox(labels.triggerTarget)).toBeTruthy();

    await selectOption(combobox(labels.parentAxis), "y");
    fireEvent.input(numberInput(labels.distance), { target: { value: "-2" } });
    fireEvent.keyDown(numberInput(labels.distance), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.distance", -2));
    await selectOption(combobox(labels.easing), "ease-out");

    // Validate delay >= 0.
    fireEvent.input(numberInput(labels.delay), { target: { value: "-0.5" } });
    fireEvent.keyDown(numberInput(labels.delay), { key: "Enter" });
    expect((await motion.findByRole("alert")).textContent).toBe(labels.invalidDelay);
    fireEvent.input(numberInput(labels.delay), { target: { value: "0.25" } });
    fireEvent.keyDown(numberInput(labels.delay), { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.playback.delaySeconds", 0.25));

    // Switch playback modes: loop and ping-pong hide endBehavior; once restores it.
    await selectOption(combobox(labels.playbackMode), "loop");
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.playback.mode", "loop"));
    expect(motion.queryByRole("combobox", { name: labels.endBehavior, exact: true })).toBeNull();
    await selectOption(combobox(labels.playbackMode), "ping-pong");
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.playback.mode", "ping-pong"));
    expect(motion.queryByRole("combobox", { name: labels.endBehavior, exact: true })).toBeNull();
    await selectOption(combobox(labels.playbackMode), "once");
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.playback.mode", "once"));
    await selectOption(combobox(labels.endBehavior), "reset");
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.playback.endBehavior", "reset"));

    // Configure scene-load trigger and separate click target (StartButton -> Cylinder).
    await selectOption(combobox(labels.trigger), "scene-load");
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.trigger", { kind: "scene-load" }));
    expect(motion.queryByRole("combobox", { name: labels.triggerTarget, exact: true })).toBeNull();
    await selectOption(combobox(labels.trigger), "click");
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.trigger", { kind: "click" }));
    await selectOption(combobox(labels.triggerTarget), buttonId);
    await waitFor(() => expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion.trigger", { kind: "click", targetNodeId: buttonId }));

    // Edit preview locks playback controls and Stop restores them.
    fireEvent.click(button(labels.preview));
    await waitFor(() => expect(button(labels.stop).disabled).toBe(false));
    expect(numberInput(labels.delay).disabled).toBe(true);
    fireEvent.click(button(labels.stop));
    await waitFor(() => expect(numberInput(labels.delay).disabled).toBe(false));

    expect(editor.getSnapshot().nodes[cylinderId]).toHaveProperty("motion", {
      kind: "one-way-translation",
      axis: "y",
      distance: -2,
      durationSeconds: 1,
      easing: "ease-out",
      playback: { mode: "once", delaySeconds: 0.25, endBehavior: "reset" },
      trigger: { kind: "click", targetNodeId: buttonId }
    });
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchMultiMotionAndMaterial(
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
  const glbBytes = new Uint8Array([103, 108, 84, 70]);
  editor.dispatch({
    type: "import-glb", objectId: "unit", name: "Unit", expandImportedTargets: true,
    asset: { id: "unit-asset", source: glbBytes, metadata: glbMetadata(["Blade", "AlarmButton", "Indicator"]) }
  });
  const nodes = Object.values(editor.getSnapshot().nodes);
  const bladeId = nodes.find((node) => node.name === "Blade")!.id;
  const alarmBtnId = nodes.find((node) => node.name === "AlarmButton")!.id;
  const indicatorId = nodes.find((node) => node.name === "Indicator")!.id;
  const host = document.createElement("div");
  document.body.append(host);
  const bladeMat = new MeshStandardMaterial({ color: "#ffffff", emissive: "#000000", emissiveIntensity: 1, opacity: 1, transparent: false });
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const blade = new Mesh(new BoxGeometry(1, 1, 1), bladeMat);
        blade.name = "Blade";
        blade.position.set(-2, 0, 0);
        const alarmBtn = new Mesh(new BoxGeometry(1.5, 1.5, 0.2), new MeshStandardMaterial());
        alarmBtn.name = "AlarmButton";
        const indicator = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
        indicator.name = "Indicator";
        indicator.position.set(2, 0, 0);
        model.add(blade, alarmBtn, indicator);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      Object.defineProperty(container, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(container, "clientHeight", { configurable: true, value: 240 });
      const canvas = container.ownerDocument.createElement("canvas");
      Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 240 });
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);
  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addSpin: "Add continuous spin",
      addMaterial: "Add material transition",
      speed: "Speed (°/s)",
      materialProperty: "Material property",
      emissiveIntensity: "Highlight intensity",
      opacity: "Target opacity",
      duration: "Duration (s)",
      easing: "Easing",
      trigger: "Trigger",
      triggerTarget: "Trigger object",
      preview: "Preview",
      previewAll: "Preview all",
      stop: "Stop",
      remove: "Remove",
      invalidOpacity: "Enter a finite opacity between 0 and 1.",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addSpin: "添加持续自转",
      addMaterial: "添加材质过渡",
      speed: "转速 (°/秒)",
      materialProperty: "材质属性",
      emissiveIntensity: "高亮强度",
      opacity: "目标不透明度",
      duration: "时长 (秒)",
      easing: "缓动",
      trigger: "触发方式",
      triggerTarget: "触发对象",
      preview: "预览",
      previewAll: "预览全部",
      stop: "停止",
      remove: "移除",
      invalidOpacity: "请输入 0 到 1 之间的有限不透明度。",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(bladeId)).toBe("ready"));
    await expandTreeRow(tree, "Unit");
    fireEvent.click(await tree.findByRole("treeitem", { name: "Blade" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // Add continuous spin + material transition to the same Blade node.
    await addMotionFromPicker(motion, labels.addSpin, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])).toHaveLength(1));
    await addMotionFromPicker(motion, labels.addMaterial, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])).toHaveLength(2));

    const cards = () => [...motionPanel.querySelectorAll<HTMLElement>("[data-motion-index]")];
    expect(cards()).toHaveLength(2);

    // Edit motion 0 (spin) independently: speed 180, scene-load trigger.
    const card0 = within(cards()[0]!);
    fireEvent.input(card0.getByRole("spinbutton", { name: labels.speed, exact: true }), { target: { value: "180" } });
    fireEvent.keyDown(card0.getByRole("spinbutton", { name: labels.speed, exact: true }), { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])[0]).toMatchObject({ degreesPerSecond: 180 }));
    await selectOption(card0.getByRole("combobox", { name: labels.trigger, exact: true }), "scene-load");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])[0]).toMatchObject({ trigger: { kind: "scene-load" } }));

    // Edit motion 1 (material transition) independently: test highlight & opacity validation, then set color + trigger target.
    const card1 = () => within(cards()[1]!);
    await selectOption(card1().getByRole("combobox", { name: labels.materialProperty, exact: true }), "highlight");
    await waitFor(() => expect(card1().getByRole<HTMLInputElement>("spinbutton", { name: labels.emissiveIntensity, exact: true }).value).toBe("1"));
    await selectOption(card1().getByRole("combobox", { name: labels.materialProperty, exact: true }), "opacity");
    const opacityInput = card1().getByRole<HTMLInputElement>("spinbutton", { name: labels.opacity, exact: true });
    expect(opacityInput.value).toBe("0.35");
    fireEvent.input(opacityInput, { target: { value: "1.5" } });
    fireEvent.keyDown(opacityInput, { key: "Enter" });
    expect((await card1().findByRole("alert")).textContent).toBe(labels.invalidOpacity);
    await selectOption(card1().getByRole("combobox", { name: labels.materialProperty, exact: true }), "color");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])[1]).toMatchObject({
      kind: "material-transition",
      property: "color",
      color: "#ef4444"
    }));
    const durInput = card1().getByRole<HTMLInputElement>("spinbutton", { name: labels.duration, exact: true });
    fireEvent.input(durInput, { target: { value: "0.15" } });
    fireEvent.keyDown(durInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])[1]).toMatchObject({ durationSeconds: 0.15 }));
    await selectOption(card1().getByRole("combobox", { name: labels.easing, exact: true }), "linear");
    await selectOption(card1().getByRole("combobox", { name: labels.triggerTarget, exact: true }), alarmBtnId);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])[1]).toMatchObject({
      trigger: { kind: "click", targetNodeId: alarmBtnId }
    }));

    // Preview motion 1 (material color) independently, verify Stop restores edit material.
    await waitFor(() => expect(card1().getByRole<HTMLButtonElement>("button", { name: labels.preview, exact: true }).disabled).toBe(false));
    fireEvent.click(card1().getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(card1().getByRole<HTMLButtonElement>("button", { name: labels.stop, exact: true }).disabled).toBe(false));
    expect(card0.getByRole<HTMLButtonElement>("button", { name: labels.preview, exact: true }).disabled).toBe(true);
    const bladeMesh = editor.getRuntime()!.getNodeTarget(bladeId) as Mesh;
    await waitFor(() => expect((bladeMesh.material as MeshStandardMaterial).color.getHex()).toBe(0xef4444), { timeout: 3000 });
    fireEvent.click(card1().getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(bladeMesh.material).toBe(bladeMat));
    expect(bladeMat.color.getHex()).toBe(0xffffff);

    // Add a 3rd motion, remove it independently, and verify undo/redo.
    await addMotionFromPicker(motion, labels.addMaterial, locale);
    await waitFor(() => expect(cards()).toHaveLength(3));
    fireEvent.click(within(cards()[2]!).getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(cards()).toHaveLength(2));
    act(() => { editor.undo(); });
    await waitFor(() => expect(cards()).toHaveLength(3));
    act(() => { editor.redo(); });
    await waitFor(() => expect(cards()).toHaveLength(2));

    // Also add an independent motion on Indicator and export/reopen .ek3d.
    act(() => {
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: indicatorId,
        motion: { kind: "one-way-translation", axis: "y", distance: 1, durationSeconds: 0.15, easing: "linear", trigger: { kind: "scene-load" } }
      }).ok).toBe(true);
    });
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getNodeMotions(reopened.getSnapshot().nodes[bladeId])).toHaveLength(2);
    expect(getNodeMotions(reopened.getSnapshot().nodes[indicatorId])).toHaveLength(1);
    reopened.dispose();

    // Enter presentation mode: Blade spins & Indicator moves in parallel, AlarmButton click turns Blade red while spinning!
    const runtime = editor.getRuntime()!;
    const bladeObj = runtime.getNodeTarget(bladeId) as Mesh;
    const indicatorObj = runtime.getNodeTarget(indicatorId)!;
    const bladeBaseQuat = bladeObj.quaternion.clone();
    const indicatorBasePos = indicatorObj.position.clone();
    const canvas = host.querySelector("canvas")!;

    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(bladeObj.quaternion.angleTo(bladeBaseQuat)).toBeGreaterThan(0.05), { timeout: 3000 });
    await waitFor(() => expect(indicatorObj.position.y).toBeCloseTo(indicatorBasePos.y + 1, 1), { timeout: 3000 });

    // Click AlarmButton at canvas center -> Blade turns red while continuing to spin.
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 21 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 21 });
    await waitFor(() => expect((bladeObj.material as MeshStandardMaterial).color.getHex()).toBe(0xef4444), { timeout: 3000 });

    // Exit presentation mode restores transforms and edit material cleanly.
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(bladeObj.quaternion.equals(bladeBaseQuat)).toBe(true);
    expect(bladeObj.material).toBe(bladeMat);
    expect(indicatorObj.position.equals(indicatorBasePos)).toBe(true);
  } finally {
    view.unmount();
    editor.dispose();
    bladeMat.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchScaleMotion(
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
  const glbBytes = new Uint8Array([103, 108, 84, 70]);
  editor.dispatch({
    type: "import-glb", objectId: "markers", name: "Markers", expandImportedTargets: true,
    asset: { id: "markers-asset", source: glbBytes, metadata: glbMetadata(["Beacon", "TriggerButton"]) }
  });
  const nodes = Object.values(editor.getSnapshot().nodes);
  const beaconId = nodes.find((node) => node.name === "Beacon")!.id;
  const buttonId = nodes.find((node) => node.name === "TriggerButton")!.id;
  const host = document.createElement("div");
  document.body.append(host);
  const beaconMat = new MeshStandardMaterial({ color: "#ffffff" });
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const beacon = new Mesh(new BoxGeometry(1, 2, 1), beaconMat);
        beacon.name = "Beacon";
        beacon.position.set(-2, 1, 0);
        const button = new Mesh(new BoxGeometry(1.5, 1.5, 0.2), new MeshStandardMaterial());
        button.name = "TriggerButton";
        model.add(beacon, button);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      Object.defineProperty(container, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(container, "clientHeight", { configurable: true, value: 240 });
      const canvas = container.ownerDocument.createElement("canvas");
      Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 240 });
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);
  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addScale: "Add scale",
      addMaterial: "Add material transition",
      fromScale: "Start scale",
      toScale: "Target scale",
      scaleOrigin: "Scale origin",
      duration: "Duration (s)",
      easing: "Easing",
      playbackMode: "Playback",
      trigger: "Trigger",
      triggerTarget: "Trigger object",
      invalidScale: "Enter a finite scale factor of zero or greater.",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addScale: "添加缩放",
      addMaterial: "添加材质过渡",
      fromScale: "起始缩放",
      toScale: "目标缩放",
      scaleOrigin: "缩放原点",
      duration: "时长 (秒)",
      easing: "缓动",
      playbackMode: "播放方式",
      trigger: "触发方式",
      triggerTarget: "触发对象",
      invalidScale: "请输入有限且大于等于零的缩放倍率。",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(beaconId)).toBe("ready"));
    await expandTreeRow(tree, "Markers");
    fireEvent.click(await tree.findByRole("treeitem", { name: "Beacon" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // Add scale motion and verify elastic defaults.
    fireEvent.click(motion.getByRole("button", { name: labels.addScale, exact: true }));
    const fromInput = () => motion.getByRole<HTMLInputElement>("spinbutton", { name: labels.fromScale, exact: true });
    const toInput = () => motion.getByRole<HTMLInputElement>("spinbutton", { name: labels.toScale, exact: true });
    await waitFor(() => expect(fromInput().value).toBe("0"));
    expect(toInput().value).toBe("1");
    expect(editor.getSnapshot().nodes[beaconId]).toHaveProperty("motion", {
      kind: "scale",
      fromScale: 0,
      toScale: 1,
      origin: "center",
      durationSeconds: 1,
      easing: "ease-out-elastic"
    });

    // Reject negative scale factor.
    fireEvent.input(fromInput(), { target: { value: "-0.5" } });
    fireEvent.keyDown(fromInput(), { key: "Enter" });
    expect((await motion.findByRole("alert")).textContent).toBe(labels.invalidScale);
    expect(editor.getSnapshot().nodes[beaconId]).toHaveProperty("motion.fromScale", 0);

    // Configure bottom origin, 0.15s duration, and preview elastic scale + clean Stop reset.
    await selectOption(motion.getByRole("combobox", { name: labels.scaleOrigin, exact: true }), "bottom");
    const durationInput = motion.getByRole<HTMLInputElement>("spinbutton", { name: labels.duration, exact: true });
    fireEvent.input(durationInput, { target: { value: "0.15" } });
    fireEvent.keyDown(durationInput, { key: "Enter" });
    await waitFor(() => expect(editor.getSnapshot().nodes[beaconId]).toHaveProperty("motion", {
      kind: "scale",
      fromScale: 0,
      toScale: 1,
      origin: "bottom",
      durationSeconds: 0.15,
      easing: "ease-out-elastic"
    }));

    const beaconObj = editor.getRuntime()!.getNodeTarget(beaconId) as Mesh;
    const basePos = beaconObj.position.clone();
    const baseScale = beaconObj.scale.clone();
    fireEvent.click(motion.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(motion.getByRole<HTMLButtonElement>("button", { name: labels.stop, exact: true }).disabled).toBe(false));
    expect(fromInput().disabled).toBe(true);
    fireEvent.click(motion.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(fromInput().disabled).toBe(false));
    expect(beaconObj.scale.equals(baseScale)).toBe(true);
    expect(beaconObj.position.equals(basePos)).toBe(true);

    // Configure looping scale (1 -> 1.35, ping-pong, ease-out-back, scene-load) + parallel color transition on click.
    fireEvent.input(fromInput(), { target: { value: "1" } });
    fireEvent.keyDown(fromInput(), { key: "Enter" });
    fireEvent.input(toInput(), { target: { value: "1.35" } });
    fireEvent.keyDown(toInput(), { key: "Enter" });
    await selectOption(motion.getByRole("combobox", { name: labels.easing, exact: true }), "ease-out-back");
    await selectOption(motion.getByRole("combobox", { name: labels.playbackMode, exact: true }), "ping-pong");
    await selectOption(motion.getByRole("combobox", { name: labels.trigger, exact: true }), "scene-load");

    await addMotionFromPicker(motion, labels.addMaterial, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[beaconId])).toHaveLength(2));
    const cards = () => [...motionPanel.querySelectorAll<HTMLElement>("[data-motion-index]")];
    const matCard = within(cards()[1]!);
    const matDuration = matCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.duration, exact: true });
    fireEvent.input(matDuration, { target: { value: "0.15" } });
    fireEvent.keyDown(matDuration, { key: "Enter" });
    await selectOption(matCard.getByRole("combobox", { name: labels.triggerTarget, exact: true }), buttonId);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[beaconId])[1]).toMatchObject({
      kind: "material-transition",
      property: "color",
      durationSeconds: 0.15,
      trigger: { kind: "click", targetNodeId: buttonId }
    }));

    // Export & import .ek3d preserves both motions cleanly.
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getNodeMotions(reopened.getSnapshot().nodes[beaconId])).toHaveLength(2);
    expect(getNodeMotions(reopened.getSnapshot().nodes[beaconId])[0]).toMatchObject({
      kind: "scale",
      fromScale: 1,
      toScale: 1.35,
      origin: "bottom",
      easing: "ease-out-back",
      playback: { mode: "ping-pong" },
      trigger: { kind: "scene-load" }
    });
    reopened.dispose();

    // Presentation mode: Beacon loops scale on scene-load and turns red in parallel on TriggerButton click.
    const runtime = editor.getRuntime()!;
    const canvas = host.querySelector("canvas")!;
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(beaconObj.scale.y).toBeGreaterThan(1.05), { timeout: 3000 });
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 31 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 31 });
    await waitFor(() => expect((beaconObj.material as MeshStandardMaterial).color.getHex()).toBe(0xef4444), { timeout: 3000 });

    // Exit presentation mode restores scale, position, and original material cleanly.
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(beaconObj.scale.equals(baseScale)).toBe(true);
    expect(beaconObj.position.equals(basePos)).toBe(true);
    expect(beaconObj.material).toBe(beaconMat);
  } finally {
    view.unmount();
    editor.dispose();
    beaconMat.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchDeviceDataMotion(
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
  let reading = { temp: 45, opening: 42 };
  const executor: DataRequestExecutor = async (request): Promise<DataResponseDescriptor> => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(
      new URL(request.url).pathname === "/api/devices"
        ? [{ deviceId: "valve-01", deviceName: "Main Valve" }]
        : [{
          deviceId: "valve-01",
          runningStatus: 1,
          runningStatusEnum: [{ value: 0, desc: "Stopped" }, { value: 1, desc: "Running" }],
          data: [
            { key: "temperature", desc: "Temperature", valueType: "number", value: reading.temp, unit: "°C" },
            { key: "opening", desc: "Opening", valueType: "number", value: reading.opening, unit: "%" }
          ]
        }]
    )
  });

  const editor = createEditor({ executor });
  editor.dispatch({
    type: "import-glb",
    objectId: "valve",
    name: "Valve",
    expandImportedTargets: true,
    asset: { id: "valve-asset", metadata: glbMetadata(["ValveHandle"]) }
  });
  const handleId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "ValveHandle")!.id;

  const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
    id: "conn-plant",
    name: "Plant API",
    baseUrl: "https://plant.example.test",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5_000,
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/api/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/api/realtime", parameters: [] }
    }
  });
  expect(connCmd.ok).toBe(true);
  expect(editor.dispatch(connCmd.ok ? connCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

  const bindingCmd = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "valve",
    connectionId: "conn-plant",
    deviceId: "valve-01"
  });
  expect(bindingCmd.ok).toBe(true);
  expect(editor.dispatch(bindingCmd.ok ? bindingCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

  const valveMat = new MeshStandardMaterial({ color: "#cbd5e1" });
  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const handle = new Mesh(new BoxGeometry(1.5, 1.5, 1.5), valveMat);
        handle.name = "ValveHandle";
        model.add(handle);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      Object.defineProperty(container, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(container, "clientHeight", { configurable: true, value: 240 });
      const canvas = container.ownerDocument.createElement("canvas");
      Object.defineProperty(canvas, "clientWidth", { configurable: true, value: 240 });
      Object.defineProperty(canvas, "clientHeight", { configurable: true, value: 240 });
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addDataMapping: "Add real-time mapping",
      addMaterial: "Add material transition",
      addFixedRotation: "Add fixed-angle rotation",
      dataProperty: "Device field",
      dataOperator: "Condition",
      dataValue: "Threshold",
      inputMin: "Input min",
      inputMax: "Input max",
      outputMin: "Output min",
      outputMax: "Output max",
      materialProperty: "Material property",
      duration: "Duration (s)",
      trigger: "Trigger",
      invalidDataRange: "Enter a finite input range where min and max differ.",
      missingBinding: "The referenced device binding is missing. Bind the model node or choose another data source.",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addDataMapping: "添加实时映射",
      addMaterial: "添加材质过渡",
      addFixedRotation: "添加定角旋转",
      dataProperty: "设备字段",
      dataOperator: "比较条件",
      dataValue: "阈值",
      inputMin: "输入最小值",
      inputMax: "输入最大值",
      outputMin: "输出最小值",
      outputMax: "输出最大值",
      materialProperty: "材质属性",
      duration: "时长 (秒)",
      trigger: "触发方式",
      invalidDataRange: "请输入有限的输入范围，且最小值与最大值不能相等。",
      missingBinding: "引用的设备绑定缺失，请先为模型节点绑定设备或选择其他数据来源。",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(handleId)).toBe("ready"));
    await expandTreeRow(tree, "Valve");
    fireEvent.click(await tree.findByRole("treeitem", { name: "ValveHandle" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // 1. Add real-time mapping and configure opening 0-100 -> 0-90°
    fireEvent.click(motion.getByRole("button", { name: labels.addDataMapping, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[handleId])).toHaveLength(1));
    const cards = () => [...motionPanel.querySelectorAll<HTMLElement>("[data-motion-index]")];
    const mapCard = within(cards()[0]!);
    await selectOption(await mapCard.findByRole("combobox", { name: labels.dataProperty, exact: true }), "opening");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[handleId])[0]).toMatchObject({
      kind: "data-mapping",
      propertyKey: "opening",
      property: "rotation",
      axis: "y",
      inputMin: 0,
      inputMax: 100,
      outputMin: 0,
      outputMax: 90
    }));

    // Reject degenerate input range (inputMax === inputMin)
    const inputMax = mapCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.inputMax, exact: true });
    fireEvent.input(inputMax, { target: { value: "0" } });
    fireEvent.keyDown(inputMax, { key: "Enter" });
    expect((await mapCard.findByRole("alert")).textContent).toBe(labels.invalidDataRange);
    expect(getNodeMotions(editor.getSnapshot().nodes[handleId])[0]).toMatchObject({ inputMax: 100 });

    // 2. Add temperature > 80 alarm highlight transition
    await addMotionFromPicker(motion, labels.addMaterial, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[handleId])).toHaveLength(2));
    const alarmCard = within(cards()[1]!);
    await selectOption(alarmCard.getByRole("combobox", { name: labels.materialProperty, exact: true }), "highlight");
    const durationInput = alarmCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.duration, exact: true });
    fireEvent.input(durationInput, { target: { value: "0.1" } });
    fireEvent.keyDown(durationInput, { key: "Enter" });
    await selectOption(alarmCard.getByRole("combobox", { name: labels.trigger, exact: true }), "data-condition");
    await selectOption(await alarmCard.findByRole("combobox", { name: labels.dataProperty, exact: true }), "temperature");
    await selectOption(alarmCard.getByRole("combobox", { name: labels.dataOperator, exact: true }), "gt");
    const threshold = alarmCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.dataValue, exact: true });
    fireEvent.input(threshold, { target: { value: "80" } });
    fireEvent.keyDown(threshold, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[handleId])[1]).toMatchObject({
      kind: "material-transition",
      property: "highlight",
      trigger: { kind: "data-condition", propertyKey: "temperature", operator: "gt", value: 80 }
    }));

    // 3. Add competing click fixed-rotation on rotation
    await addMotionFromPicker(motion, labels.addFixedRotation, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[handleId])).toHaveLength(3));

    // 4. Deleting binding surfaces missing-binding inline warning; undo restores it cleanly
    act(() => {
      const delCmd = buildDeleteNodeDeviceBindingCommand(editor.getSnapshot(), "valve");
      expect(delCmd.ok && editor.dispatch(delCmd.command).ok).toBe(true);
    });
    await waitFor(() => expect(motionPanel.textContent).toContain(labels.missingBinding));
    act(() => {
      editor.undo();
    });
    await waitFor(() => expect(motionPanel.textContent).not.toContain(labels.missingBinding));

    // 5. Enter presentation mode -> observe live reading 42% -> 37.8°, click blocked on rotation, then temp=85 triggers alarm
    const runtime = editor.getRuntime()!;
    const handleObj = runtime.getNodeTarget(handleId) as Mesh;
    const baseQuat = handleObj.quaternion.clone();
    const angleDeg = () => handleObj.quaternion.angleTo(baseQuat) * (180 / Math.PI);

    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(angleDeg()).toBeCloseTo(37.8, 1), { timeout: 3000 });
    expect(handleObj.material).toBe(valveMat);

    // Clicking the valve handle does not override mapped rotation
    const canvas = host.querySelector("canvas")!;
    fireEvent.pointerDown(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 41 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 120, button: 0, pointerId: 41 });
    expect(angleDeg()).toBeCloseTo(37.8, 1);

    // New reading arrives: temp crosses > 80 and opening moves to 80% (72°)
    reading = { temp: 85, opening: 80 };
    await act(async () => {
      await editor.getDataService!().refreshDeviceRealtime("conn-plant");
    });
    await waitFor(() => expect(angleDeg()).toBeCloseTo(72, 1), { timeout: 3000 });
    await waitFor(() => expect((handleObj.material as MeshStandardMaterial).emissive.getHex()).toBe(0xf59e0b), { timeout: 3000 });

    // Exit presentation mode restores pose and material
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(angleDeg()).toBeCloseTo(0, 2);
    expect(handleObj.material).toBe(valveMat);
  } finally {
    view.unmount();
    editor.dispose();
    valveMat.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchPathMotion(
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
  let progressValue = 42;
  const executor: DataRequestExecutor = async (request): Promise<DataResponseDescriptor> => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(
      new URL(request.url).pathname === "/api/devices"
        ? [{ deviceId: "agv-01", deviceName: "AGV 01" }]
        : [{
          deviceId: "agv-01",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [
            { key: "progress", desc: "Progress", valueType: "number", value: progressValue, unit: "%" }
          ]
        }]
    )
  });

  const editor = createEditor({ executor });
  editor.dispatch({
    type: "import-glb",
    objectId: "agv",
    name: "AGV",
    asset: { id: "agv-asset" }
  });
  editor.dispatch({
    type: "set-node-transform",
    nodeId: "agv",
    transform: { position: [0, 0, -2], rotation: [0, 0, 0], scale: [1, 1, 1] }
  });

  const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
    id: "conn-agv",
    name: "Fleet API",
    baseUrl: "https://fleet.example.test",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5_000,
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/api/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/api/agv", parameters: [] }
    }
  });
  expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
  const bindingCmd = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "agv",
    connectionId: "conn-agv",
    deviceId: "agv-01"
  });
  expect(bindingCmd.ok && editor.dispatch(bindingCmd.command).ok).toBe(true);

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
        body.name = "AgvBody";
        model.add(body);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addPath: "Add path motion",
      addDataMapping: "Add real-time mapping",
      addWaypoint: "Add waypoint",
      waypointLabel: (index: number, axis: "X" | "Y" | "Z") => `Waypoint ${index} ${axis}`,
      removeWaypoint: (index: number) => `Remove waypoint ${index}`,
      timingMode: "Timing mode",
      pathSpeed: "Speed (units/s)",
      startProgress: "Start progress (%)",
      endProgress: "End progress (%)",
      orientToPath: "Orient along path",
      forwardAxis: "Forward axis",
      dataMappingProperty: "Target property",
      dataProperty: "Device field",
      preview: "Preview",
      stop: "Stop",
      remove: "Remove",
      pathMissing: "The referenced path motion is missing. Add a path motion on this object or choose another path.",
      invalidWaypoint: "Enter finite X, Y, Z coordinates for the waypoint.",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addPath: "添加沿路径移动",
      addDataMapping: "添加实时映射",
      addWaypoint: "添加路径点",
      waypointLabel: (index: number, axis: "X" | "Y" | "Z") => `路径点 ${index} ${axis}`,
      removeWaypoint: (index: number) => `移除路径点 ${index}`,
      timingMode: "计时方式",
      pathSpeed: "速度 (单位/秒)",
      startProgress: "起始进度 (%)",
      endProgress: "结束进度 (%)",
      orientToPath: "随路线转向",
      forwardAxis: "车头朝向轴",
      dataMappingProperty: "目标属性",
      dataProperty: "设备字段",
      preview: "预览",
      stop: "停止",
      remove: "移除",
      pathMissing: "引用的路径动效缺失，请先为该对象添加沿路径移动或重新选择路径。",
      invalidWaypoint: "请输入有限的路径点 X、Y、Z 坐标。",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("agv")).toBe("ready"));
    fireEvent.click(tree.getByRole("treeitem", { name: "AGV" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // 1. Add path motion and configure turning waypoints (0,0,0) -> (6,0,0) -> (6,0,6)
    fireEvent.click(motion.getByRole("button", { name: labels.addPath, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.agv)).toHaveLength(1));
    const cards = () => [...motionPanel.querySelectorAll<HTMLElement>("[data-motion-index]")];
    const pathCard = within(cards()[0]!);

    const setWaypoint = (index: number, axis: "X" | "Y" | "Z", value: string) => {
      const input = pathCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.waypointLabel(index, axis), exact: true });
      fireEvent.input(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter" });
    };
    setWaypoint(1, "Z", "0");
    setWaypoint(2, "X", "6");
    setWaypoint(2, "Z", "0");
    setWaypoint(3, "X", "6");
    setWaypoint(3, "Z", "6");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.agv)[0]).toMatchObject({
      kind: "path",
      waypoints: [[0, 0, 0], [6, 0, 0], [6, 0, 6]]
    }));

    // Add a 4th waypoint and remove it cleanly
    fireEvent.click(pathCard.getByRole("button", { name: labels.addWaypoint, exact: true }));
    await waitFor(() => expect((getNodeMotions(editor.getSnapshot().nodes.agv)[0] as Extract<NodeMotion, { kind: "path" }>).waypoints).toHaveLength(4));
    fireEvent.click(pathCard.getByRole("button", { name: labels.removeWaypoint(4), exact: true }));
    await waitFor(() => expect((getNodeMotions(editor.getSnapshot().nodes.agv)[0] as Extract<NodeMotion, { kind: "path" }>).waypoints).toHaveLength(3));

    // Reject invalid waypoint input
    setWaypoint(1, "X", "");
    expect((await pathCard.findByRole("alert")).textContent).toBe(labels.invalidWaypoint);

    // Configure speed mode, start/end progress, and orientToPath
    await selectOption(pathCard.getByRole("combobox", { name: labels.timingMode, exact: true }), "speed");
    const speedInput = pathCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.pathSpeed, exact: true });
    fireEvent.input(speedInput, { target: { value: "3" } });
    fireEvent.keyDown(speedInput, { key: "Enter" });
    fireEvent.click(pathCard.getByRole("switch", { name: labels.orientToPath, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.agv)[0]).toMatchObject({
      kind: "path",
      timingMode: "speed",
      speed: 3,
      orientToPath: true
    }));
    expect(pathCard.getByRole("combobox", { name: labels.forwardAxis, exact: true })).toBeTruthy();

    // Preview and stop restore edit state
    const runtime = editor.getRuntime()!;
    const agvObj = runtime.getNodeTarget("agv")!;
    fireEvent.click(pathCard.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("agv", 0)).toBe("playing"));
    fireEvent.click(pathCard.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("agv", 0)).toBe("ready"));
    expect(agvObj.position.z).toBeCloseTo(-2, 3);

    // 2. Add real-time mapping targeting path-progress
    await addMotionFromPicker(motion, labels.addDataMapping, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.agv)).toHaveLength(2));
    const mapCard = within(cards()[1]!);
    await selectOption(mapCard.getByRole("combobox", { name: labels.dataMappingProperty, exact: true }), "path-progress");
    await selectOption(await mapCard.findByRole("combobox", { name: labels.dataProperty, exact: true }), "progress");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.agv)[1]).toMatchObject({
      kind: "data-mapping",
      property: "path-progress",
      propertyKey: "progress",
      inputMin: 0,
      inputMax: 100,
      outputMin: 0,
      outputMax: 100
    }));

    // Removing the path motion surfaces missing-path warning; undo restores it
    fireEvent.click(pathCard.getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(motionPanel.textContent).toContain(labels.pathMissing));
    act(() => {
      editor.undo();
    });
    await waitFor(() => expect(motionPanel.textContent).not.toContain(labels.pathMissing));

    // 3. Presentation mode positions AGV at 42% (5.04, 0, 0) facing +X, then 75% (6, 0, 3) facing +Z
    const forwardDir = () => new Vector3(0, 0, 1).applyQuaternion(agvObj.quaternion);
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(agvObj.position.x).toBeCloseTo(5.04, 2), { timeout: 3000 });
    expect(agvObj.position.z).toBeCloseTo(0, 2);
    expect(forwardDir().x).toBeCloseTo(1, 2);

    progressValue = 75;
    await act(async () => {
      await editor.getDataService!().refreshDeviceRealtime("conn-agv");
    });
    await waitFor(() => expect(agvObj.position.z).toBeCloseTo(3, 2), { timeout: 3000 });
    expect(agvObj.position.x).toBeCloseTo(6, 2);
    expect(forwardDir().z).toBeCloseTo(1, 2);

    // Exit presentation mode restores edit position and heading
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(agvObj.position.x).toBeCloseTo(0, 2);
    expect(agvObj.position.z).toBeCloseTo(-2, 2);
    expect(forwardDir().z).toBeCloseTo(1, 2);
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchFollowAndLookAt(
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
    objectId: "agv",
    name: "AGV",
    asset: { id: "agv-asset" },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "marker",
    name: "Marker",
    asset: { id: "marker-asset" },
    transform: { position: [0, 1.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "detector",
    name: "Detector",
    asset: { id: "detector-asset" },
    transform: { position: [0, 0, -4], rotation: [0, 0, 0], scale: [1, 1, 1] }
  });
  editor.dispatch({
    type: "set-node-motion",
    nodeId: "agv",
    motion: {
      kind: "one-way-translation",
      axis: "x",
      distance: 6,
      durationSeconds: 0.1,
      easing: "linear",
      playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
      trigger: { kind: "scene-load" }
    }
  });

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
        body.name = "Body";
        model.add(body);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addFollow: "Add follow target",
      addLookAt: "Add look-at target",
      targetNode: "Target object",
      followAxes: "Follow axes",
      offsetX: "Offset X",
      offsetY: "Offset Y",
      offsetZ: "Offset Z",
      lookAtAxis: "Rotation axis",
      forwardAxis: "Forward axis",
      damping: "Damping (s)",
      preview: "Preview",
      stop: "Stop",
      invalidDamping: "Enter a finite damping of zero or greater.",
      targetMissing: "The referenced target object is currently unavailable. Restore it or choose another target.",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addFollow: "添加跟随目标",
      addLookAt: "添加朝向目标",
      targetNode: "目标对象",
      followAxes: "跟随轴向",
      offsetX: "X 偏移",
      offsetY: "Y 偏移",
      offsetZ: "Z 偏移",
      lookAtAxis: "转向轴限制",
      forwardAxis: "朝向基准轴",
      damping: "阻尼 (秒)",
      preview: "预览",
      stop: "停止",
      invalidDamping: "请输入有限且大于等于零的阻尼值。",
      targetMissing: "引用的目标对象暂时不可用，请恢复该对象或重新选择目标。",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("marker")).toBe("ready"));

    // 1. Author follow motion on Marker targeting AGV on XZ plane with offset [0.5, *, -1] and damping 0
    fireEvent.click(tree.getByRole("treeitem", { name: "Marker" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    fireEvent.click(motion.getByRole("button", { name: labels.addFollow, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.marker)).toHaveLength(1));
    const cards = () => [...motionPanel.querySelectorAll<HTMLElement>("[data-motion-index]")];
    const followCard = within(cards()[0]!);

    await selectOption(followCard.getByRole("combobox", { name: labels.targetNode, exact: true }), "agv");
    await selectOption(followCard.getByRole("combobox", { name: labels.followAxes, exact: true }), "xz");
    expect(followCard.queryByRole("spinbutton", { name: labels.offsetY, exact: true })).toBeNull();

    const offsetX = followCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.offsetX, exact: true });
    fireEvent.input(offsetX, { target: { value: "0.5" } });
    fireEvent.keyDown(offsetX, { key: "Enter" });
    const offsetZ = followCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.offsetZ, exact: true });
    fireEvent.input(offsetZ, { target: { value: "-1" } });
    fireEvent.keyDown(offsetZ, { key: "Enter" });

    // Reject negative damping
    const damping = followCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.damping, exact: true });
    fireEvent.input(damping, { target: { value: "-0.5" } });
    fireEvent.keyDown(damping, { key: "Enter" });
    expect((await followCard.findByRole("alert")).textContent).toBe(labels.invalidDamping);

    fireEvent.input(damping, { target: { value: "0" } });
    fireEvent.keyDown(damping, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.marker)[0]).toMatchObject({
      kind: "follow",
      targetNodeId: "agv",
      axes: "xz",
      offset: [0.5, 1, -1],
      damping: 0
    }));

    // Preview & Stop restore Marker edit position
    const runtime = editor.getRuntime()!;
    const markerObj = runtime.getNodeTarget("marker")!;
    fireEvent.click(followCard.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("marker", 0)).toBe("playing"));
    fireEvent.click(followCard.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("marker", 0)).toBe("ready"));
    expect(markerObj.position.toArray()).toEqual([0, 1.5, 0]);

    // 2. Author look-at motion on Detector targeting AGV with Y-axis restriction
    fireEvent.click(tree.getByRole("treeitem", { name: "Detector" }));
    const detectorMotionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const detectorMotion = within(detectorMotionPanel);
    fireEvent.click(detectorMotion.getByRole("button", { name: labels.addLookAt, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.detector)).toHaveLength(1));
    const detectorCard = within(detectorMotionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    await selectOption(detectorCard.getByRole("combobox", { name: labels.targetNode, exact: true }), "agv");
    await selectOption(detectorCard.getByRole("combobox", { name: labels.lookAtAxis, exact: true }), "y");
    const detDamping = detectorCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.damping, exact: true });
    fireEvent.input(detDamping, { target: { value: "0" } });
    fireEvent.keyDown(detDamping, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.detector)[0]).toMatchObject({
      kind: "look-at",
      targetNodeId: "agv",
      axis: "y",
      forwardAxis: "+z",
      damping: 0
    }));

    // 3. Temporarily deleting AGV surfaces inline missing-target warning and disables preview; undo restores it
    act(() => {
      editor.dispatch({ type: "delete-nodes", nodeIds: ["agv"] });
    });
    await waitFor(() => expect(detectorMotionPanel.textContent).toContain(labels.targetMissing));
    expect((detectorCard.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(true);
    act(() => {
      editor.undo();
    });
    await waitFor(() => expect(detectorMotionPanel.textContent).not.toContain(labels.targetMissing));
    await waitFor(() => expect((detectorCard.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(false));

    // 4. Presentation mode: AGV moves to (6,0,0), Marker follows to (6.5, 1.5, -1), Detector turns horizontally toward (6,0,0) from (0,0,-4)
    const detectorObj = runtime.getNodeTarget("detector")!;
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(markerObj.position.x).toBeCloseTo(6.5, 2), { timeout: 3000 });
    expect(markerObj.position.y).toBeCloseTo(1.5, 2);
    expect(markerObj.position.z).toBeCloseTo(-1, 2);

    const len = Math.hypot(6, 4);
    await waitFor(() => {
      const fwd = new Vector3(0, 0, 1).applyQuaternion(detectorObj.quaternion);
      expect(fwd.x).toBeCloseTo(6 / len, 2);
      expect(fwd.y).toBeCloseTo(0, 2);
      expect(fwd.z).toBeCloseTo(4 / len, 2);
    }, { timeout: 3000 });

    // Exit presentation mode restores Marker and Detector
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(markerObj.position.toArray()).toEqual([0, 1.5, 0]);
    expect(new Vector3(0, 0, 1).applyQuaternion(detectorObj.quaternion).z).toBeCloseTo(1, 2);
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchGlbAnimationClips(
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
  const manifestV1 = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          asset: { version: "2.0" },
          nodes: [{ name: "Fork" }, { name: "Mast" }],
          animations: [
            { name: "LiftForks", channels: [{}], samplers: [{}] },
            { name: "TiltMast", channels: [{}], samplers: [{}] }
          ]
        }
      }
    }
  });
  const manifestV2 = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          asset: { version: "2.0" },
          nodes: [{ name: "Fork" }, { name: "Mast" }],
          animations: [
            { name: "Drive", channels: [{}], samplers: [{}] }
          ]
        }
      }
    }
  });

  const liftClip = new AnimationClip("LiftForks", 0.16, [
    new VectorKeyframeTrack("Fork.position", [0, 0.16], [0, 0, 0, 0, 2, 0])
  ]);
  const tiltClip = new AnimationClip("TiltMast", 0.16, [
    new QuaternionKeyframeTrack("Mast.quaternion", [0, 0.16], [0, 0, 0, 1, Math.sin(Math.PI / 12), 0, 0, Math.cos(Math.PI / 12)])
  ]);
  const driveClip = new AnimationClip("Drive", 0.16, [
    new VectorKeyframeTrack("Mast.position", [0, 0.16], [0, 0, 0, 0, 0, 2])
  ]);

  let currentVersion: "v1" | "v2" = "v1";
  const buildForkliftScene = () => {
    const root = new Group();
    const fork = new Mesh(new BoxGeometry(1, 0.2, 1), new MeshBasicMaterial());
    fork.name = "Fork";
    const mast = new Mesh(new BoxGeometry(0.4, 2, 0.4), new MeshBasicMaterial());
    mast.name = "Mast";
    root.add(fork, mast);
    return root;
  };
  const editor = createEditor();
  editor.dispatch({
    type: "import-glb",
    objectId: "forklift",
    name: "Forklift",
    expandImportedTargets: true,
    asset: {
      id: "forklift-asset",
      metadata: attachGlbImportManifestMetadata(undefined, manifestV1)
    }
  });
  const forkNodeId = Object.values(editor.getSnapshot().nodes).find(
    (node) => node.kind === "imported" && node.name === "Fork"
  )!.id;

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({
      uri: `/${asset.id}.glb?v=${currentVersion}`,
      metadata: { checksum: currentVersion }
    })),
    loader: {
      load: async () => buildForkliftScene(),
      analyze: async () => ({
        scene: buildForkliftScene(),
        animations: currentVersion === "v1" ? [liftClip, tiltClip] : [driveClip],
        manifest: currentVersion === "v1" ? manifestV1 : manifestV2,
        diagnostics: []
      })
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addGlbClip: "Add GLB animation clip",
      clip: "Animation clip",
      clipSpeed: "Playback speed",
      playbackMode: "Playback",
      repetitions: "Loop count (0 = infinite)",
      endBehavior: "End behavior",
      invalidClipSpeed: "Enter a finite playback speed greater than zero.",
      invalidRepetitions: "Enter 0 for infinite looping or a positive integer loop count.",
      clipMissing: "The referenced GLB animation clip is unavailable in the current model. Restore the asset or choose another clip.",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addGlbClip: "添加 GLB 动画片段",
      clip: "动画片段",
      clipSpeed: "倍速",
      playbackMode: "播放方式",
      repetitions: "循环次数 (0 为无限)",
      endBehavior: "末帧行为",
      invalidClipSpeed: "请输入有限且大于零的倍速。",
      invalidRepetitions: "请输入 0（无限循环）或正整数循环次数。",
      clipMissing: "引用的 GLB 动画片段在当前模型中不可用，请恢复资源或重新选择片段。",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("forklift")).toBe("ready"));

    fireEvent.click(tree.getByRole("treeitem", { name: "Forklift" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // 1. Add GLB animation clip -> auto-selects LiftForks, switch to TiltMast then back to LiftForks
    fireEvent.click(motion.getByRole("button", { name: labels.addGlbClip, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.forklift)).toHaveLength(1));
    expect(getNodeMotions(editor.getSnapshot().nodes.forklift)[0]).toMatchObject({
      kind: "glb-clip",
      clipName: "LiftForks",
      clipIndex: 0,
      speed: 1
    });

    const card = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    await selectOption(card.getByRole("combobox", { name: labels.clip, exact: true }), "animations/1");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.forklift)[0]).toMatchObject({
      kind: "glb-clip",
      clipName: "TiltMast",
      clipIndex: 1
    }));
    await selectOption(card.getByRole("combobox", { name: labels.clip, exact: true }), "animations/0");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.forklift)[0]).toMatchObject({
      kind: "glb-clip",
      clipName: "LiftForks",
      clipIndex: 0
    }));

    // 2. Validate speed and loop count, configure ping-pong x1, then once + hold at 2x speed
    const speedInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.clipSpeed, exact: true });
    fireEvent.input(speedInput, { target: { value: "0" } });
    fireEvent.keyDown(speedInput, { key: "Enter" });
    expect((await card.findByRole("alert")).textContent).toBe(labels.invalidClipSpeed);

    fireEvent.input(speedInput, { target: { value: "2" } });
    fireEvent.keyDown(speedInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.forklift)[0]).toMatchObject({ speed: 2 }));

    await selectOption(card.getByRole("combobox", { name: labels.playbackMode, exact: true }), "ping-pong");
    const repsInput = await card.findByRole<HTMLInputElement>("spinbutton", { name: labels.repetitions, exact: true });
    fireEvent.input(repsInput, { target: { value: "-1" } });
    fireEvent.keyDown(repsInput, { key: "Enter" });
    expect((await card.findByRole("alert")).textContent).toBe(labels.invalidRepetitions);

    fireEvent.input(repsInput, { target: { value: "2" } });
    fireEvent.keyDown(repsInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.forklift)[0]).toMatchObject({
      playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" },
      repetitions: 2
    }));
    // End behavior is shown for finite repetitions
    expect(card.getByRole("combobox", { name: labels.endBehavior, exact: true })).toBeTruthy();

    await selectOption(card.getByRole("combobox", { name: labels.playbackMode, exact: true }), "once");
    await waitFor(() => expect(card.queryByRole("spinbutton", { name: labels.repetitions, exact: true })).toBeNull());
    await selectOption(card.getByRole("combobox", { name: labels.endBehavior, exact: true }), "hold");

    // 3. Edit preview plays LiftForks and stop restores edit pose
    const runtime = editor.getRuntime()!;
    const forkObj = runtime.getNodeTarget(forkNodeId)!;
    fireEvent.click(card.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(forkObj.position.y).toBeCloseTo(2, 1), { timeout: 3000 });
    fireEvent.click(card.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("forklift", 0)).toBe("ready"));
    expect(forkObj.position.y).toBeCloseTo(0, 4);

    // 4. Replacing asset with a version missing LiftForks preserves config, shows warning, disables preview, and recovers on restore
    currentVersion = "v2";
    await act(async () => {
      await runtime.project();
    });
    await waitFor(() => expect(motionPanel.textContent).toContain(labels.clipMissing));
    expect((card.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(true);
    expect(getNodeMotions(editor.getSnapshot().nodes.forklift)[0]).toMatchObject({
      kind: "glb-clip",
      clipName: "LiftForks",
      clipIndex: 0,
      speed: 2
    });

    currentVersion = "v1";
    await act(async () => {
      await runtime.project();
    });
    await waitFor(() => expect(motionPanel.textContent).not.toContain(labels.clipMissing));
    await waitFor(() => expect((card.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(false));

    // 5. Presentation mode triggers LiftForks and holds at end; exiting restores edit state
    const restoredFork = runtime.getNodeTarget(forkNodeId)!;
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    act(() => {
      runtime.triggerPresentationNode?.("forklift", 0);
    });
    await waitFor(() => expect(restoredFork.position.y).toBeCloseTo(2, 1), { timeout: 3000 });
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(restoredFork.position.y).toBeCloseTo(0, 4);
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchExplodeAndReassemble(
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
  const manifestV1 = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          asset: { version: "2.0" },
          scenes: [{ nodes: [0, 1, 2] }],
          nodes: [
            { name: "TopCover", translation: [0, 1, 0] },
            { name: "Rotor", translation: [0, 0, 0] },
            { name: "BottomCap", translation: [0, -1, 0] }
          ]
        }
      }
    }
  });
  const manifestV2 = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          asset: { version: "2.0" },
          scenes: [{ nodes: [0, 1] }],
          nodes: [
            { name: "TopCover", translation: [0, 1, 0] },
            { name: "Rotor", translation: [0, 0, 0] }
          ]
        }
      }
    }
  });

  let currentVersion: "v1" | "v2" = "v1";
  const buildMotorScene = () => {
    const root = new Group();
    const cover = new Mesh(new BoxGeometry(1, 0.3, 1), new MeshBasicMaterial());
    cover.name = "TopCover";
    cover.position.set(0, 1, 0);
    const rotor = new Mesh(new BoxGeometry(0.6, 0.8, 0.6), new MeshBasicMaterial());
    rotor.name = "Rotor";
    rotor.position.set(0, 0, 0);
    root.add(cover, rotor);
    if (currentVersion === "v1") {
      const cap = new Mesh(new BoxGeometry(1, 0.3, 1), new MeshBasicMaterial());
      cap.name = "BottomCap";
      cap.position.set(0, -1, 0);
      root.add(cap);
    }
    return root;
  };

  const editor = createEditor();
  editor.dispatch({
    type: "import-glb",
    objectId: "motor",
    name: "Motor",
    expandImportedTargets: true,
    asset: {
      id: "motor-asset",
      metadata: attachGlbImportManifestMetadata(undefined, manifestV1)
    }
  });
  const snap = editor.getSnapshot();
  const coverId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "TopCover")!.id;
  const rotorId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "Rotor")!.id;
  const capId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "BottomCap")!.id;

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({
      uri: `/${asset.id}.glb?v=${currentVersion}`,
      metadata: { checksum: currentVersion }
    })),
    loader: {
      load: async () => buildMotorScene(),
      analyze: async () => ({
        scene: buildMotorScene(),
        animations: [],
        manifest: currentVersion === "v1" ? manifestV1 : manifestV2,
        diagnostics: []
      })
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addExplode: "Add explode & reassemble",
      explodeAction: "Action",
      duration: "Duration (s)",
      stagger: "Part stagger (s)",
      addPart: "Add part",
      part1Distance: "Part 1 distance",
      part1DirX: "Part 1 direction X",
      part1DirY: "Part 1 direction Y",
      part1DirZ: "Part 1 direction Z",
      removePart3: "Remove part 3",
      invalidStagger: "Enter a finite stagger interval of zero or greater.",
      invalidPartDirection: "Enter a nonzero 3D direction vector for the part.",
      invalidPartDistance: "Enter a finite distance of zero or greater.",
      partMissing: "One or more explode parts are currently unavailable or cannot be transformed independently. Restore or replace them.",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addExplode: "添加部件展开与复原",
      explodeAction: "动作方式",
      duration: "时长 (秒)",
      stagger: "部件间隔 (秒)",
      addPart: "添加部件",
      part1Distance: "部件 1 距离",
      part1DirX: "部件 1 方向 X",
      part1DirY: "部件 1 方向 Y",
      part1DirZ: "部件 1 方向 Z",
      removePart3: "移除部件 3",
      invalidStagger: "请输入有限且大于等于零的部件间隔。",
      invalidPartDirection: "请输入非零的三维展开方向向量。",
      invalidPartDistance: "请输入有限且大于等于零的展开距离。",
      partMissing: "有一个或多个展开部件暂时无法解析或无法独立变换，请恢复或重新选择部件。",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("motor")).toBe("ready"));

    fireEvent.click(tree.getByRole("treeitem", { name: "Motor" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // 1. Add explode motion -> auto-populates TopCover, Rotor, BottomCap
    fireEvent.click(motion.getByRole("button", { name: labels.addExplode, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.motor)).toHaveLength(1));
    expect(getNodeMotions(editor.getSnapshot().nodes.motor)[0]).toMatchObject({
      kind: "explode",
      parts: [
        { nodeId: coverId },
        { nodeId: rotorId },
        { nodeId: capId }
      ]
    });

    const card = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);

    // 2. Edit duration, stagger, part 1 direction & distance, and verify validation alerts
    const durationInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.duration, exact: true });
    fireEvent.input(durationInput, { target: { value: "0.08" } });
    fireEvent.keyDown(durationInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.motor)[0]).toMatchObject({ durationSeconds: 0.08 }));

    const staggerInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.stagger, exact: true });
    fireEvent.input(staggerInput, { target: { value: "-0.1" } });
    fireEvent.keyDown(staggerInput, { key: "Enter" });
    expect((await card.findByRole("alert")).textContent).toBe(labels.invalidStagger);

    fireEvent.input(staggerInput, { target: { value: "0.04" } });
    fireEvent.keyDown(staggerInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.motor)[0]).toMatchObject({ staggerSeconds: 0.04 }));

    // Reject zero direction on part 1 ([0, 1, 0] -> setting Y to 0 makes [0, 0, 0])
    const dirYInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.part1DirY, exact: true });
    fireEvent.input(dirYInput, { target: { value: "0" } });
    fireEvent.keyDown(dirYInput, { key: "Enter" });
    expect((await card.findByRole("alert")).textContent).toBe(labels.invalidPartDirection);

    // Update part 1 distance to 2.5 (and reject negative distance first)
    const distInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.part1Distance, exact: true });
    fireEvent.input(distInput, { target: { value: "-1" } });
    fireEvent.keyDown(distInput, { key: "Enter" });
    expect((await card.findByRole("alert")).textContent).toBe(labels.invalidPartDistance);

    fireEvent.input(distInput, { target: { value: "2.5" } });
    fireEvent.keyDown(distInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.motor)[0]).toMatchObject({
      parts: [
        { nodeId: coverId, direction: [0, 1, 0], distance: 2.5 },
        { nodeId: rotorId },
        { nodeId: capId }
      ]
    }));

    // Remove part 3 and re-add it via Add part button
    fireEvent.click(card.getByRole("button", { name: labels.removePart3, exact: true }));
    await waitFor(() => {
      const m = getNodeMotions(editor.getSnapshot().nodes.motor)[0];
      expect(m?.kind === "explode" && m.parts.length).toBe(2);
    });
    fireEvent.click(card.getByRole("button", { name: labels.addPart, exact: true }));
    await waitFor(() => {
      const m = getNodeMotions(editor.getSnapshot().nodes.motor)[0];
      expect(m?.kind === "explode" && m.parts.length === 3 && m.parts[2]?.nodeId === capId).toBe(true);
    });

    // 3. Edit preview explodes TopCover to y = 3.5 and Stop restores y = 1.0
    const runtime = editor.getRuntime()!;
    const coverObj = runtime.getNodeTarget(coverId)!;
    fireEvent.click(card.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(coverObj.position.y).toBeCloseTo(3.5, 1), { timeout: 3000 });
    fireEvent.click(card.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("motor", 0)).toBe("ready"));
    expect(coverObj.position.y).toBeCloseTo(1, 3);

    // 4. Missing part after GLB replacement surfaces warning, disables preview, preserves config, and recovers on restore
    currentVersion = "v2";
    await act(async () => {
      await runtime.project();
    });
    await waitFor(() => expect(motionPanel.textContent).toContain(labels.partMissing));
    expect((card.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(true);

    currentVersion = "v1";
    await act(async () => {
      await runtime.project();
    });
    await waitFor(() => expect(motionPanel.textContent).not.toContain(labels.partMissing));
    await waitFor(() => expect((card.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(false));

    // 5. Presentation mode: trigger 1 explodes -> trigger 2 reassembles -> exit presentation restores
    const restoredCover = runtime.getNodeTarget(coverId)!;
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    act(() => {
      runtime.triggerPresentationNode?.("motor", 0);
    });
    await waitFor(() => expect(restoredCover.position.y).toBeCloseTo(3.5, 1), { timeout: 3000 });
    act(() => {
      runtime.triggerPresentationNode?.("motor", 0);
    });
    await waitFor(() => expect(restoredCover.position.y).toBeCloseTo(1, 1), { timeout: 3000 });
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(restoredCover.position.y).toBeCloseTo(1, 3);
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchScanLightAndFlow(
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
  let telemetry = { flowRate: 25, temperature: 30 };
  const executor: DataRequestExecutor = async (request) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(
      new URL(request.url).pathname === "/devices"
        ? [{ deviceId: "pipe-01", deviceName: "Main Pipe" }]
        : [{
          deviceId: "pipe-01",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [
            { key: "flowRate", desc: "Flow rate", valueType: "number", value: telemetry.flowRate, unit: "L/min" },
            { key: "temperature", desc: "Temperature", valueType: "number", value: telemetry.temperature, unit: "°C" }
          ]
        }]
    )
  });

  const editor = createEditor({ executor });
  editor.dispatch({
    type: "import-glb",
    objectId: "pipe",
    name: "Pipe",
    asset: { id: "pipe-asset" }
  });

  const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
    id: "conn-pipe",
    name: "Pipe Telemetry",
    baseUrl: "https://telemetry.example.com",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5000,
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/pipe", parameters: [] }
    }
  });
  expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
  const bindCmd = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "pipe",
    connectionId: "conn-pipe",
    deviceId: "pipe-01"
  });
  expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const root = new Group();
        const mesh = new Mesh(new BoxGeometry(6, 1, 1), new MeshStandardMaterial({ color: "#64748b" }));
        mesh.name = "PipeBody";
        root.add(mesh);
        return root;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addScanLight: "Add scan light",
      addFlowIndicator: "Add flow indicator",
      addDataMapping: "Add real-time mapping",
      axis: "Local axis",
      scanDirection: "Scan direction",
      bandLength: "Band length (%)",
      scanSpeed: "Scan speed (cycles/s)",
      flowShape: "Flow shape",
      flowDirection: "Flow direction",
      flowSpeed: "Flow speed (cycles/s)",
      dataMappingProperty: "Target property",
      dataProperty: "Device field",
      outputMax: "Output max",
      addColorRule: "Add color rule",
      rule1Value: "Rule 1 value",
      removeRule2: "Remove color rule 2",
      invalidBandLength: "Enter a band length percentage greater than 0 and up to 100.",
      invalidScanSpeed: "Enter a finite scan speed greater than zero.",
      invalidFlowSpeed: "Enter a finite flow speed of zero or greater.",
      flowMissing: "The referenced flow motion is missing. Add a flow indicator or UV motion on this object or choose another one.",
      remove: "Remove",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addScanLight: "添加表面扫光",
      addFlowIndicator: "添加流向指示",
      addDataMapping: "添加实时映射",
      axis: "局部轴",
      scanDirection: "扫光方向",
      bandLength: "光带长度 (%)",
      scanSpeed: "扫光速度 (周/秒)",
      flowShape: "指示形态",
      flowDirection: "流动方向",
      flowSpeed: "流动速度 (周/秒)",
      dataMappingProperty: "目标属性",
      dataProperty: "设备字段",
      outputMax: "输出最大值",
      addColorRule: "添加颜色规则",
      rule1Value: "规则 1 阈值",
      removeRule2: "移除颜色规则 2",
      invalidBandLength: "请输入大于 0 且不超过 100 的光带长度百分比。",
      invalidScanSpeed: "请输入有限且大于零的扫光速度。",
      invalidFlowSpeed: "请输入有限且大于等于零的流动速度。",
      flowMissing: "引用的流向动效缺失，请先为该对象添加流向指示或 UV 动效，或重新选择目标。",
      remove: "移除",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("pipe")).toBe("ready"));

    fireEvent.click(tree.getByRole("treeitem", { name: "Pipe" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    const runtime = editor.getRuntime()!;
    const countRuntimeEffects = (kind: "scan-light" | "flow-indicator") => {
      let count = 0;
      runtime.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === kind) count += 1;
      });
      return count;
    };

    // 1. Add and configure scan light, verify validation alerts, preview, and stop cleanup
    fireEvent.click(motion.getByRole("button", { name: labels.addScanLight, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(1));

    const scanCard = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    await selectOption(scanCard.getByRole("combobox", { name: labels.axis, exact: true }), "x");
    await selectOption(scanCard.getByRole("combobox", { name: labels.scanDirection, exact: true }), "reverse");

    const bandInput = scanCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.bandLength, exact: true });
    fireEvent.input(bandInput, { target: { value: "0" } });
    fireEvent.keyDown(bandInput, { key: "Enter" });
    await waitFor(() => expect(scanCard.getByRole("alert").textContent).toBe(labels.invalidBandLength));
    fireEvent.input(bandInput, { target: { value: "35" } });
    fireEvent.keyDown(bandInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ bandLength: 0.35 }));

    const scanSpeedInput = scanCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.scanSpeed, exact: true });
    fireEvent.input(scanSpeedInput, { target: { value: "0" } });
    fireEvent.keyDown(scanSpeedInput, { key: "Enter" });
    await waitFor(() => expect(scanCard.getByRole("alert").textContent).toBe(labels.invalidScanSpeed));
    fireEvent.input(scanSpeedInput, { target: { value: "1.2" } });
    fireEvent.keyDown(scanSpeedInput, { key: "Enter" });

    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({
      kind: "scan-light",
      axis: "x",
      direction: "reverse",
      bandLength: 0.35,
      speed: 1.2
    }));

    fireEvent.click(scanCard.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(countRuntimeEffects("scan-light")).toBeGreaterThan(0));
    fireEvent.click(scanCard.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(countRuntimeEffects("scan-light")).toBe(0));

    // 2. Add and configure flow indicator, preview, and stop cleanup
    await addMotionFromPicker(motion, labels.addFlowIndicator, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(2));
    const flowCard = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='1']")!);
    await selectOption(flowCard.getByRole("combobox", { name: labels.flowShape, exact: true }), "linear-cylinder");
    await selectOption(flowCard.getByRole("combobox", { name: labels.flowDirection, exact: true }), "reverse");

    const flowSpeedInput = flowCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.flowSpeed, exact: true });
    fireEvent.input(flowSpeedInput, { target: { value: "-1" } });
    fireEvent.keyDown(flowSpeedInput, { key: "Enter" });
    expect((await flowCard.findByRole("alert")).textContent).toBe(labels.invalidFlowSpeed);
    fireEvent.input(flowSpeedInput, { target: { value: "1.5" } });
    fireEvent.keyDown(flowSpeedInput, { key: "Enter" });

    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[1]).toMatchObject({
      kind: "flow-indicator",
      shape: "linear-cylinder",
      direction: "reverse",
      speed: 1.5
    }));

    fireEvent.click(flowCard.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(countRuntimeEffects("flow-indicator")).toBe(1));
    fireEvent.click(flowCard.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(countRuntimeEffects("flow-indicator")).toBe(0));

    // 3. Add flow-speed and flow-color real-time mappings
    await addMotionFromPicker(motion, labels.addDataMapping, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(3));
    const speedMapCard = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='2']")!);
    await selectOption(speedMapCard.getByRole("combobox", { name: labels.dataMappingProperty, exact: true }), "flow-speed");
    await selectOption(await speedMapCard.findByRole("combobox", { name: labels.dataProperty, exact: true }), "flowRate");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[2]).toMatchObject({
      kind: "data-mapping",
      property: "flow-speed",
      propertyKey: "flowRate",
      outputMax: 4
    }));

    await addMotionFromPicker(motion, labels.addDataMapping, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(4));
    const colorMapCard = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='3']")!);
    await selectOption(colorMapCard.getByRole("combobox", { name: labels.dataMappingProperty, exact: true }), "flow-color");
    await selectOption(await colorMapCard.findByRole("combobox", { name: labels.dataProperty, exact: true }), "temperature");
    // Seeded 1 rule (>= 50 -> #ef4444); update threshold to 80, add a second rule, then remove the second rule
    const rule1Val = colorMapCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.rule1Value, exact: true });
    fireEvent.input(rule1Val, { target: { value: "80" } });
    fireEvent.keyDown(rule1Val, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[3]).toMatchObject({
      kind: "data-mapping",
      property: "flow-color",
      propertyKey: "temperature",
      colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
    }));
    fireEvent.click(colorMapCard.getByRole("button", { name: labels.addColorRule, exact: true }));
    await waitFor(() => {
      const m = getNodeMotions(editor.getSnapshot().nodes.pipe)[3];
      expect(m?.kind === "data-mapping" && m.property === "flow-color" && m.colorRules?.length === 2).toBe(true);
    });
    fireEvent.click(colorMapCard.getByRole("button", { name: labels.removeRule2, exact: true }));
    await waitFor(() => {
      const m = getNodeMotions(editor.getSnapshot().nodes.pipe)[3];
      expect(m?.kind === "data-mapping" && m.property === "flow-color" && m.colorRules?.length === 1).toBe(true);
    });

    // 4. Presentation mode: flow auto-starts and reflects live speed and color updates, then cleans up on exit
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(countRuntimeEffects("flow-indicator")).toBe(1));

    telemetry = { flowRate: 75, temperature: 85 };
    await act(async () => {
      await editor.getDataService!().refreshDeviceRealtime("conn-pipe");
    });
    let flowOverlay: Mesh | null = null;
    runtime.scene.traverse((obj) => {
      if (!flowOverlay && (obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "flow-indicator") {
        flowOverlay = obj as Mesh;
      }
    });
    expect(flowOverlay).not.toBeNull();
    const flowMat = flowOverlay!.material as { uniforms: Record<string, { value: { getHexString?(): string } }> };
    await waitFor(() => expect(flowMat.uniforms.uColor!.value.getHexString?.()).toBe("ef4444"));

    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(countRuntimeEffects("flow-indicator")).toBe(0);
    expect(countRuntimeEffects("scan-light")).toBe(0);

    // 5. Removing the flow indicator surfaces flow-missing inline warning on flow mappings
    const inspectorAfter = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    fireEvent.click(await inspectorAfter.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanelAfter = await inspectorAfter.findByRole("tabpanel", { name: labels.tab, exact: true });
    const flowCardAfter = within(motionPanelAfter.querySelector<HTMLElement>("[data-motion-index='1']")!);
    fireEvent.click(flowCardAfter.getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(motionPanelAfter.textContent).toContain(labels.flowMissing));
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchParticleMotion(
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
    objectId: "boiler",
    name: "Boiler",
    asset: { id: "boiler-asset" }
  });

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const body = new Mesh(new BoxGeometry(1.2, 1.2, 1.2), new MeshStandardMaterial({ color: 0x64748b }));
        body.name = "BoilerBody";
        model.add(body);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addParticle: "Add particle emitter",
      preset: "Particle type",
      action: "Emission action",
      emissionRange: "Emission range (units)",
      count: "Particle count",
      lifetime: "Lifetime (s)",
      speed: "Speed (units/s)",
      dirX: "Direction X",
      dirY: "Direction Y",
      dirZ: "Direction Z",
      invalidRange: "Enter a finite emission range of zero or greater.",
      invalidCount: "Enter an integer particle count between 1 and 2000.",
      invalidLifetime: "Enter a finite particle lifetime greater than zero.",
      invalidSpeed: "Enter a finite particle speed of zero or greater.",
      invalidDirection: "Enter a nonzero 3D emission direction vector.",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addParticle: "添加粒子发射",
      preset: "粒子效果",
      action: "发射控制",
      emissionRange: "发射范围 (单位)",
      count: "粒子数量",
      lifetime: "粒子寿命 (秒)",
      speed: "发射速度 (单位/秒)",
      dirX: "方向 X",
      dirY: "方向 Y",
      dirZ: "方向 Z",
      invalidRange: "请输入有限且大于等于零的发射范围。",
      invalidCount: "请输入 1 到 2000 之间的整数粒子数量。",
      invalidLifetime: "请输入有限且大于零的粒子寿命。",
      invalidSpeed: "请输入有限且大于等于零的发射速度。",
      invalidDirection: "请输入非零的三维发射方向向量。",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("boiler")).toBe("ready"));
    fireEvent.click(tree.getByRole("treeitem", { name: "Boiler" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    const runtime = editor.getRuntime()!;
    const findParticles = (): Points[] => {
      const result: Points[] = [];
      runtime.scene.traverse((obj) => {
        if ((obj as Points).isPoints && obj.userData.runtimeMotionEffect === "particle") {
          result.push(obj as Points);
        }
      });
      return result;
    };

    // 1. Add steam particle motion and validate/edit emission range, count, lifetime, speed, direction
    fireEvent.click(motion.getByRole("button", { name: labels.addParticle, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.boiler)).toHaveLength(1));
    const card = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);

    // Preset switch: steam -> droplets updates default direction to [0, -1, 0] and color to #38bdf8, then back to steam
    await selectOption(card.getByRole("combobox", { name: labels.preset, exact: true }), "droplets");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.boiler)[0]).toMatchObject({
      kind: "particle",
      preset: "droplets",
      direction: [0, -1, 0],
      color: "#38bdf8"
    }));
    await selectOption(card.getByRole("combobox", { name: labels.preset, exact: true }), "steam");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.boiler)[0]).toMatchObject({
      kind: "particle",
      preset: "steam",
      direction: [0, 1, 0],
      color: "#e2e8f0"
    }));

    // Validate emissionRange
    const rangeInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.emissionRange, exact: true });
    fireEvent.input(rangeInput, { target: { value: "-0.5" } });
    fireEvent.keyDown(rangeInput, { key: "Enter" });
    expect((await card.findByRole("alert")).textContent).toBe(labels.invalidRange);
    fireEvent.input(rangeInput, { target: { value: "0.6" } });
    fireEvent.keyDown(rangeInput, { key: "Enter" });

    // Validate count
    const countInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.count, exact: true });
    fireEvent.input(countInput, { target: { value: "0" } });
    fireEvent.keyDown(countInput, { key: "Enter" });
    await waitFor(() => expect(card.getByRole("alert").textContent).toBe(labels.invalidCount));
    fireEvent.input(countInput, { target: { value: "80" } });
    fireEvent.keyDown(countInput, { key: "Enter" });

    // Validate lifetime
    const lifetimeInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.lifetime, exact: true });
    fireEvent.input(lifetimeInput, { target: { value: "0" } });
    fireEvent.keyDown(lifetimeInput, { key: "Enter" });
    await waitFor(() => expect(card.getByRole("alert").textContent).toBe(labels.invalidLifetime));
    fireEvent.input(lifetimeInput, { target: { value: "1.8" } });
    fireEvent.keyDown(lifetimeInput, { key: "Enter" });

    // Validate speed
    const speedInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.speed, exact: true });
    fireEvent.input(speedInput, { target: { value: "-1" } });
    fireEvent.keyDown(speedInput, { key: "Enter" });
    await waitFor(() => expect(card.getByRole("alert").textContent).toBe(labels.invalidSpeed));
    fireEvent.input(speedInput, { target: { value: "1.4" } });
    fireEvent.keyDown(speedInput, { key: "Enter" });

    // Validate direction (reject [0, 0, 0], accept [0.2, 1, 0])
    const dirYInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.dirY, exact: true });
    fireEvent.input(dirYInput, { target: { value: "0" } });
    fireEvent.keyDown(dirYInput, { key: "Enter" });
    await waitFor(() => expect(card.getByRole("alert").textContent).toBe(labels.invalidDirection));
    const dirXInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.dirX, exact: true });
    fireEvent.input(dirXInput, { target: { value: "0.2" } });
    fireEvent.keyDown(dirXInput, { key: "Enter" });

    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.boiler)[0]).toMatchObject({
      kind: "particle",
      preset: "steam",
      emissionRange: 0.6,
      count: 80,
      lifetimeSeconds: 1.8,
      speed: 1.4,
      direction: [0.2, 1, 0]
    }));

    // 2. Edit preview starts emitting steam and stopping restores edit state cleanly
    fireEvent.click(card.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(findParticles()).toHaveLength(1));
    expect(findParticles()[0]!.userData.emitting).toBe(true);
    fireEvent.click(card.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(findParticles()).toHaveLength(0));

    // 3. Presentation mode: trigger start, trigger stop, and exit cleans up all playback state
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    expect(findParticles()).toHaveLength(0);

    expect(runtime.triggerPresentationNode?.("boiler", 0)).toBe(true);
    await waitFor(() => expect(findParticles()).toHaveLength(1));
    expect(findParticles()[0]!.userData.emitting).toBe(true);

    expect(runtime.triggerPresentationNode?.("boiler", 0)).toBe(true);
    expect(findParticles()[0]!.userData.emitting).toBe(false);

    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(findParticles()).toHaveLength(0);
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchCameraTransition(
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
    objectId: "pump",
    name: "Pump",
    asset: { id: "pump-asset" }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "valve",
    name: "Valve",
    asset: { id: "valve-asset" }
  });
  editor.dispatch({
    type: "create-camera-view",
    view: {
      id: "view-pump",
      name: "Pump View",
      projection: { kind: "perspective", fov: 45 },
      position: [4, 2, 6],
      target: [0, 0, 0],
      near: 0.1,
      far: 120
    }
  });
  editor.dispatch({
    type: "create-camera-view",
    view: {
      id: "view-valve",
      name: "Valve View",
      projection: { kind: "perspective", fov: 32 },
      position: [12, 5, -4],
      target: [3, 1, 0],
      near: 0.2,
      far: 200
    }
  });

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge(() => ({ uri: "/unit.glb" })),
    loader: {
      load: async () => new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#94a3b8" }))
    },
    rendererFactory: (container) => ({
      domElement: container.ownerDocument.createElement("canvas"),
      setSize() {},
      render() {},
      dispose() {}
    }),
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addCameraTransition: "Add camera transition",
      cameraView: "Target camera view",
      duration: "Duration (s)",
      easing: "Easing",
      delay: "Start delay (s)",
      invalidDuration: "Enter a finite duration greater than zero.",
      invalidDelay: "Enter a finite delay of zero or greater.",
      cameraMissing: "The referenced camera view is missing. Restore it or choose another saved camera view.",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addCameraTransition: "添加相机切换",
      cameraView: "目标相机视角",
      duration: "时长 (秒)",
      easing: "缓动",
      delay: "启动延迟 (秒)",
      invalidDuration: "请输入有限且大于零的时长。",
      invalidDelay: "请输入有限且大于等于零的延迟时间。",
      cameraMissing: "引用的相机视角暂时缺失，请恢复该视角或重新选择已保存的相机视角。",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("pump")).toBe("ready"));

    fireEvent.click(tree.getByRole("treeitem", { name: "Pump" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // 1. Add camera transition -> defaults to first saved view, then switch to view-valve and edit duration/easing/delay
    fireEvent.click(motion.getByRole("button", { name: labels.addCameraTransition, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pump)).toHaveLength(1));
    expect(getNodeMotions(editor.getSnapshot().nodes.pump)[0]).toMatchObject({
      kind: "camera-transition",
      cameraViewId: "view-pump",
      durationSeconds: 1,
      easing: "ease-in-out"
    });

    const card = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    await selectOption(card.getByRole("combobox", { name: labels.cameraView, exact: true }), "view-valve");
    await selectOption(card.getByRole("combobox", { name: labels.easing, exact: true }), "ease-out");

    // Validate duration (reject 0, accept 0.06)
    const durationInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.duration, exact: true });
    fireEvent.input(durationInput, { target: { value: "0" } });
    fireEvent.keyDown(durationInput, { key: "Enter" });
    await waitFor(() => expect(card.getByRole("alert").textContent).toBe(labels.invalidDuration));
    fireEvent.input(durationInput, { target: { value: "0.06" } });
    fireEvent.keyDown(durationInput, { key: "Enter" });

    // Validate delay (reject -0.2, accept 0)
    const delayInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.delay, exact: true });
    fireEvent.input(delayInput, { target: { value: "-0.2" } });
    fireEvent.keyDown(delayInput, { key: "Enter" });
    await waitFor(() => expect(card.getByRole("alert").textContent).toBe(labels.invalidDelay));
    fireEvent.input(delayInput, { target: { value: "0" } });
    fireEvent.keyDown(delayInput, { key: "Enter" });

    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pump)[0]).toMatchObject({
      kind: "camera-transition",
      cameraViewId: "view-valve",
      durationSeconds: 0.06,
      easing: "ease-out"
    }));

    // 2. Edit preview smoothly moves camera to Valve View and Stop restores prior browsing state
    const runtime = editor.getRuntime()!;
    runtime.applyCameraView({
      id: "browse",
      name: "Browse",
      projection: { kind: "perspective", fov: 50 },
      position: [0, 3, 9],
      target: [0, 0, 0],
      near: 0.1,
      far: 100
    });
    fireEvent.click(card.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => {
      const captured = runtime.captureCameraView();
      expect(captured.ok).toBe(true);
      if (!captured.ok) return;
      expect(captured.view.position?.[0]).toBeCloseTo(12, 1);
      expect(captured.view.position?.[1]).toBeCloseTo(5, 1);
      expect(captured.view.position?.[2]).toBeCloseTo(-4, 1);
      expect(captured.view.projection?.fov).toBeCloseTo(32, 1);
    }, { timeout: 3000 });

    fireEvent.click(card.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("pump", 0)).toBe("ready"));
    const afterStop = runtime.captureCameraView();
    expect(afterStop.ok).toBe(true);
    if (afterStop.ok) {
      expect(afterStop.view.position?.[0]).toBeCloseTo(0, 2);
      expect(afterStop.view.position?.[1]).toBeCloseTo(3, 2);
      expect(afterStop.view.position?.[2]).toBeCloseTo(9, 2);
      expect(afterStop.view.projection?.fov).toBeCloseTo(50, 2);
    }

    // 3. Deleting the target camera view keeps config, disables preview, reports locatable problem, and recovers on restore
    act(() => {
      editor.dispatch({ type: "delete-camera-view", viewId: "view-valve" });
    });
    await waitFor(() => expect(motionPanel.textContent).toContain(labels.cameraMissing));
    expect((card.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(true);
    expect(buildDataConfigProblems(editor.getSnapshot())).toMatchObject([{
      code: "config-motion-camera-missing",
      target: { kind: "object", objectId: "pump" }
    }]);

    act(() => {
      editor.undo();
    });
    await waitFor(() => expect(motionPanel.textContent).not.toContain(labels.cameraMissing));
    await waitFor(() => expect((card.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(false));
    expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);

    // 4. Presentation mode: trigger smoothly moves camera to Valve View, exit restores cleanly
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));

    act(() => {
      expect(runtime.triggerPresentationNode?.("pump", 0)).toBe(true);
    });
    await waitFor(() => {
      const captured = runtime.captureCameraView();
      expect(captured.ok).toBe(true);
      if (!captured.ok) return;
      expect(captured.view.position?.[0]).toBeCloseTo(12, 1);
      expect(captured.view.projection?.fov).toBeCloseTo(32, 1);
    }, { timeout: 3000 });

    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    const afterExit = runtime.captureCameraView();
    expect(afterExit.ok).toBe(true);
    if (afterExit.ok) {
      expect(afterExit.view.position?.[0]).toBeCloseTo(0, 2);
      expect(afterExit.view.position?.[1]).toBeCloseTo(3, 2);
      expect(afterExit.view.position?.[2]).toBeCloseTo(9, 2);
    }
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchUvMotion(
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
    objectId: "pipe",
    name: "Pipe",
    expandImportedTargets: true,
    asset: { id: "pipe-asset", metadata: glbMetadata(["Elbow"]) }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "valve",
    name: "Valve",
    asset: { id: "valve-asset" }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "no-uv-pipe",
    name: "NoUvPipe",
    asset: { id: "no-uv-asset" }
  });

  const elbowNode = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Elbow")!;
  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async (asset) => {
        const model = new Group();
        if (asset.uri === "/pipe-asset.glb") {
          const elbow = new Mesh(new BoxGeometry(2, 0.8, 0.8), new MeshStandardMaterial({ color: "#94a3b8" }));
          elbow.name = "Elbow";
          model.add(elbow);
        } else if (asset.uri === "/valve-asset.glb") {
          const body = new Mesh(new BoxGeometry(0.8, 0.8, 0.8), new MeshStandardMaterial({ color: "#64748b" }));
          body.name = "ValveBody";
          model.add(body);
        } else {
          const geom = new BoxGeometry(2, 0.8, 0.8);
          geom.deleteAttribute("uv");
          const mesh = new Mesh(geom, new MeshStandardMaterial({ color: "#94a3b8" }));
          mesh.name = "RawCadPipe";
          model.add(mesh);
        }
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      problemsDrawer: "Problem details",
      addFlowIndicator: "Add flow indicator",
      addUvMotion: "Add UV motion",
      addMaterialTransition: "Add material transition",
      uvSource: "Pattern source",
      uvPreset: "Pattern preset",
      uvAxis: "Flow axis",
      uvDirection: "Flow direction",
      uvSpeed: "Flow speed (cycles/s)",
      uvRepeatAlong: "Repeat along flow",
      uvRepeatAcross: "Repeat across flow",
      uvOpacity: "Opacity",
      uvAction: "Playback action",
      trigger: "Trigger",
      triggerTarget: "Trigger object",
      invalidUvSpeed: "Enter a finite UV flow speed of zero or greater.",
      invalidUvRepeat: "Enter a finite repeat value greater than zero.",
      invalidOpacity: "Enter a finite opacity between 0 and 1.",
      uvMissingInline: "This object has no vertex UV coordinates for UV motion. Use Flow indicator instead.",
      uvMissingProblemTitle: "UV motion requires vertex UV coordinates",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      problemsDrawer: "问题详情",
      addFlowIndicator: "添加流向指示",
      addUvMotion: "添加 UV 动效",
      addMaterialTransition: "添加材质过渡",
      uvSource: "图案来源",
      uvPreset: "内置图案",
      uvAxis: "流向轴",
      uvDirection: "流动方向",
      uvSpeed: "流速 (周/秒)",
      uvRepeatAlong: "流向平铺",
      uvRepeatAcross: "横向平铺",
      uvOpacity: "不透明度",
      uvAction: "控制动作",
      trigger: "触发方式",
      triggerTarget: "触发对象",
      invalidUvSpeed: "请输入有限且大于等于零的流速。",
      invalidUvRepeat: "请输入有限且大于零的平铺数值。",
      invalidOpacity: "请输入 0 到 1 之间的有限不透明度。",
      uvMissingInline: "该对象的网格缺少顶点 UV 坐标，无法播放 UV 动效，可改用流向指示。",
      uvMissingProblemTitle: "UV 动效缺少顶点 UV 坐标",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("pipe")).toBe("ready"));

    const runtime = editor.getRuntime()!;
    const countUvOverlays = (targetNodeId?: string) => {
      let count = 0;
      runtime.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
          if (!targetNodeId || obj.userData.nodeId === targetNodeId) count += 1;
        }
      });
      return count;
    };

    // 1. Select Pipe root: both Flow indicator and UV motion actions are available
    fireEvent.click(tree.getByRole("treeitem", { name: "Pipe" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    expect(motion.getByRole("button", { name: labels.addFlowIndicator, exact: true })).toBeTruthy();
    fireEvent.click(motion.getByRole("button", { name: labels.addUvMotion, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(1));
    expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({
      kind: "uv-motion",
      source: "preset",
      preset: "water",
      axis: "u",
      direction: "forward",
      speed: 1,
      repeatAlong: 4,
      repeatAcross: 1,
      opacity: 0.85,
      action: "start",
      trigger: { kind: "scene-load" }
    });

    const pipeCard = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    expect(pipeCard.getByRole("combobox", { name: labels.uvSource, exact: true })).toBeTruthy();
    await selectOption(pipeCard.getByRole("combobox", { name: labels.uvPreset, exact: true }), "arrows");
    await selectOption(pipeCard.getByRole("combobox", { name: labels.uvAxis, exact: true }), "v");
    await selectOption(pipeCard.getByRole("combobox", { name: labels.uvDirection, exact: true }), "reverse");

    // Validate speed, repeatAlong, repeatAcross, opacity reject invalid inputs without overwriting snapshot
    const speedInput = pipeCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.uvSpeed, exact: true });
    fireEvent.input(speedInput, { target: { value: "-1" } });
    fireEvent.keyDown(speedInput, { key: "Enter" });
    expect((await pipeCard.findByRole("alert")).textContent).toBe(labels.invalidUvSpeed);
    expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ speed: 1 });
    fireEvent.input(speedInput, { target: { value: "1.8" } });
    fireEvent.keyDown(speedInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ speed: 1.8 }));

    const repeatAlongInput = pipeCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.uvRepeatAlong, exact: true });
    fireEvent.input(repeatAlongInput, { target: { value: "0" } });
    fireEvent.keyDown(repeatAlongInput, { key: "Enter" });
    expect((await pipeCard.findByRole("alert")).textContent).toBe(labels.invalidUvRepeat);
    fireEvent.input(repeatAlongInput, { target: { value: "6" } });
    fireEvent.keyDown(repeatAlongInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ repeatAlong: 6 }));

    const repeatAcrossInput = pipeCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.uvRepeatAcross, exact: true });
    fireEvent.input(repeatAcrossInput, { target: { value: "-2" } });
    fireEvent.keyDown(repeatAcrossInput, { key: "Enter" });
    expect((await pipeCard.findByRole("alert")).textContent).toBe(labels.invalidUvRepeat);
    fireEvent.input(repeatAcrossInput, { target: { value: "2" } });
    fireEvent.keyDown(repeatAcrossInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ repeatAcross: 2 }));

    const opacityInput = pipeCard.getByRole<HTMLInputElement>("spinbutton", { name: labels.uvOpacity, exact: true });
    fireEvent.input(opacityInput, { target: { value: "1.5" } });
    fireEvent.keyDown(opacityInput, { key: "Enter" });
    expect((await pipeCard.findByRole("alert")).textContent).toBe(labels.invalidOpacity);
    fireEvent.input(opacityInput, { target: { value: "0.75" } });
    fireEvent.keyDown(opacityInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ opacity: 0.75 }));

    // Configure toggle action + click valve trigger
    await selectOption(pipeCard.getByRole("combobox", { name: labels.uvAction, exact: true }), "toggle");
    await selectOption(pipeCard.getByRole("combobox", { name: labels.trigger, exact: true }), "click");
    await selectOption(pipeCard.getByRole("combobox", { name: labels.triggerTarget, exact: true }), "valve");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({
      kind: "uv-motion",
      preset: "arrows",
      axis: "v",
      direction: "reverse",
      speed: 1.8,
      repeatAlong: 6,
      repeatAcross: 2,
      opacity: 0.75,
      action: "toggle",
      trigger: { kind: "click", targetNodeId: "valve" }
    }));

    // Single-item preview immediately renders overlay despite click trigger & toggle action; Stop cleans up
    fireEvent.click(pipeCard.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(countUvOverlays("pipe")).toBe(1));
    fireEvent.click(pipeCard.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(countUvOverlays()).toBe(0));

    // Undo / redo works cleanly
    act(() => {
      expect(editor.undo().ok).toBe(true);
    });
    expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ trigger: { kind: "click" } });
    act(() => {
      expect(editor.redo().ok).toBe(true);
    });
    expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[0]).toMatchObject({ trigger: { kind: "click", targetNodeId: "valve" } });

    // 2. Select renderable GLB child Elbow: add scene-load stripes UV motion + parallel material transition
    await expandTreeRow(tree, "Pipe");
    fireEvent.click(await tree.findByRole("treeitem", { name: "Elbow" }));
    const childPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const childMotion = within(childPanel);
    fireEvent.click(childMotion.getByRole("button", { name: labels.addUvMotion, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[elbowNode.id])).toHaveLength(1));
    const childCard = within(childPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    await selectOption(childCard.getByRole("combobox", { name: labels.uvPreset, exact: true }), "stripes");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[elbowNode.id])[0]).toMatchObject({ preset: "stripes" }));

    await addMotionFromPicker(childMotion, labels.addMaterialTransition, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[elbowNode.id])).toHaveLength(2));
    const childMatCard = within(childPanel.querySelector<HTMLElement>("[data-motion-index='1']")!);
    await selectOption(childMatCard.getByRole("combobox", { name: labels.trigger, exact: true }), "scene-load");

    // 3. Select NoUvPipe (missing vertex UV coordinates): saves cleanly, shows bilingual inline warning & Problems panel entry
    fireEvent.click(tree.getByRole("treeitem", { name: "NoUvPipe" }));
    const noUvPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const noUvMotion = within(noUvPanel);
    fireEvent.click(noUvMotion.getByRole("button", { name: labels.addUvMotion, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["no-uv-pipe"])).toHaveLength(1));
    await waitFor(() => expect(noUvPanel.textContent).toContain(labels.uvMissingInline));
    const noUvCard = within(noUvPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    expect((noUvCard.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(true);

    // Problems drawer displays localized missing-UV warning
    fireEvent.click(ui.getByRole("button", { name: labels.problemsDrawer, exact: true }));
    const problemsDrawer = await ui.findByRole("region", { name: labels.problemsDrawer, exact: true });
    await waitFor(() => expect(problemsDrawer.textContent).toContain(labels.uvMissingProblemTitle));

    // 4. Presentation mode: Elbow auto-flows alongside material transition, Pipe toggles on valve trigger, NoUvPipe skips safely
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(countUvOverlays(elbowNode.id)).toBe(1));
    expect(countUvOverlays("pipe")).toBe(0);
    expect(countUvOverlays("no-uv-pipe")).toBe(0);

    // Trigger toggle ON -> Pipe overlay appears; trigger toggle OFF -> Pipe overlay disappears
    expect(runtime.triggerPresentationNode?.("pipe", 0)).toBe(true);
    await waitFor(() => expect(countUvOverlays("pipe")).toBe(1));
    expect(runtime.triggerPresentationNode?.("pipe", 0)).toBe(true);
    await waitFor(() => expect(countUvOverlays("pipe")).toBe(0));

    // Exit presentation mode -> all overlays removed cleanly
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(countUvOverlays()).toBe(0);
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchNodeTextureUvMotion(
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
  const sharedImage = { width: 16, height: 16 } as unknown as HTMLImageElement;
  const sharedMap = new Texture(sharedImage);
  sharedMap.wrapS = ClampToEdgeWrapping;
  sharedMap.wrapT = ClampToEdgeWrapping;
  sharedMap.repeat.set(2, 3);
  sharedMap.offset.set(0.2, 0.4);
  const sharedMaterial = new MeshStandardMaterial({ color: "#94a3b8", map: sharedMap });
  const plainMaterial = new MeshStandardMaterial({ color: "#cbd5e1" });

  const meshA = new Mesh(new BoxGeometry(2, 0.8, 0.8), sharedMaterial);
  meshA.name = "PipeAMesh";
  const meshB = new Mesh(new BoxGeometry(2, 0.8, 0.8), sharedMaterial);
  meshB.name = "PipeBMesh";
  const meshPlain = new Mesh(new BoxGeometry(2, 0.8, 0.8), plainMaterial);
  meshPlain.name = "PlainMesh";

  const editor = createEditor();
  editor.dispatch({ type: "import-glb", objectId: "pipe-a", name: "PipeA", asset: { id: "pipe-a-asset" } });
  editor.dispatch({ type: "import-glb", objectId: "pipe-b", name: "PipeB", asset: { id: "pipe-b-asset" } });
  editor.dispatch({ type: "import-glb", objectId: "plain-pipe", name: "PlainPipe", asset: { id: "plain-pipe-asset" } });

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async (asset) => {
        const model = new Group();
        if (asset.uri === "/pipe-a-asset.glb") {
          model.add(meshA);
        } else if (asset.uri === "/pipe-b-asset.glb") {
          model.add(meshB);
        } else {
          model.add(meshPlain);
        }
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      problemsDrawer: "Problem details",
      addUvMotion: "Add UV motion",
      addMaterialTransition: "Add material transition",
      uvSource: "Pattern source",
      uvPreset: "Pattern preset",
      uvTextureSlot: "Texture slot",
      uvRepeatAlong: "Repeat along flow",
      uvRepeatAcross: "Repeat across flow",
      uvColor: "Pattern color",
      uvOpacity: "Opacity",
      uvAction: "Playback action",
      trigger: "Trigger",
      triggerTarget: "Trigger object",
      textureMissingInline: "This object has no valid texture in the selected texture slot for UV motion. Assign a texture in the Material panel or switch to Built-in pattern preset.",
      textureMissingProblemTitle: "UV motion requires a target texture",
      textureMissingProblemSlotDetail: "Base color map",
      preview: "Preview",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      problemsDrawer: "问题详情",
      addUvMotion: "添加 UV 动效",
      addMaterialTransition: "添加材质过渡",
      uvSource: "图案来源",
      uvPreset: "内置图案",
      uvTextureSlot: "目标贴图槽",
      uvRepeatAlong: "流向平铺",
      uvRepeatAcross: "横向平铺",
      uvColor: "图案颜色",
      uvOpacity: "不透明度",
      uvAction: "控制动作",
      trigger: "触发方式",
      triggerTarget: "触发对象",
      textureMissingInline: "该对象在所选贴图槽上没有有效贴图，无法滚动自身贴图。请在材质面板挂载贴图或改用内置图案预设。",
      textureMissingProblemTitle: "UV 动效缺少目标贴图",
      textureMissingProblemSlotDetail: "基础色贴图槽",
      preview: "预览",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.("pipe-a")).toBe("ready"));
    const runtime = editor.getRuntime()!;

    // 1. Author PipeA UV motion and switch from preset -> node texture
    fireEvent.click(tree.getByRole("treeitem", { name: "PipeA" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    fireEvent.click(motion.getByRole("button", { name: labels.addUvMotion, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])).toHaveLength(1));
    const card = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);

    // Preset mode shows preset/opacity and hides textureSlot
    expect(card.getByRole("combobox", { name: labels.uvPreset, exact: true })).toBeTruthy();
    expect(card.getByRole("spinbutton", { name: labels.uvOpacity, exact: true })).toBeTruthy();
    expect(card.queryByRole("combobox", { name: labels.uvTextureSlot, exact: true })).toBeNull();

    // Switch to "texture": resets repeat defaults to 1x1, shows texture slot (map default), hides preset/color/opacity
    await selectOption(card.getByRole("combobox", { name: labels.uvSource, exact: true }), "texture");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])[0]).toMatchObject({
      kind: "uv-motion",
      source: "texture",
      textureSlot: "map",
      repeatAlong: 1,
      repeatAcross: 1
    }));
    expect(card.getByRole("combobox", { name: labels.uvTextureSlot, exact: true })).toBeTruthy();
    expect(card.queryByRole("combobox", { name: labels.uvPreset, exact: true })).toBeNull();
    expect(card.queryByRole("spinbutton", { name: labels.uvOpacity, exact: true })).toBeNull();
    expect(card.queryByLabelText(labels.uvColor)).toBeNull();

    // Verify texture slot switching (emissiveMap -> alphaMap -> map) and repeat multipliers
    await selectOption(card.getByRole("combobox", { name: labels.uvTextureSlot, exact: true }), "emissiveMap");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])[0]).toMatchObject({ textureSlot: "emissiveMap" }));
    await selectOption(card.getByRole("combobox", { name: labels.uvTextureSlot, exact: true }), "alphaMap");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])[0]).toMatchObject({ textureSlot: "alphaMap" }));
    await selectOption(card.getByRole("combobox", { name: labels.uvTextureSlot, exact: true }), "map");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])[0]).toMatchObject({ textureSlot: "map" }));

    const repeatAlongInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.uvRepeatAlong, exact: true });
    fireEvent.input(repeatAlongInput, { target: { value: "1.5" } });
    fireEvent.keyDown(repeatAlongInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])[0]).toMatchObject({ repeatAlong: 1.5 }));

    const repeatAcrossInput = card.getByRole<HTMLInputElement>("spinbutton", { name: labels.uvRepeatAcross, exact: true });
    fireEvent.input(repeatAcrossInput, { target: { value: "2" } });
    fireEvent.keyDown(repeatAcrossInput, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])[0]).toMatchObject({ repeatAcross: 2 }));

    await selectOption(card.getByRole("combobox", { name: labels.uvAction, exact: true }), "toggle");
    await selectOption(card.getByRole("combobox", { name: labels.trigger, exact: true }), "click");
    await selectOption(card.getByRole("combobox", { name: labels.triggerTarget, exact: true }), "pipe-b");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])[0]).toMatchObject({
      action: "toggle",
      trigger: { kind: "click", targetNodeId: "pipe-b" }
    }));

    // Edit preview clones PipeA's material + texture with repeat multipliers & RepeatWrapping, leaving PipeB untouched
    fireEvent.click(card.getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(meshA.material).not.toBe(sharedMaterial));
    const previewMatA = meshA.material as MeshStandardMaterial;
    expect(previewMatA.map).not.toBe(sharedMap);
    expect(previewMatA.map!.source).toBe(sharedMap.source);
    expect(previewMatA.map!.wrapS).toBe(RepeatWrapping);
    expect(previewMatA.map!.wrapT).toBe(RepeatWrapping);
    expect(previewMatA.map!.repeat.x).toBeCloseTo(3, 5);
    expect(previewMatA.map!.repeat.y).toBeCloseTo(6, 5);
    expect(meshB.material).toBe(sharedMaterial);
    expect(sharedMap.wrapS).toBe(ClampToEdgeWrapping);
    expect(sharedMap.repeat.x).toBe(2);
    expect(sharedMap.repeat.y).toBe(3);

    // Stop preview restores exact sharedMaterial reference
    fireEvent.click(card.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(meshA.material).toBe(sharedMaterial));

    // Add parallel scene-load color material transition on PipeA
    await addMotionFromPicker(motion, labels.addMaterialTransition, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["pipe-a"])).toHaveLength(2));
    const matCard = within(motionPanel.querySelector<HTMLElement>("[data-motion-index='1']")!);
    await selectOption(matCard.getByRole("combobox", { name: labels.trigger, exact: true }), "scene-load");

    // 2. PlainPipe (no map texture): switching to node texture saves cleanly, shows bilingual inline warning & Problems drawer entry
    fireEvent.click(tree.getByRole("treeitem", { name: "PlainPipe" }));
    const plainPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    fireEvent.click(within(plainPanel).getByRole("button", { name: labels.addUvMotion, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["plain-pipe"])).toHaveLength(1));
    const plainCard = within(plainPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    await selectOption(plainCard.getByRole("combobox", { name: labels.uvSource, exact: true }), "texture");
    await waitFor(() => expect(plainPanel.textContent).toContain(labels.textureMissingInline));
    expect((plainCard.getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(true);

    // Undo / redo preserves texture-missing config cleanly
    act(() => { expect(editor.undo().ok).toBe(true); });
    expect(getNodeMotions(editor.getSnapshot().nodes["plain-pipe"])[0]).toMatchObject({ source: "preset" });
    act(() => { expect(editor.redo().ok).toBe(true); });
    expect(getNodeMotions(editor.getSnapshot().nodes["plain-pipe"])[0]).toMatchObject({ source: "texture", textureSlot: "map" });

    fireEvent.click(ui.getByRole("button", { name: labels.problemsDrawer, exact: true }));
    const problemsDrawer = await ui.findByRole("region", { name: labels.problemsDrawer, exact: true });
    await waitFor(() => expect(problemsDrawer.textContent).toContain(labels.textureMissingProblemTitle));
    expect(problemsDrawer.textContent).toContain(labels.textureMissingProblemSlotDetail);

    // 3. Presentation mode: PipeA toggles ON -> scrolls alongside color transition, toggle OFF holds offset in place, toggle ON resumes, exit restores
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    expect(meshPlain.material).toBe(plainMaterial);
    expect(runtime.triggerPresentationNode?.("plain-pipe", 0)).toBe(false);

    expect(runtime.triggerPresentationNode?.("pipe-a", 0)).toBe(true);
    await waitFor(() => expect((meshA.material as MeshStandardMaterial).map).not.toBe(sharedMap));
    const presMapA = (meshA.material as MeshStandardMaterial).map!;
    await waitFor(() => expect(presMapA.offset.x).not.toBeCloseTo(0.2, 4));
    expect(meshB.material).toBe(sharedMaterial);
    expect(sharedMap.offset.x).toBe(0.2);

    // Toggle OFF: holds current offset without disappearing
    expect(runtime.triggerPresentationNode?.("pipe-a", 0)).toBe(true);
    const heldOffset = (meshA.material as MeshStandardMaterial).map!.offset.x;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect((meshA.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(heldOffset, 5);

    // Toggle ON: resumes scrolling from heldOffset
    expect(runtime.triggerPresentationNode?.("pipe-a", 0)).toBe(true);
    await waitFor(() => expect((meshA.material as MeshStandardMaterial).map!.offset.x).not.toBeCloseTo(heldOffset, 4));

    // Exit presentation mode -> full restoration with zero residue
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(meshA.material).toBe(sharedMaterial);
    expect(meshB.material).toBe(sharedMaterial);
    expect(meshPlain.material).toBe(plainMaterial);
    expect(sharedMap.offset.x).toBe(0.2);
    expect(sharedMap.wrapS).toBe(ClampToEdgeWrapping);
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchMaterialSlotUvMotion(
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
  const flangeImage = { width: 16, height: 16 } as unknown as HTMLImageElement;
  const flangeMap = new Texture(flangeImage);
  flangeMap.wrapS = ClampToEdgeWrapping;
  flangeMap.wrapT = ClampToEdgeWrapping;
  flangeMap.offset.set(0.2, 0.3);
  const hotImage = { width: 16, height: 16 } as unknown as HTMLImageElement;
  const hotMap = new Texture(hotImage);
  hotMap.wrapS = ClampToEdgeWrapping;
  hotMap.wrapT = ClampToEdgeWrapping;
  hotMap.repeat.set(2, 1);
  hotMap.offset.set(0.15, 0.25);

  const flangeMat = new MeshStandardMaterial({ color: "#64748b", map: flangeMap });
  const coldMat = new MeshStandardMaterial({ color: "#94a3b8" });
  const hotMat = new MeshStandardMaterial({ color: "#f97316", map: hotMap });
  const plainMat = new MeshStandardMaterial({ color: "#cbd5e1" });

  const createThreeSlotBoxGeometry = () => {
    const geometry = new BoxGeometry(3, 1, 1);
    geometry.clearGroups();
    geometry.addGroup(0, 12, 0);
    geometry.addGroup(12, 12, 1);
    geometry.addGroup(24, 12, 2);
    return geometry;
  };
  const createTwoSlotBoxGeometry = () => {
    const geometry = new BoxGeometry(3, 1, 1);
    geometry.clearGroups();
    geometry.addGroup(0, 18, 0);
    geometry.addGroup(18, 18, 1);
    return geometry;
  };

  const threeSlotManifest = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name: "PipeBody", mesh: 0 }],
          meshes: [{
            name: "DualPipeMesh",
            primitives: [
              { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
              { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 },
              { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 2 }
            ]
          }],
          materials: [{ name: "Flange" }, { name: "ColdPipe" }, { name: "HotPipe" }]
        }
      }
    }
  });
  const missingHotManifest = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name: "PipeBody", mesh: 0 }],
          meshes: [{
            name: "DualPipeMesh",
            primitives: [
              { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
              { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 }
            ]
          }],
          materials: [{ name: "Flange" }, { name: "ColdPipe" }]
        }
      }
    }
  });

  const editor = createEditor();
  editor.dispatch({
    type: "import-glb",
    objectId: "dual-pipe",
    name: "DualPipe",
    expandImportedTargets: true,
    asset: {
      id: "dual-pipe-asset",
      metadata: attachGlbImportManifestMetadata(undefined, threeSlotManifest)
    }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "plain-box",
    name: "PlainBox",
    asset: { id: "plain-box-asset" }
  });

  const pipeBodyNode = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "PipeBody")!;
  const initialSlots = getNodeAvailableMaterialSlots(editor.getSnapshot(), pipeBodyNode.id);
  const coldSlotKey = initialSlots.find((slot) => slot.label === "ColdPipe")!.slotKey;
  const hotSlotKey = initialSlots.find((slot) => slot.label === "HotPipe")!.slotKey;

  let assetVersion = 1;
  let currentPipeMesh: Mesh = new Mesh(createThreeSlotBoxGeometry(), [flangeMat, coldMat, hotMat]);
  currentPipeMesh.name = "PipeBody";
  const plainMesh = new Mesh(new BoxGeometry(1, 1, 1), plainMat);
  plainMesh.name = "PlainMesh";

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}-v${assetVersion}.glb` })),
    loader: {
      load: async (asset) => {
        const model = new Group();
        if (asset.uri.startsWith("/dual-pipe-asset-v")) {
          currentPipeMesh = assetVersion === 2
            ? new Mesh(createTwoSlotBoxGeometry(), [flangeMat, coldMat])
            : new Mesh(createThreeSlotBoxGeometry(), [flangeMat, coldMat, hotMat]);
          currentPipeMesh.name = "PipeBody";
          model.add(currentPipeMesh);
        } else {
          model.add(plainMesh);
        }
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      problemsDrawer: "Problem details",
      addUvMotion: "Add UV motion",
      uvSource: "Pattern source",
      uvMaterialSlot: "Target scope",
      uvPreset: "Pattern preset",
      uvDirection: "Flow direction",
      uvSpeed: "Flow speed (cycles/s)",
      trigger: "Trigger",
      triggerTarget: "Trigger object",
      allMeshesOption: "All meshes",
      slotUnresolvedInline: "The selected material slot could not be resolved in the current asset. Choose another scope or restore the asset.",
      slotUnresolvedProblemTitle: "UV motion material slot is unresolved",
      preview: "Preview",
      previewAll: "Preview all",
      stop: "Stop",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      problemsDrawer: "问题详情",
      addUvMotion: "添加 UV 动效",
      uvSource: "图案来源",
      uvMaterialSlot: "作用范围",
      uvPreset: "内置图案",
      uvDirection: "流动方向",
      uvSpeed: "流速 (周/秒)",
      trigger: "触发方式",
      triggerTarget: "触发对象",
      allMeshesOption: "全部网格",
      slotUnresolvedInline: "所选材质槽在当前资产中无法解析，播放时已安全跳过。请切换作用范围或修复资产。",
      slotUnresolvedProblemTitle: "UV 动效材质槽无法解析",
      preview: "预览",
      previewAll: "预览全部",
      stop: "停止",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示"
    };

  try {
    const ui = within(host);
    const getInspector = () => within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => {
      expect(editor.getRuntime()?.getNodeMotionPreviewState?.("dual-pipe")).toBe("ready");
      expect(editor.getRuntime()?.getNodeTarget(pipeBodyNode.id)).toBeTruthy();
    });
    const runtime = editor.getRuntime()!;

    const findUvOverlays = (targetNodeId?: string): Mesh[] => {
      const overlays: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
          if (!targetNodeId || obj.userData.nodeId === targetNodeId) {
            overlays.push(obj as Mesh);
          }
        }
      });
      return overlays;
    };

    // 1. Plain object without material slots hides the Target scope selector.
    fireEvent.click(tree.getByRole("treeitem", { name: "PlainBox" }));
    fireEvent.click(await getInspector().findByRole("tab", { name: labels.tab, exact: true }));
    const plainPanel = await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });
    fireEvent.click(within(plainPanel).getByRole("button", { name: labels.addUvMotion, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["plain-box"])).toHaveLength(1));
    const plainCard = within(plainPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    expect(plainCard.queryByRole("combobox", { name: labels.uvMaterialSlot, exact: true })).toBeNull();
    // Clean up PlainBox motion so it stays a clean trigger object.
    act(() => {
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "plain-box", motions: [] }).ok).toBe(true);
    });

    // 2. Model root DualPipe exposes Target scope defaulting to All meshes.
    fireEvent.click(tree.getByRole("treeitem", { name: "DualPipe" }));
    const rootPanel = await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });
    fireEvent.click(within(rootPanel).getByRole("button", { name: labels.addUvMotion, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes["dual-pipe"])).toHaveLength(1));
    const rootCard = within(rootPanel.querySelector<HTMLElement>("[data-motion-index='0']")!);
    const rootScopeTrigger = rootCard.getByRole("combobox", { name: labels.uvMaterialSlot, exact: true });
    expect(rootScopeTrigger.textContent).toContain(labels.allMeshesOption);
    act(() => {
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "dual-pipe", motions: [] }).ok).toBe(true);
    });

    // 3. Imported GLB child PipeBody: author ColdPipe (preset) + HotPipe (node texture) in parallel.
    await expandTreeRow(tree, "DualPipe");
    fireEvent.click(await tree.findByRole("treeitem", { name: "PipeBody" }));
    await waitFor(() => expect(editor.getSnapshot().selection.nodeId).toBe(pipeBodyNode.id));
    const motionPanel = await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    await addMotionFromPicker(motion, labels.addUvMotion, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])).toHaveLength(1));
    await addMotionFromPicker(motion, labels.addUvMotion, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])).toHaveLength(2));

    const currentMotionPanel = () => getInspector().getByRole("tabpanel", { name: labels.tab, exact: true });
    const cards = () => [...currentMotionPanel().querySelectorAll<HTMLElement>("[data-motion-index]")];
    await waitFor(() => expect(cards()).toHaveLength(2));
    const card0 = () => within(cards()[0]!);
    const card1 = () => within(cards()[1]!);

    // Card 0: ColdPipe preset arrows forward
    expect(card0().getByRole("combobox", { name: labels.uvMaterialSlot, exact: true }).textContent).toContain(labels.allMeshesOption);
    await selectOption(card0().getByRole("combobox", { name: labels.uvMaterialSlot, exact: true }), coldSlotKey);
    await selectOption(card0().getByRole("combobox", { name: labels.uvPreset, exact: true }), "arrows");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])[0]).toMatchObject({
      kind: "uv-motion",
      source: "preset",
      materialSlotKey: coldSlotKey,
      preset: "arrows",
      trigger: { kind: "scene-load" }
    }));

    // Card 1: HotPipe node-texture scrolling reverse (switching source preserves materialSlotKey)
    await selectOption(card1().getByRole("combobox", { name: labels.uvMaterialSlot, exact: true }), hotSlotKey);
    await selectOption(card1().getByRole("combobox", { name: labels.uvSource, exact: true }), "texture");
    await selectOption(card1().getByRole("combobox", { name: labels.uvDirection, exact: true }), "reverse");
    const card1Speed = card1().getByRole<HTMLInputElement>("spinbutton", { name: labels.uvSpeed, exact: true });
    fireEvent.input(card1Speed, { target: { value: "2" } });
    fireEvent.keyDown(card1Speed, { key: "Enter" });
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])[1]).toMatchObject({
      kind: "uv-motion",
      source: "texture",
      materialSlotKey: hotSlotKey,
      textureSlot: "map",
      direction: "reverse",
      speed: 2,
      trigger: { kind: "scene-load" }
    }));

    // Preview all runs ColdPipe preset + HotPipe texture simultaneously while Flange stays untouched!
    const previewAllButton = () => motion.getByRole<HTMLButtonElement>("button", { name: labels.previewAll, exact: true });
    await waitFor(() => expect(previewAllButton().disabled).toBe(false));
    fireEvent.click(previewAllButton());
    await waitFor(() => expect(findUvOverlays(pipeBodyNode.id)).toHaveLength(1));
    await waitFor(() => {
      const mats = currentPipeMesh.material as Material[];
      expect(mats[2]).not.toBe(hotMat);
    });
    const previewOverlay = findUvOverlays(pipeBodyNode.id)[0]!;
    expect(Array.isArray(previewOverlay.material)).toBe(true);
    const previewOverlayMats = previewOverlay.material as Material[];
    expect(previewOverlayMats[0]!.visible).toBe(false);
    expect(previewOverlayMats[1]!.visible).toBe(true);
    expect((previewOverlayMats[1] as ShaderMaterial).isShaderMaterial).toBe(true);
    expect(previewOverlayMats[2]!.visible).toBe(false);

    const previewMeshMats = currentPipeMesh.material as MeshStandardMaterial[];
    expect(previewMeshMats[0]!.map).toBe(flangeMap);
    expect(flangeMap.wrapS).toBe(ClampToEdgeWrapping);
    expect(flangeMap.offset.x).toBe(0.2);
    expect(previewMeshMats[1]!.map).toBeNull();
    expect(previewMeshMats[2]!.map).not.toBe(hotMap);
    const previewHotMap = previewMeshMats[2]!.map!;
    expect(previewHotMap).not.toBe(hotMap);
    expect(previewHotMap.wrapS).toBe(RepeatWrapping);
    expect(hotMap.wrapS).toBe(ClampToEdgeWrapping);
    expect(hotMap.offset.x).toBe(0.15);

    // Stop restores all materials and cleans overlays completely.
    fireEvent.click(motion.getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(findUvOverlays()).toHaveLength(0));
    expect(currentPipeMesh.material).toEqual([flangeMat, coldMat, hotMat]);

    // 4. Add Card 2 (All meshes preset stripes, click trigger) and test Presentation parallel + overlap handoff!
    await addMotionFromPicker(motion, labels.addUvMotion, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])).toHaveLength(3));
    const card2 = () => within(cards()[2]!);
    await selectOption(card2().getByRole("combobox", { name: labels.uvPreset, exact: true }), "stripes");
    await selectOption(card2().getByRole("combobox", { name: labels.trigger, exact: true }), "click");
    await selectOption(card2().getByRole("combobox", { name: labels.triggerTarget, exact: true }), "plain-box");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])[2]).toMatchObject({
      kind: "uv-motion",
      preset: "stripes",
      trigger: { kind: "click", targetNodeId: "plain-box" }
    }));
    expect((getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])[2] as { materialSlotKey?: string }).materialSlotKey).toBeUndefined();

    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));

    // On enter: ColdPipe (Card 0) + HotPipe (Card 1) run in parallel while Flange stays static.
    await waitFor(() => expect(findUvOverlays(pipeBodyNode.id)).toHaveLength(1));
    await waitFor(() => expect(((currentPipeMesh.material as MeshStandardMaterial[])[2])?.map).not.toBe(hotMap));
    expect((currentPipeMesh.material as MeshStandardMaterial[])[0]!.map).toBe(flangeMap);
    expect(flangeMap.offset.x).toBe(0.2);
    const presHotMap = (currentPipeMesh.material as MeshStandardMaterial[])[2]!.map!;
    await waitFor(() => expect(presHotMap.offset.x).not.toBeCloseTo(0.15, 4));
    expect(hotMap.offset.x).toBe(0.15);

    // Trigger Card 2 (All meshes) -> takes over conflicting scopes (evicts ColdPipe overlay & restores HotPipe material).
    expect(runtime.triggerPresentationNode?.(pipeBodyNode.id, 2)).toBe(true);
    await waitFor(() => {
      const overlays = findUvOverlays(pipeBodyNode.id);
      expect(overlays).toHaveLength(1);
      expect(Array.isArray(overlays[0]!.material)).toBe(false);
    });
    expect(currentPipeMesh.material).toEqual([flangeMat, coldMat, hotMat]);

    // Trigger Card 0 (ColdPipe) -> takes over conflicting All-meshes overlay with scoped ColdPipe overlay.
    expect(runtime.triggerPresentationNode?.(pipeBodyNode.id, 0)).toBe(true);
    await waitFor(() => {
      const overlays = findUvOverlays(pipeBodyNode.id);
      expect(overlays).toHaveLength(1);
      expect(Array.isArray(overlays[0]!.material)).toBe(true);
      const mats = overlays[0]!.material as Material[];
      expect(mats[0]!.visible).toBe(false);
      expect(mats[1]!.visible).toBe(true);
      expect(mats[2]!.visible).toBe(false);
    });

    // Exit presentation mode -> restores clean edit materials & 0 overlays.
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(findUvOverlays()).toHaveLength(0);
    expect(currentPipeMesh.material).toEqual([flangeMat, coldMat, hotMat]);

    // Re-open Motion tab if the inspector remounted after exiting presentation mode.
    await waitFor(() => expect(ui.getByRole("complementary", { name: labels.inspector, exact: true })).toBeTruthy());
    fireEvent.click(await getInspector().findByRole("tab", { name: labels.tab, exact: true }));
    await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });

    // 5. Reimport GLB dropping HotPipe -> preserves saved selection, shows bilingual inline & Problems diagnostics, safe skip, .ek3d round-trip, and recovery!
    assetVersion = 2;
    const brokenRemap = planGlbImportRemap({
      ownerObjectId: "dual-pipe",
      currentTargets: Object.values(editor.getSnapshot().nodes).filter(
        (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "dual-pipe"
      ),
      replacementManifest: missingHotManifest
    });
    act(() => {
      expect(editor.dispatch({
        type: "reimport-glb",
        ownerObjectId: "dual-pipe",
        assetId: "dual-pipe-asset",
        manifest: missingHotManifest,
        remap: brokenRemap
      }).ok).toBe(true);
    });

    // Card 1 retains saved hotSlotKey, displays localized inline warning, disables Card 1 Preview while Card 0 stays enabled.
    await waitFor(() => expect(cards()[1]!.textContent).toContain(labels.slotUnresolvedInline));
    expect((getNodeMotions(editor.getSnapshot().nodes[pipeBodyNode.id])[1] as { materialSlotKey?: string }).materialSlotKey).toBe(hotSlotKey);
    expect(card1().getByRole("combobox", { name: labels.uvMaterialSlot, exact: true }).textContent).toContain(hotSlotKey);
    expect((card1().getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(true);
    expect((card0().getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(false);

    // Problems drawer displays localized unresolved slot diagnostic.
    fireEvent.click(ui.getByRole("button", { name: labels.problemsDrawer, exact: true }));
    const problemsDrawer = await ui.findByRole("region", { name: labels.problemsDrawer, exact: true });
    await waitFor(() => expect(problemsDrawer.textContent).toContain(labels.slotUnresolvedProblemTitle));

    // .ek3d package export/import round-trip preserves saved unresolved materialSlotKey without runtime leakage.
    const serialized = editor.serialize();
    expect(JSON.stringify(serialized)).not.toContain("runtimeMotionEffect");
    const packageSource = new Uint8Array([103, 108, 84, 70]);
    const packager = createEditor();
    packager.restore(serialized);
    packager.registerAsset({ id: "dual-pipe-asset", kind: "glb", source: packageSource, metadata: editor.getSnapshot().assets["dual-pipe-asset"]?.metadata });
    packager.registerAsset({ id: "plain-box-asset", kind: "glb", source: packageSource });
    const exported = packager.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getNodeMotions(reopened.getSnapshot().nodes[pipeBodyNode.id])).toHaveLength(3);
    expect((getNodeMotions(reopened.getSnapshot().nodes[pipeBodyNode.id])[1] as { materialSlotKey?: string }).materialSlotKey).toBe(hotSlotKey);
    packager.dispose();
    reopened.dispose();

    // Presentation safely skips unresolved Card 1 while Card 0 still flows on ColdPipe.
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(findUvOverlays(pipeBodyNode.id)).toHaveLength(1));
    expect(runtime.triggerPresentationNode?.(pipeBodyNode.id, 1)).toBe(false);
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    await waitFor(() => expect(ui.getByRole("complementary", { name: labels.inspector, exact: true })).toBeTruthy());
    fireEvent.click(await getInspector().findByRole("tab", { name: labels.tab, exact: true }));
    await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });

    // Repair asset restoring HotPipe -> warning clears & Card 1 Preview recovers!
    assetVersion = 3;
    const repairRemap = planGlbImportRemap({
      ownerObjectId: "dual-pipe",
      currentTargets: Object.values(editor.getSnapshot().nodes).filter(
        (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "dual-pipe"
      ),
      replacementManifest: threeSlotManifest
    });
    act(() => {
      expect(editor.dispatch({
        type: "reimport-glb",
        ownerObjectId: "dual-pipe",
        assetId: "dual-pipe-asset",
        manifest: threeSlotManifest,
        remap: repairRemap
      }).ok).toBe(true);
    });

    await waitFor(() => expect(cards()[1]!.textContent).not.toContain(labels.slotUnresolvedInline));
    await waitFor(() => expect((card1().getByRole("button", { name: labels.preview, exact: true }) as HTMLButtonElement).disabled).toBe(false));
    if (!ui.queryByRole("region", { name: labels.problemsDrawer, exact: true })) {
      fireEvent.click(ui.getByRole("button", { name: labels.problemsDrawer, exact: true }));
    }
    const repairedProblemsDrawer = await ui.findByRole("region", { name: labels.problemsDrawer, exact: true });
    await waitFor(() => expect(repairedProblemsDrawer.textContent).not.toContain(labels.slotUnresolvedProblemTitle));
  } finally {
    view.unmount();
    editor.dispose();
    flangeMat.dispose();
    coldMat.dispose();
    hotMat.dispose();
    plainMat.dispose();
    flangeMap.dispose();
    hotMap.dispose();
    host.remove();
  }
}

export async function verifyWorkbenchUvRealtimeDataMapping(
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
  let telemetry = { flowRate: 25, temperature: 30 };
  const executor: DataRequestExecutor = async (request) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(
      new URL(request.url).pathname === "/devices"
        ? [{ deviceId: "pipe-rt-01", deviceName: "UV Pipe" }]
        : [{
          deviceId: "pipe-rt-01",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [
            { key: "flowRate", desc: "Flow rate", valueType: "number", value: telemetry.flowRate, unit: "m3/h" },
            { key: "temperature", desc: "Temperature", valueType: "number", value: telemetry.temperature, unit: "C" }
          ]
        }]
    )
  });

  const editor = createEditor({ executor });
  editor.dispatch({
    type: "import-glb",
    objectId: "pipe",
    name: "Pipe",
    asset: { id: "pipe-rt-asset" }
  });

  const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
    id: "conn-uv-rt",
    name: "Pipe RT API",
    baseUrl: "https://pipe-rt.example.com",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5000,
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/pipe-rt", parameters: [] }
    }
  });
  expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
  const bindCmd = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "pipe",
    connectionId: "conn-uv-rt",
    deviceId: "pipe-rt-01"
  });
  expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

  const pipeMap = new Texture();
  pipeMap.wrapS = ClampToEdgeWrapping;
  pipeMap.wrapT = ClampToEdgeWrapping;
  pipeMap.offset.set(0.2, 0.1);
  pipeMap.repeat.set(1, 1);
  const pipeMat = new MeshStandardMaterial({ color: 0x3b82f6, map: pipeMap });
  let pipeMesh!: Mesh;

  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        pipeMesh = new Mesh(new BoxGeometry(3, 0.8, 0.8), pipeMat);
        pipeMesh.name = "PipeBody";
        model.add(pipeMesh);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return {
        domElement: canvas,
        setSize() {}, render() {}, dispose() {}
      };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      addFlowIndicator: "Add flow indicator",
      addUvMotion: "Add UV motion",
      addDataMapping: "Add real-time mapping",
      uvSource: "Pattern source",
      uvPreset: "Pattern preset",
      dataMappingProperty: "Target property",
      dataProperty: "Device field",
      flowMotion: "Target flow motion",
      inputMin: "Input min",
      inputMax: "Input max",
      outputMin: "Output min",
      outputMax: "Output max",
      rule1Value: "Rule 1 value",
      preview: "Preview",
      remove: "Remove",
      enterPresentation: "Presentation mode",
      exitPresentation: "Exit presentation",
      flowMissing: "The referenced flow motion is missing. Add a flow indicator or UV motion on this object or choose another one.",
      flowColorTextureOnly: "Flow color mapping only applies to flow indicators and built-in pattern preset UV motions. Color overrides are ignored in Node texture mode to keep material color control clean.",
      uv1Option: "UV motion (uv-1)",
      flow1Option: "Flow indicator (flow-1)"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      addFlowIndicator: "添加流向指示",
      addUvMotion: "添加 UV 动效",
      addDataMapping: "添加实时映射",
      uvSource: "图案来源",
      uvPreset: "内置图案",
      dataMappingProperty: "目标属性",
      dataProperty: "设备字段",
      flowMotion: "目标流向动效",
      inputMin: "输入最小值",
      inputMax: "输入最大值",
      outputMin: "输出最小值",
      outputMax: "输出最大值",
      rule1Value: "规则 1 阈值",
      preview: "预览",
      remove: "移除",
      enterPresentation: "展示模式",
      exitPresentation: "退出展示",
      flowMissing: "引用的流向动效缺失，请先为该对象添加流向指示或 UV 动效，或重新选择目标。",
      flowColorTextureOnly: "流向颜色映射仅适用于流向指示与「内置图案预设」模式的 UV 动效。目标处于「节点自身贴图」模式时将忽略颜色覆盖，以保持原材质颜色控制权纯净。",
      uv1Option: "UV 动效 (uv-1)",
      flow1Option: "流向指示 (flow-1)"
    };

  try {
    const ui = within(host);
    const runtime = editor.getRuntime()!;
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(runtime.getNodeMotionPreviewState?.("pipe")).toBe("ready"));
    fireEvent.click(tree.getByRole("treeitem", { name: "Pipe" }));
    const getInspector = () => within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    fireEvent.click(await getInspector().findByRole("tab", { name: labels.tab, exact: true }));
    await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });
    const getMotionPanel = () => getInspector().getByRole("tabpanel", { name: labels.tab, exact: true });
    const getCards = () => [...getMotionPanel().querySelectorAll<HTMLElement>("[data-motion-index]")];

    const findUvOverlays = () => {
      const overlays: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
          overlays.push(obj as Mesh);
        }
      });
      return overlays;
    };

    // 1. Add a flow-indicator (flow-1), preset UV motion (uv-1), and texture UV motion (uv-2) on the same pipe
    const motionButtons = within(getMotionPanel());
    await addMotionFromPicker(motionButtons, labels.addFlowIndicator, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(1));
    await addMotionFromPicker(motionButtons, labels.addUvMotion, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(2));
    await addMotionFromPicker(motionButtons, labels.addUvMotion, locale);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(3));
    await waitFor(() => expect(getCards()).toHaveLength(3));

    await selectOption(within(getCards()[1]!).getByRole("combobox", { name: labels.uvPreset, exact: true }), "arrows");
    await selectOption(within(getCards()[2]!).getByRole("combobox", { name: labels.uvSource, exact: true }), "texture");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[1]).toMatchObject({ id: "uv-1", kind: "uv-motion", source: "preset", preset: "arrows" }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[2]).toMatchObject({ id: "uv-2", kind: "uv-motion", source: "texture" }));

    // 2. Add flow-speed mapping: target selector lists flow-1, uv-1, AND uv-2; select uv-1 and configure [-100..100] -> [-4..4]
    await addMotionFromPicker(motionButtons, labels.addDataMapping, locale);
    await waitFor(() => expect(getCards()).toHaveLength(4));
    const speedCard = () => within(getCards()[3]!);
    await selectOption(speedCard().getByRole("combobox", { name: labels.dataMappingProperty, exact: true }), "flow-speed");
    await selectOption(await speedCard().findByRole("combobox", { name: labels.dataProperty, exact: true }), "flowRate");
    await selectOption(speedCard().getByRole("combobox", { name: labels.flowMotion, exact: true }), "uv-1");
    expect(speedCard().getByRole("combobox", { name: labels.flowMotion, exact: true }).textContent).toContain(labels.uv1Option);

    const setSpin = (input: HTMLInputElement, value: string) => {
      fireEvent.input(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter" });
    };
    setSpin(speedCard().getByRole<HTMLInputElement>("spinbutton", { name: labels.inputMin, exact: true }), "-100");
    setSpin(speedCard().getByRole<HTMLInputElement>("spinbutton", { name: labels.outputMin, exact: true }), "-4");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[3]).toMatchObject({
      kind: "data-mapping",
      property: "flow-speed",
      flowMotionId: "uv-1",
      inputMin: -100,
      inputMax: 100,
      outputMin: -4,
      outputMax: 4
    }));

    // 3. Add flow-color mapping targeting uv-1 with temperature >= 80 -> #ef4444
    await addMotionFromPicker(motionButtons, labels.addDataMapping, locale);
    await waitFor(() => expect(getCards()).toHaveLength(5));
    const colorCard = () => within(getCards()[4]!);
    await selectOption(colorCard().getByRole("combobox", { name: labels.dataMappingProperty, exact: true }), "flow-color");
    await selectOption(await colorCard().findByRole("combobox", { name: labels.dataProperty, exact: true }), "temperature");
    await selectOption(colorCard().getByRole("combobox", { name: labels.flowMotion, exact: true }), "uv-1");
    setSpin(colorCard().getByRole<HTMLInputElement>("spinbutton", { name: labels.rule1Value, exact: true }), "80");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)[4]).toMatchObject({
      kind: "data-mapping",
      property: "flow-color",
      propertyKey: "temperature",
      flowMotionId: "uv-1",
      colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
    }));
    expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);

    // Remove unused uv-2 so uv-1 has exclusive whole-node UV scope during presentation verification
    fireEvent.click(within(getCards()[2]!).getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(4));

    // 4. .ek3d export/import round-trip preserves flowMotionId bindings losslessly with zero runtime leakage
    const serialized = editor.serialize();
    expect(JSON.stringify(serialized)).not.toContain("runtimeMotionEffect");
    const packager = createEditor();
    packager.restore(serialized);
    packager.registerAsset({ id: "pipe-rt-asset", kind: "glb", source: new Uint8Array([103, 108, 84, 70]) });
    const exported = packager.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getNodeMotions(reopened.getSnapshot().nodes.pipe)[2]).toMatchObject({ property: "flow-speed", flowMotionId: "uv-1" });
    expect(getNodeMotions(reopened.getSnapshot().nodes.pipe)[3]).toMatchObject({ property: "flow-color", flowMotionId: "uv-1" });
    packager.dispose();
    reopened.dispose();

    // 5. Presentation mode: verify positive speed, zero freeze (visible!), negative reversal + arrow flip, and alarm color rule
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect(findUvOverlays()).toHaveLength(1));

    const overlay = findUvOverlays()[0]!;
    const uvMat = overlay.material as { uniforms: Record<string, { value: unknown }> };
    const readHex = () => (uvMat.uniforms.uColor!.value as { getHexString(): string }).getHexString();
    const readPhase = () => uvMat.uniforms.uPhase!.value as number;

    // Positive speed (+1.0) & base color (#38bdf8)
    await waitFor(() => expect(readHex()).toBe("38bdf8"));
    expect(uvMat.uniforms.uFlowDir!.value).toBe(1);
    const phasePos0 = readPhase();
    await waitFor(() => expect(readPhase()).not.toBeCloseTo(phasePos0, 4));

    // Zero speed (0) -> freezes phase in place while keeping overlay visible
    telemetry = { flowRate: 0, temperature: 30 };
    await act(async () => {
      await editor.getDataService!().refreshDeviceRealtime("conn-uv-rt");
    });
    const phaseZero = readPhase();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(overlay.visible).toBe(true);
    expect(readPhase()).toBeCloseTo(phaseZero, 4);

    // Negative speed (-2.0) + alarm temperature (90 -> #ef4444) -> flips uFlowDir to -1 & updates color
    telemetry = { flowRate: -50, temperature: 90 };
    await act(async () => {
      await editor.getDataService!().refreshDeviceRealtime("conn-uv-rt");
    });
    await waitFor(() => expect(uvMat.uniforms.uFlowDir!.value).toBe(-1));
    await waitFor(() => expect(readHex()).toBe("ef4444"));
    const phaseNeg0 = readPhase();
    await waitFor(() => {
      const backwardDelta = (phaseNeg0 - readPhase() + 1) % 1;
      expect(backwardDelta).toBeGreaterThan(0.01);
      expect(backwardDelta).toBeLessThan(0.5);
    });

    // Clear alarm -> restores base color (#38bdf8)
    telemetry = { flowRate: -50, temperature: 25 };
    await act(async () => {
      await editor.getDataService!().refreshDeviceRealtime("conn-uv-rt");
    });
    await waitFor(() => expect(readHex()).toBe("38bdf8"));

    // Exit presentation mode -> restores clean edit state
    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(findUvOverlays()).toHaveLength(0);

    // 6. Switch uv-1 to "texture" mode -> flow-color card displays localized applicability notice & disables Preview,
    //    and runtime ignores flow-color to keep authored material color clean while flow-speed drives texture offset!
    fireEvent.click(await getInspector().findByRole("tab", { name: labels.tab, exact: true }));
    await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });
    await waitFor(() => expect(getCards()).toHaveLength(4));
    await selectOption(within(getCards()[1]!).getByRole("combobox", { name: labels.uvSource, exact: true }), "texture");
    await waitFor(() => expect(getCards()[3]!.textContent).toContain(labels.flowColorTextureOnly));
    expect(within(getCards()[3]!).getByRole<HTMLButtonElement>("button", { name: labels.preview, exact: true }).disabled).toBe(true);
    expect(within(getCards()[2]!).getByRole<HTMLButtonElement>("button", { name: labels.preview, exact: true }).disabled).toBe(false);

    telemetry = { flowRate: -50, temperature: 95 };
    fireEvent.click(ui.getByRole("button", { name: labels.enterPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(true));
    await waitFor(() => expect((pipeMesh.material as MeshStandardMaterial).map).not.toBe(pipeMap));
    const activeTexMat = pipeMesh.material as MeshStandardMaterial;
    expect(activeTexMat.color.getHexString()).toBe("3b82f6"); // authored color untouched despite temperature=95 alarm!
    const offNeg0 = activeTexMat.map!.offset.x;
    await waitFor(() => {
      // Negative speed scrolls reverse (+U offset)
      const forwardOffsetDelta = (activeTexMat.map!.offset.x - offNeg0 + 1) % 1;
      expect(forwardOffsetDelta).toBeGreaterThan(0.01);
      expect(forwardOffsetDelta).toBeLessThan(0.5);
    });
    expect(activeTexMat.color.getHexString()).toBe("3b82f6");

    fireEvent.click(ui.getByRole("button", { name: labels.exitPresentation, exact: true }));
    await waitFor(() => expect(runtime.isPresentationMode?.()).toBe(false));
    expect(pipeMesh.material).toBe(pipeMat);
    expect(pipeMap.offset.x).toBe(0.2);

    // 7. Removing uv-1 surfaces localized flow-missing warning on flow mappings targeting uv-1
    fireEvent.click(await getInspector().findByRole("tab", { name: labels.tab, exact: true }));
    await getInspector().findByRole("tabpanel", { name: labels.tab, exact: true });
    await waitFor(() => expect(getCards()).toHaveLength(4));
    fireEvent.click(within(getCards()[1]!).getByRole("button", { name: labels.remove, exact: true }));
    await waitFor(() => expect(getCards()).toHaveLength(3));
    await waitFor(() => expect(getCards()[1]!.textContent).toContain(labels.flowMissing));
    await waitFor(() => expect(getCards()[2]!.textContent).toContain(labels.flowMissing));
  } finally {
    view.unmount();
    editor.dispose();
    pipeMat.dispose();
    pipeMap.dispose();
    host.remove();
  }
}

async function addMotionFromPicker(
  motionScope: ReturnType<typeof within>,
  addLabel: string,
  locale: SupportedLocale
): Promise<void> {
  const inlineButton = motionScope.queryByRole("button", { name: addLabel, exact: true });
  if (inlineButton) {
    fireEvent.click(inlineButton);
    return;
  }
  const addTrigger = motionScope.getByRole("button", {
    name: locale === "en" ? "Add motion" : "添加动效",
    exact: true
  });
  fireEvent.click(addTrigger);
  const optionButton = await waitFor(() => {
    const popover = document.querySelector<HTMLElement>(".ek-motion-picker-popover");
    expect(popover).toBeTruthy();
    return within(popover!).getByRole("button", { name: addLabel, exact: true });
  });
  fireEvent.click(optionButton);
}

export async function verifyWorkbenchNodeMotionPicker(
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
    objectId: "fan",
    name: "Fan",
    expandImportedTargets: true,
    asset: { id: "fan-asset", metadata: glbMetadata(["Blade"]) }
  });
  const bladeId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Blade")!.id;
  const host = document.createElement("div");
  document.body.append(host);
  const view = mountWorkbench({
    editor,
    resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
    loader: {
      load: async () => {
        const model = new Group();
        const blade = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
        blade.name = "Blade";
        model.add(blade);
        return model;
      }
    },
    rendererFactory: (container) => {
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      const canvas = container.ownerDocument.createElement("canvas");
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
    },
    defaultLocale: locale
  }, host);

  const labels = locale === "en"
    ? {
      inspector: "Scene inspector",
      tab: "Motion",
      search: "Search motions",
      allCategory: /^All\b/,
      visualFxCategory: /^Visual FX\b/,
      resetFilters: "Show all motions",
      addMotion: "Add motion",
      addSpin: "Add continuous spin",
      addUv: "Add UV motion",
      kind: "Motion type",
      preview: "Preview",
      stop: "Stop",
      collapse: "Collapse motion settings",
      expand: "Expand motion settings",
      waterKeyword: "water",
      noMatchQuery: "zzzz-no-match"
    }
    : {
      inspector: "场景检查器",
      tab: "动效",
      search: "搜索动效",
      allCategory: /^全部/,
      visualFxCategory: /^外观与特效/,
      resetFilters: "查看全部动效",
      addMotion: "添加动效",
      addSpin: "添加持续自转",
      addUv: "添加 UV 动效",
      kind: "动效类型",
      preview: "预览",
      stop: "停止",
      collapse: "收起动效参数",
      expand: "展开动效参数",
      waterKeyword: "水流",
      noMatchQuery: "不存在的动效关键字"
    };

  try {
    const ui = within(host);
    const inspector = within(ui.getByRole("complementary", { name: labels.inspector, exact: true }));
    const tree = within(ui.getByRole("tree"));
    await waitFor(() => expect(editor.getRuntime()?.getNodeMotionPreviewState?.(bladeId)).toBe("ready"));
    await expandTreeRow(tree, "Fan");
    fireEvent.click(await tree.findByRole("treeitem", { name: "Blade" }));
    fireEvent.click(await inspector.findByRole("tab", { name: labels.tab, exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: labels.tab, exact: true });
    const motion = within(motionPanel);

    // 1. Empty state displays inline visual gallery with animated SVG previews for every available motion card.
    const initialCards = motionPanel.querySelectorAll<HTMLButtonElement>(".ek-motion-card[data-motion-kind]");
    expect(initialCards.length).toBeGreaterThanOrEqual(15);
    for (const card of initialCards) {
      const kind = card.getAttribute("data-motion-kind");
      expect(card.querySelector(`[data-motion-preview="${kind}"] svg`)).toBeTruthy();
      expect(card.querySelector(".ek-motion-card__desc")?.textContent?.trim().length).toBeGreaterThan(4);
    }

    // 2. Category tab filters down to Visual FX and All restores the full catalog.
    fireEvent.click(motion.getByRole("tab", { name: labels.visualFxCategory }));
    await waitFor(() => {
      const visibleKinds = [...motionPanel.querySelectorAll(".ek-motion-card[data-motion-kind]")]
        .map((el) => el.getAttribute("data-motion-kind"));
      expect(visibleKinds).toContain("uv-motion");
      expect(visibleKinds).not.toContain("continuous-spin");
    });
    fireEvent.click(motion.getByRole("tab", { name: labels.allCategory }));
    await waitFor(() => {
      expect(motionPanel.querySelectorAll(".ek-motion-card[data-motion-kind]").length).toBe(initialCards.length);
    });

    // 3. Search matches scenario keywords and shows reset action on zero matches.
    const searchInput = motion.getByRole<HTMLInputElement>("searchbox", { name: labels.search, exact: true });
    fireEvent.input(searchInput, { target: { value: labels.waterKeyword } });
    fireEvent.change(searchInput, { target: { value: labels.waterKeyword } });
    await waitFor(() => {
      const visibleKinds = [...motionPanel.querySelectorAll(".ek-motion-card[data-motion-kind]")]
        .map((el) => el.getAttribute("data-motion-kind"));
      expect(visibleKinds).toContain("uv-motion");
      expect(visibleKinds).not.toContain("continuous-spin");
    });
    fireEvent.input(searchInput, { target: { value: labels.noMatchQuery } });
    fireEvent.change(searchInput, { target: { value: labels.noMatchQuery } });
    fireEvent.click(await motion.findByRole("button", { name: labels.resetFilters, exact: true }));
    await waitFor(() => {
      expect(motionPanel.querySelectorAll(".ek-motion-card[data-motion-kind]").length).toBe(initialCards.length);
    });

    // 4. Pick first motion from inline gallery -> card renders animated badge preview + Add motion popover trigger.
    fireEvent.click(motion.getByRole("button", { name: labels.addSpin, exact: true }));
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])).toHaveLength(1));
    expect(motionPanel.querySelector('[data-motion-index="0"] [data-motion-preview="continuous-spin"] svg')).toBeTruthy();
    const addTrigger = motion.getByRole<HTMLButtonElement>("button", { name: labels.addMotion, exact: true });
    expect(addTrigger.disabled).toBe(false);

    // 5. Open Add motion popover and add a second motion with animated preview.
    fireEvent.click(addTrigger);
    const uvCard = await within(document.body).findByRole("button", { name: labels.addUv, exact: true });
    expect(uvCard.querySelector('[data-motion-preview="uv-motion"] svg')).toBeTruthy();
    fireEvent.click(uvCard);
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])).toHaveLength(2));

    // 6. Multi-motion cards support collapse and expand.
    const firstCard = () => motionPanel.querySelector<HTMLElement>('[data-motion-index="0"]')!;
    fireEvent.click(within(firstCard()).getByRole("button", { name: labels.collapse, exact: true }));
    await waitFor(() => expect(within(firstCard()).queryByRole("combobox", { name: labels.kind, exact: true })).toBeNull());
    fireEvent.click(within(firstCard()).getByRole("button", { name: labels.expand, exact: true }));
    const kindTrigger = await within(firstCard()).findByRole("combobox", { name: labels.kind, exact: true });
    expect(kindTrigger.querySelector('[data-motion-preview="continuous-spin"] svg')).toBeTruthy();

    // 7. Visual Motion type picker switches type and updates preview badge cleanly.
    await selectOption(kindTrigger, "scan-light");
    await waitFor(() => expect(getNodeMotions(editor.getSnapshot().nodes[bladeId])[0]?.kind).toBe("scan-light"));
    expect(firstCard().querySelector('[data-motion-preview="scan-light"] svg')).toBeTruthy();

    // 8. Preview locks Add motion trigger and Motion type combobox; Stop unlocks them.
    fireEvent.click(within(firstCard()).getByRole("button", { name: labels.preview, exact: true }));
    await waitFor(() => expect(within(firstCard()).getByRole("button", { name: labels.stop, exact: true })).toBeTruthy());
    expect(motion.getByRole<HTMLButtonElement>("button", { name: labels.addMotion, exact: true }).disabled).toBe(true);
    expect(within(firstCard()).getByRole<HTMLButtonElement>("combobox", { name: labels.kind, exact: true }).disabled).toBe(true);
    fireEvent.click(within(firstCard()).getByRole("button", { name: labels.stop, exact: true }));
    await waitFor(() => expect(motion.getByRole<HTMLButtonElement>("button", { name: labels.addMotion, exact: true }).disabled).toBe(false));
  } finally {
    view.unmount();
    editor.dispose();
    host.remove();
  }
}

async function expandTreeRow(tree: ReturnType<typeof within>, label: string): Promise<void> {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const toggle = tree.queryByRole("button", { name: new RegExp(`^(Expand|展开) ${escaped}$`) });
  if (toggle) {
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"));
  }
}
