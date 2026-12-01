import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from "three";
import { expect } from "vitest";
import {
  AssetResolverBridge,
  createEditor,
  getSceneTimelines,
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
      trackObject: "Track object",
      trackProperty: "Track property",
      addTrack: "Add track",
      addKeyframe: "Add keyframe",
      deleteKeyframe: "Delete keyframe",
      playhead: "Playhead",
      stopPreview: "Stop preview",
      kfTime: "Keyframe time (s)",
      kfAxisX: "Keyframe X",
      kfAxisY: "Keyframe Y",
      kfColor: "Keyframe color",
      kfOpacity: "Keyframe opacity"
    }
    : {
      toggleTimeline: "时间轴",
      panel: "时间轴",
      createTimeline: "新建时间轴",
      trackObject: "轨道对象",
      trackProperty: "轨道属性",
      addTrack: "添加轨道",
      addKeyframe: "添加关键帧",
      deleteKeyframe: "删除关键帧",
      playhead: "播放头",
      stopPreview: "停止预览",
      kfTime: "关键帧时刻 (秒)",
      kfAxisX: "关键帧 X",
      kfAxisY: "关键帧 Y",
      kfColor: "关键帧颜色",
      kfOpacity: "关键帧透明度"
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

    const trackNodeSelect = () => timeline.getByRole<HTMLElement>("combobox", { name: labels.trackObject, exact: true });
    const trackPropSelect = () => timeline.getByRole<HTMLElement>("combobox", { name: labels.trackProperty, exact: true });
    const addTrackBtn = () => timeline.getByRole<HTMLButtonElement>("button", { name: labels.addTrack, exact: true });

    // Add Door tracks: position, rotation, scale
    await selectOption(trackNodeSelect(), "door");
    await selectOption(trackPropSelect(), "position");
    fireEvent.click(addTrackBtn());
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(1));

    await selectOption(trackPropSelect(), "rotation");
    fireEvent.click(addTrackBtn());
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(2));

    await selectOption(trackPropSelect(), "scale");
    fireEvent.click(addTrackBtn());
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(3));

    // Add Lamp tracks: color, opacity
    await selectOption(trackNodeSelect(), "lamp");
    await selectOption(trackPropSelect(), "color");
    fireEvent.click(addTrackBtn());
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(4));

    await selectOption(trackPropSelect(), "opacity");
    fireEvent.click(addTrackBtn());
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks).toHaveLength(5));

    const playhead = () => timeline.getByRole<HTMLInputElement>("slider", { name: labels.playhead, exact: true });
    const addKfButtons = () => timeline.getAllByRole<HTMLButtonElement>("button", { name: labels.addKeyframe, exact: true });

    // Add t=0 keyframes for all 5 tracks.
    fireEvent.input(playhead(), { target: { value: "0" } });
    fireEvent.change(playhead(), { target: { value: "0" } });
    for (let i = 0; i < 5; i += 1) {
      fireEvent.click(addKfButtons()[i]!);
    }
    await waitFor(() => expect(
      getSceneTimelines(editor.getSnapshot())[0]!.tracks.every((t) => t.keyframes.length === 1)
    ).toBe(true));

    // Move playhead to t=2 and add & edit t=2 keyframes for all 5 tracks.
    fireEvent.input(playhead(), { target: { value: "2" } });
    fireEvent.change(playhead(), { target: { value: "2" } });

    // Track 0: Door position X -> 4
    fireEvent.click(addKfButtons()[0]!);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[0]!.keyframes).toHaveLength(2));
    const axisX = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfAxisX, exact: true });
    fireEvent.input(axisX, { target: { value: "4" } });
    fireEvent.keyDown(axisX, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[0]!.keyframes[1]!.value).toEqual([4, 0, 0]));

    // Track 1: Door rotation Y -> 90
    fireEvent.click(addKfButtons()[1]!);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[1]!.keyframes).toHaveLength(2));
    const axisY = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfAxisY, exact: true });
    fireEvent.input(axisY, { target: { value: "90" } });
    fireEvent.keyDown(axisY, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[1]!.keyframes[1]!.value).toEqual([0, 90, 0]));

    // Track 2: Door scale X -> 3
    fireEvent.click(addKfButtons()[2]!);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[2]!.keyframes).toHaveLength(2));
    const scaleX = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfAxisX, exact: true });
    fireEvent.input(scaleX, { target: { value: "3" } });
    fireEvent.keyDown(scaleX, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[2]!.keyframes[1]!.value).toEqual([3, 1, 1]));

    // Track 3: Lamp color -> #00ff00
    fireEvent.click(addKfButtons()[3]!);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[3]!.keyframes).toHaveLength(2));
    const colorInput = timeline.getByLabelText<HTMLInputElement>(labels.kfColor, { exact: true });
    fireEvent.input(colorInput, { target: { value: "#00ff00" } });
    fireEvent.change(colorInput, { target: { value: "#00ff00" } });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[3]!.keyframes[1]!.value).toBe("#00ff00"));

    // Track 4: Lamp opacity -> 0.2
    fireEvent.click(addKfButtons()[4]!);
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[4]!.keyframes).toHaveLength(2));
    const opacityInput = timeline.getByRole<HTMLInputElement>("spinbutton", { name: labels.kfOpacity, exact: true });
    fireEvent.input(opacityInput, { target: { value: "0.2" } });
    fireEvent.keyDown(opacityInput, { key: "Enter" });
    await waitFor(() => expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[4]!.keyframes[1]!.value).toBeCloseTo(0.2, 5));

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
