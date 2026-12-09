import React, { StrictMode } from "react";
import { setInspectorColor } from "./support/inspector-controls";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Group } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AssetResolverBridge,
  attachGlbImportManifestMetadata,
  createGlbImportManifest,
  createMessageDescriptor,
  createEditor,
  ThreeGltfLoaderAdapter,
  type EditorRuntimeOptions,
  type ProjectProblem,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench } from "../src/components/EditorWorkbench";
import { useWorkbench } from "../src/hooks/use-workbench";
import { problemToneFromCounts, problemToneFromSeverities } from "../src/components/workbench-model-helpers";
import { expectAuthoredValuesPresent, expectNoI18nDurableLeakage, expectNoRuntimeOnlyLeakage } from "../../test/i18n-durable-sentinels";
import { decodeProjectPackageText, resolveProjectPackageBytes, seedI18nDurableEditor } from "../../test/i18n-durable-fixture";

describe("React EditorWorkbench", () => {
  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
  });

  it("restores the latest language across fresh shell mounts ahead of defaultLocale", () => {
    const first = render(<EditorWorkbench rendererFactory={fakeRenderer} />);
    fireEvent.click(screen.getByRole("button", { name: "简体中文" }));
    expect(window.localStorage.getItem("ek-aiot.workbench.locale")).toBe("zh-CN");
    first.unmount();

    const second = render(<EditorWorkbench rendererFactory={fakeRenderer} defaultLocale="en" />);
    expect(screen.getByLabelText("编辑器控件")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(window.localStorage.getItem("ek-aiot.workbench.locale")).toBe("en");
    second.unmount();

    render(<EditorWorkbench rendererFactory={fakeRenderer} defaultLocale="zh-CN" />);
    expect(screen.getByLabelText("Editor controls")).toBeTruthy();
  });

  it.each([undefined, "zh-CN"] as const)("ignores invalid cached languages and falls back to %s", (defaultLocale) => {
    window.localStorage.setItem("ek-aiot.workbench.locale", "unsupported");
    render(<EditorWorkbench rendererFactory={fakeRenderer} defaultLocale={defaultLocale} />);
    expect(screen.getByLabelText(defaultLocale ? "编辑器控件" : "Editor controls")).toBeTruthy();
  });

  it("keeps language switching usable when browser storage throws", () => {
    const read = vi.spyOn(window.Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Storage blocked"); });
    const write = vi.spyOn(window.Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Storage blocked"); });
    try {
      render(<EditorWorkbench rendererFactory={fakeRenderer} />);
      fireEvent.click(screen.getByRole("button", { name: "简体中文" }));
      expect(screen.getByLabelText("编辑器控件")).toBeTruthy();
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
  });

  it("distinguishes blocked complete exports from explicit partial packages and updates repaired diagnostics", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    const urls = mockObjectUrls();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} rightPanel={() => null} defaultLocale="zh-CN" />);
    clickToolbarCommand("导出完整项目");
    await within(screen.getByLabelText("编辑器控件")).findByText("无法完整导出：资源载荷缺失");
    expect(urls.createObjectURL).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "问题详情" }));
    const drawer = screen.getByRole("region", { name: "问题详情" });
    expect(drawer.textContent).toContain("资源 asset-a 没有可导出的载荷");
    clickToolbarCommand("导出部分项目");
    await screen.findByText(/已导出部分项目/);
    expect(urls.createObjectURL).toHaveBeenCalled();
    const input = drawer.querySelector("input")!;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1, 2, 3])], "repaired.glb")] } });
    await waitFor(() => expect(drawer.textContent).not.toContain("无法完整导出"));
    clickToolbarCommand("导出完整项目");
    await screen.findByText("已导出项目");
    urls.restore();
  });

  it("keeps failed project-open diagnostics in the drawer without replacing the scene", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "add-group", groupId: "keep", name: "Keep me" });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} rightPanel={() => null} />);
    const before = editor.serialize();
    fireEvent.click(screen.getByRole("button", { name: "Project menu" }));
    const file = new File(["invalid"], "broken.ek3d");
    Object.defineProperty(file, "arrayBuffer", { value: async () => new TextEncoder().encode("invalid").buffer });
    fireEvent.change(screen.getByLabelText("Open project package"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Problem details" }));
    const drawer = screen.getByRole("region", { name: "Problem details" });
    await waitFor(() => expect(drawer.textContent).toContain("Project Archive Invalid"));
    expect(editor.serialize()).toEqual(before);
    fireEvent.click(within(drawer).getByRole("button", { name: "Close details" }));
    fireEvent.click(screen.getByRole("button", { name: "Problem details" }));
    expect(drawer.textContent).toContain("Project Archive Invalid");
  });

  it("keeps project commands in a dismissible global menu with the locale switch", async () => {
    const editor = createEditor();
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} rightPanel={() => null} />);
    const trigger = screen.getByRole("button", { name: "Project menu" });
    expect(screen.queryByRole("menuitem", { name: "Export", exact: true })).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    await act(async () => { await Promise.resolve(); });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByRole("menu", { name: "Project actions" });
    expect(within(menu).getByRole("menuitem", { name: "Open", exact: true })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Export partial", exact: true })).toBeTruthy();
    // Switching language re-renders the menu in place, so it stays open on the same layers.
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "zh-CN" } });
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("menu", { name: "项目操作" })).toBeTruthy();
    expect(editor.getRuntime()).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText("语言"), { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    await act(async () => { await Promise.resolve(); });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    // A press outside the panel dismisses it without stealing focus from wherever the press landed.
    fireEvent.pointerDown(screen.getByLabelText("3D 视口"));
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).not.toBe(trigger);
  });

  it("opens status diagnostics, retains problems on close and recovers missing payloads", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    render(<EditorWorkbench editor={editor} resolver={new AssetResolverBridge(() => null)} rendererFactory={fakeRenderer} rightPanel={() => null} />);
    await act(async () => { await editor.getRuntime()?.project(); });
    const trigger = screen.getByRole("button", { name: "Problem details" });
    fireEvent.click(trigger);
    const drawer = screen.getByRole("region", { name: "Problem details" });
    expect(drawer.textContent).toContain("asset-a");
    expect(drawer.textContent).toContain("asset resolver");
    const before = editor.serialize();
    fireEvent.click(within(drawer).getByRole("button", { name: "Close details" }));
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    expect(editor.serialize()).toEqual(before);
    fireEvent.click(trigger);
    const input = drawer.querySelector("input")!;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1, 2, 3])], "recovered.glb", { type: "model/gltf-binary" })] } });
    await waitFor(() => expect(within(drawer).getByText("Replaced with recovered.glb")).toBeTruthy());
    expect(drawer.querySelector("input")).toBeNull();
    expect(editor.exportProject().packageBytes).toBeTruthy();
  });

  it("organizes nodes through dismissible viewport tools without losing selection on Escape", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} rightPanel={() => null} />);
    const viewport = within(screen.getByLabelText("3D viewport"));
    const trigger = viewport.getByRole("button", { name: "Node operations" });
    let lastMenu: HTMLElement | null = null;
    const open = async () => {
      fireEvent.click(trigger);
      await act(async () => {
        await Promise.resolve();
      });
      lastMenu = screen.getByRole("menu", { name: "Node operations" });
    };
    const items = () => [...lastMenu!.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    const command = (name: string) => {
      const item = items().find((candidate) => candidate.textContent?.startsWith(name))!;
      fireEvent.click(item);
      return item;
    };
    await open();
    expect((command("Group") as HTMLElement).getAttribute("aria-disabled")).toBe("true");
    command("Copy");
    expect(document.activeElement).toBe(trigger);
    await open();
    command("Paste");
    expect(Object.keys(editor.getSnapshot().objects)).toHaveLength(2);
    await open();
    command("Duplicate");
    expect(Object.keys(editor.getSnapshot().objects)).toHaveLength(3);
    await open();
    command("Delete");
    expect(Object.keys(editor.getSnapshot().objects)).toHaveLength(2);
    clickToolbarCommand("Undo");
    expect(Object.keys(editor.getSnapshot().objects)).toHaveLength(3);
    clickToolbarCommand("Redo");
    expect(Object.keys(editor.getSnapshot().objects)).toHaveLength(2);
    await open();
    command("Select all");
    await open();
    command("Group");
    await act(async () => {
      await Promise.resolve();
    });
    // Grouping leaves the selection on the new parent; the trigger is the target to ungroup from.
    act(() => {
      editor.dispatch({ type: "select-node", nodeId: editor.getSnapshot().selection.objectId! });
    });
    expect(editor.getSnapshot().objects[editor.getSnapshot().selection.objectId!].children).toHaveLength(1);
    await open();
    expect(items().find((candidate) => candidate.textContent?.startsWith("Ungroup"))!.getAttribute("aria-disabled")).toBe("false");
    command("Ungroup");
    const before = editor.getSnapshot();
    await open();
    expect(document.activeElement).toBe(trigger);
    // Escape with focus on the trigger belongs to the menu layer, not the workbench's scene keys.
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    expect(editor.getSnapshot()).toEqual(before);
    await open();
    command("Clear");
    await open();
    expect(items().find((candidate) => candidate.textContent?.startsWith("Delete"))!.getAttribute("aria-disabled")).toBe("true");
    // The menu yields when focus leaves it, e.g. when a pointer lands on the inspector panel.
    fireEvent.blur(items()[0]!, { relatedTarget: screen.getByLabelText("Inspector panel") });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("preserves editing and panel drafts while navigating and collapsing either sidebar", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const runtime = editor.getRuntime();
    const before = editor.getSnapshot();
    const navigation = within(screen.getByLabelText("Workspace views"));
    fireEvent.click(navigation.getByRole("button", { name: /^Assets \d/ }));
    const search = screen.getByLabelText("Search assets");
    fireEvent.change(search, { target: { value: "keep this filter" } });
    fireEvent.click(navigation.getByRole("button", { name: /^Assets \d/ }));
    expect(screen.getByLabelText("Project panel").hidden).toBe(true);
    fireEvent.click(screen.getByLabelText("Expand left panel"));
    expect((screen.getByLabelText("Search assets") as HTMLInputElement).value).toBe("keep this filter");
    fireEvent.click(navigation.getByRole("button", { name: /^Project \d/ }));
    fireEvent.click(navigation.getByRole("button", { name: /^Scene \d/ }));
    const position = screen.getByLabelText("Position X");
    fireEvent.click(screen.getByLabelText("Collapse right panel"));
    expect(screen.getByLabelText("Inspector panel").hidden).toBe(true);
    fireEvent.click(screen.getByLabelText("Expand right panel"));
    expect(screen.getByLabelText("Position X")).toBe(position);
    expect(editor.getRuntime()).toBe(runtime);
    expect(editor.getSnapshot()).toEqual(before);
    fireEvent.change(position, { target: { value: "2" } });
    fireEvent.blur(position);
    expect(editor.getSnapshot().objects["object-a"].transform.position[0]).toBe(2);
    clickToolbarCommand("Undo");
    expect(editor.getSnapshot().objects["object-a"].transform.position[0]).toBe(0);
  });

  it("keeps independent snap channels and ignores editor shortcuts in host input controls", () => {
    const editor = createEditor();
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} toolbar={() => <>
      <input aria-label="Host number" type="number" />
      <textarea aria-label="Host notes" />
      <select aria-label="Host choice"><option>One</option></select>
      <div contentEditable suppressContentEditableWarning role="textbox" aria-label="Host rich text">Text</div>
    </>} />);
    clickToolbarCommand("Toggle move snap");
    clickToolbarCommand("Toggle rotate snap");
    clickToolbarCommand("Toggle scale snap");
    expect(editor.snap.get()).toEqual({ translate: 0.5, rotate: Math.PI / 12, scale: 0.1 });
    clickToolbarCommand("Scale mode");
    expect(editor.transformMode.get()).toBe("scale");
    const snapshot = editor.getSnapshot();
    for (const label of ["Host number", "Host notes", "Host choice", "Host rich text"]) {
      const input = screen.getByLabelText(label);
      expect(fireEvent.keyDown(input, { key: "w" })).toBe(true);
      expect(fireEvent.keyDown(input, { key: "z", ctrlKey: true })).toBe(true);
      expect(fireEvent.keyDown(input, { key: "e", ctrlKey: true, altKey: true })).toBe(true);
    }
    expect(editor.transformMode.get()).toBe("scale");
    expect(editor.snap.get().rotate).toBe(Math.PI / 12);
    expect(editor.getSnapshot()).toEqual(snapshot);
    clickToolbarCommand("Toggle move snap");
    expect(editor.snap.get()).toEqual({ translate: null, rotate: Math.PI / 12, scale: 0.1 });
  });

  it("composes viewport, inspector, and render regions around one core editor", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });
    editor.dispatch({ type: "add-light", light: { id: "light-a", kind: "ambient" } });

    render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        toolbar={({ snapshot }) => <span>Objects {Object.keys(snapshot.objects).length}</span>}
        status={({ inspector }) => <span>Problems {inspector.problems.problems.length}</span>}
      />
    );

    expect(screen.getByText("Objects 1")).toBeTruthy();
    expect(screen.getByText("Problems 0")).toBeTruthy();
    const inspectorPanel = screen.getByLabelText("Inspector panel");
    expect(inspectorPanel.textContent).toContain("Transform");
    expect(inspectorPanel.textContent).toContain("Material");
    expect(inspectorPanel.textContent).toContain("Lights");
  });

  it("lets render-prop extensions dispatch core commands and observe the shared snapshot", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });

    render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        toolbar={({ dispatch, snapshot }) => (
          <>
            <button onClick={() => dispatch({ type: "set-transform", objectId: "object-a", transform: { position: [2, 0, 0] } })}>
              Move object
            </button>
            <span>Position {snapshot.objects["object-a"].transform.position[0]}</span>
          </>
        )}
      />
    );

    fireEvent.click(screen.getByText("Move object"));

    expect(screen.getByText("Position 2")).toBeTruthy();
    expect((screen.getByLabelText("Position X") as HTMLInputElement).value).toBe("2");
  });

  it("exposes advanced operation state and routes shortcuts outside editable controls", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "import-glb", objectId: "object-b", asset: { id: "asset-b" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });

    const { container } = render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        toolbar={({ operations, selectionCount, snap }) => (
          <>
            <button onClick={() => operations.duplicate()}>Duplicate</button>
            <span>Selected {selectionCount}</span>
            <span>Translate snap {snap.translate ?? "off"}</span>
            <input aria-label="Toolbar input" />
          </>
        )}
      />
    );
    const root = container.querySelector(".ek-workbench") as HTMLElement;

    expect(screen.getByText("Selected 1")).toBeTruthy();
    fireEvent.keyDown(root, { key: "d", ctrlKey: true });
    expect(Object.keys(editor.getSnapshot().objects)).toHaveLength(3);

    const input = screen.getByLabelText("Toolbar input");
    fireEvent.keyDown(input, { key: "a", ctrlKey: true });
    expect(editor.getSnapshot().selection.objectIds).not.toEqual(["object-a", "object-b"]);

    fireEvent.keyDown(root, { key: "w", ctrlKey: true, altKey: true });
    expect(screen.getByText("Translate snap 0.5")).toBeTruthy();
  });

  it("renders default workbench controls that route transform, snap, camera, and operations through core", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const runtime = editor.getRuntime();
    const resetCamera = vi.spyOn(runtime!, "resetCamera");
    const frameSelected = vi.spyOn(runtime!, "frameSelected");
    const captureCameraView = vi.spyOn(runtime!, "captureCameraView");
    const applyCameraView = vi.spyOn(runtime!, "applyCameraView");
    const duplicate = vi.spyOn(editor.operations, "duplicate");

    clickToolbarCommand("Rotate mode");
    expect(editor.transformMode.get()).toBe("rotate");
    expect(screen.getByTitle("Rotate mode").getAttribute("aria-pressed")).toBe("true");

    clickToolbarCommand("Toggle move snap");
    expect(editor.snap.get().translate).toBe(0.5);
    expect(screen.getByTitle("Toggle move snap").getAttribute("aria-pressed")).toBe("true");

    clickToolbarCommand("Toggle viewport grid");
    expect(editor.viewportHelpers.get().visibility.grid).toBe(false);
    expect(toolbarCommand("Toggle viewport grid").checked).toBe("false");

    clickToolbarCommand("Toggle viewport floor");
    expect(editor.viewportHelpers.get().visibility.floor).toBe(true);
    expect(toolbarCommand("Toggle viewport floor").checked).toBe("true");

    fireEvent.click(screen.getByRole("tab", { name: "Scene" }));
    fireEvent.click(screen.getByRole("tab", { name: "Grid & Floor" }));
    expect(screen.getByLabelText("Show floor").getAttribute("aria-checked")).toBe("true");
    const gridSize = screen.getByLabelText("Grid size") as HTMLInputElement;
    fireEvent.change(gridSize, { target: { value: "32" } });
    fireEvent.blur(gridSize);
    expect(editor.viewportHelpers.get().settings.grid.size).toBe(32);
    expect(JSON.stringify(editor.serialize())).not.toContain("centerLineColor");

    for (const title of [
      "Toggle viewport axes",
      "Toggle hover feedback",
      "Toggle selection bounds",
      "Toggle snap feedback",
      "Toggle viewport floor"
    ]) {
      clickToolbarCommand(title);
      expect(toolbarCommand(title).checked).toBe("false");
    }
    expect(Object.values(editor.viewportHelpers.get().visibility)).toEqual([false, false, false, false, false, false, true, true, false]);

    for (const [title, key] of [
      ["Toggle light gizmos", "lightGizmos"],
      ["Toggle light targets", "lightTargets"],
      ["Toggle shadow camera helpers", "shadowCameras"]
    ] as const) {
      const previous = editor.viewportHelpers.get().visibility[key];
      clickToolbarCommand(title);
      expect(editor.viewportHelpers.get().visibility[key]).toBe(!previous);
      clickToolbarCommand(title);
    }

    clickToolbarCommand("Move mode");
    expect(Object.values(editor.viewportHelpers.get().visibility)).toEqual([false, false, false, false, false, false, true, true, false]);
    expect(JSON.stringify(editor.serialize())).not.toContain("viewportHelpers");

    clickToolbarCommand("Reset camera");
    clickToolbarCommand("Frame selected");
    expect(resetCamera).toHaveBeenCalledTimes(1);
    expect(frameSelected).toHaveBeenCalledTimes(1);

    captureCameraView.mockReturnValueOnce({
      ok: true,
      view: {
        id: "view-a",
        name: "Hero",
        projection: { kind: "perspective", fov: 50 },
        position: [1, 2, 3],
        target: [0, 0, 0],
        near: 0.1,
        far: 1000
      }
    });
    clickToolbarCommand("Capture camera view");
    expect(editor.getSnapshot().cameras["view-a"]).toBeDefined();
    clickToolbarCommand("Apply camera view");
    expect(applyCameraView).toHaveBeenCalledWith(editor.getSnapshot().cameras["view-a"]);

    clickToolbarCommand("Duplicate selection");
    expect(duplicate).toHaveBeenCalledTimes(1);
  });

  it("passes decoder-aware loader adapters through to the core runtime", () => {
    const editor = createEditor();
    const mountRuntime = vi.spyOn(editor, "mountRuntime");
    const loader = new ThreeGltfLoaderAdapter({ decoders: {} });

    render(<EditorWorkbench editor={editor} loader={loader} rendererFactory={fakeRenderer} />);

    expect(mountRuntime).toHaveBeenCalledWith(expect.objectContaining({ loader }));
  });

  it("imports GLB files through the default asset workspace using the Workbench loader", async () => {
    const editor = createEditor();
    const scene = new Group();
    const loader: EditorRuntimeOptions["loader"] = {
      load: vi.fn(async () => scene),
      analyze: vi.fn(async () => ({ scene }))
    };
    const urls = mockObjectUrls();

    render(<EditorWorkbench editor={editor} loader={loader} rendererFactory={fakeRenderer} />);

    const input = screen.getByLabelText("Import assets") as HTMLInputElement;
    const file = new File([new Uint8Array([1, 2, 3])], "robot.glb", { type: "model/gltf-binary" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText(/Imported asset-/)).toBeTruthy();
    expect(loader.analyze).toHaveBeenCalledWith(expect.objectContaining({
      uri: "blob:react-workbench-0",
      mimeType: "model/gltf-binary"
    }));
    const rows = within(screen.getByLabelText("Asset workspace rows"));
    expect(rows.getByText("robot.glb")).toBeTruthy();
    expect(rows.getByText("GLB")).toBeTruthy();
    expect(Object.values(editor.getSnapshot().objects)[0]).toMatchObject({
      name: "robot",
      asset: { kind: "glb", label: "robot.glb" }
    });
    urls.restore();
  });

  it("keeps failed import queue rows visible while committing successful batch assets", async () => {
    const editor = createEditor();
    const urls = mockObjectUrls();
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    const input = screen.getByLabelText("Import assets") as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          new File([new Uint8Array([1])], "paint.png", { type: "image/png" }),
          new File([new Uint8Array([2])], "notes.txt", { type: "text/plain" })
        ]
      }
    });

    await waitFor(() => {
      expect(Object.values(editor.getSnapshot().assets)).toEqual([
        expect.objectContaining({ kind: "texture", label: "paint.png" })
      ]);
      expect(within(screen.getByLabelText("Asset import queue")).getAllByText(/Unsupported asset type/).length).toBeGreaterThan(0);
    });
    expect(within(screen.getByLabelText("Asset import queue")).getByText(/paint.png/)).toBeTruthy();
    expect(Object.values(editor.getSnapshot().assets)).toEqual([
      expect.objectContaining({ kind: "texture", label: "paint.png" })
    ]);
    expect(within(screen.getByLabelText("Asset workspace rows")).getByText("Texture")).toBeTruthy();
    urls.restore();
  });

  it("keeps every result in a batch larger than eight files", async () => {
    const editor = createEditor();
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    openLeftPanelView("Assets 0");
    const files = Array.from({ length: 10 }, (_, index) => new File(["unsupported"], `notes-${index}.txt`));
    fireEvent.change(screen.getByLabelText("Import assets"), { target: { files } });
    const queue = within(screen.getByLabelText("Asset import queue"));
    await waitFor(() => expect(queue.getAllByText(/failed ·/)).toHaveLength(10));
    for (const file of files) expect(queue.getByText(file.name)).toBeTruthy();
  });

  it("replaces an available image from its file input and retains feedback across filters", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "register-asset", asset: { id: "image-a", kind: "image", label: "Original image", source: new Uint8Array([1]) } });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    openLeftPanelView("Assets 1");
    const input = screen.getByLabelText("Replace Original image");
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([2, 3, 4])], "updated.png", { type: "image/png" })] } });
    const rows = within(screen.getByLabelText("Asset workspace rows"));
    await waitFor(() => expect(rows.getByText("Replaced with updated.png")).toBeTruthy());
    expect(editor.getAssetWorkspacePayloads().find((payload) => payload.assetId === "image-a")?.byteSize).toBe(3);
    fireEvent.change(screen.getByLabelText("Search assets"), { target: { value: "no-match" } });
    fireEvent.change(screen.getByLabelText("Search assets"), { target: { value: "" } });
    expect(within(screen.getByLabelText("Asset workspace rows")).getByText("Replaced with updated.png")).toBeTruthy();
  });

  it("shows every referencing object and imports dropped rasters with the chosen intent", async () => {
    const editor = createEditor();
    for (const name of ["Arm", "Body", "Wheel", "Cabin"]) {
      editor.dispatch({ type: "import-glb", objectId: name, name, asset: { id: "shared", label: "Shared model" } });
    }
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    openLeftPanelView("Assets 1");
    const rows = screen.getByLabelText("Asset workspace rows");
    expect(rows.textContent).toContain("4 refs");
    for (const name of ["Arm", "Body", "Wheel", "Cabin"]) expect(rows.textContent).toContain(name);
    fireEvent.change(screen.getByLabelText("Raster intent"), { target: { value: "image" } });
    const importArea = screen.getByLabelText("Import assets").closest(".ek-workbench__asset-import")!;
    fireEvent.drop(importArea, { dataTransfer: { files: [new File([new Uint8Array([1])], "backdrop.png", { type: "image/png" })] } });
    await waitFor(() => expect(Object.values(editor.getSnapshot().assets)).toContainEqual(expect.objectContaining({ kind: "image", label: "backdrop.png" })));
    expect(await within(screen.getByLabelText("Asset import queue")).findByText(/succeeded · Image/)).toBeTruthy();
  });

  it("filters asset rows using core workspace search semantics", () => {
    const editor = createEditor();
    editor.dispatch({ type: "register-asset", asset: { id: "texture-a", kind: "texture", label: "Panel paint", source: new Uint8Array([1]) } });
    editor.dispatch({ type: "register-asset", asset: { id: "image-a", kind: "image", label: "Manual label", source: new Uint8Array([2]) } });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    openLeftPanelView("Assets 2");

    act(() => {
      fireEvent.change(screen.getByLabelText("Search assets"), { target: { value: "manual" } });
    });

    const rows = within(screen.getByLabelText("Asset workspace rows"));
    expect(rows.getByText("Manual label")).toBeTruthy();
    expect(rows.queryByText("Panel paint")).toBeNull();
    fireEvent.change(screen.getByLabelText("Search assets"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "texture" } });
    expect(rows.getByText("Panel paint")).toBeTruthy();
    expect(rows.queryByText("Manual label")).toBeNull();
    fireEvent.change(screen.getByLabelText("Status", { selector: "select" }), { target: { value: "missing-payload" } });
    expect(screen.getByText("No matching assets. Adjust search or filters.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Status", { selector: "select" }), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "label" } });
    const labels = within(screen.getByLabelText("Asset workspace rows")).getAllByText(/^(Manual label|Panel paint)$/);
    expect(labels.map((label) => label.textContent)).toEqual(["Manual label", "Panel paint"]);
  });

  it.each([false, true])("serializes GLB maintenance and preserves the latest payload/remap (older fails: %s)", async (olderFails) => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: {
      id: "asset-a", label: "robot.glb", source: new Uint8Array([1]),
      metadata: attachGlbImportManifestMetadata(undefined, createWorkbenchManifest())
    } });
    const first = createDeferred<{ scene: Group; manifest: ReturnType<typeof createWorkbenchManifest> }>();
    const second = createDeferred<{ scene: Group; manifest: ReturnType<typeof createWorkbenchManifest> }>();
    const loader: EditorRuntimeOptions["loader"] = {
      load: async () => new Group(),
      analyze: vi.fn(async () => ({ scene: new Group(), manifest: createWorkbenchManifest() }))
    };
    const urls = mockObjectUrls();
    render(<EditorWorkbench editor={editor} loader={loader} rendererFactory={fakeRenderer} />);
    openLeftPanelView("Assets 1");
    await act(async () => { await editor.getRuntime()!.project(); });
    vi.mocked(loader.analyze!).mockClear().mockImplementation(async (resolved) => {
      if (resolved.metadata?.byteSize === 3) return first.promise;
      if (resolved.metadata?.byteSize === 4) return second.promise;
      return { scene: new Group(), manifest: createWorkbenchManifest() };
    });
    const input = screen.getByLabelText("Reimport robot.glb");
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1, 2, 3])], "older.glb", { type: "model/gltf-binary" })] } });
    await waitFor(() => expect(loader.analyze).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([4, 5, 6, 7])], "newer.glb", { type: "model/gltf-binary" })] } });
    await act(async () => {});
    expect(loader.analyze).toHaveBeenCalledTimes(1);
    await act(async () => {
      if (olderFails) first.reject(new Error("Older analysis failed"));
      else first.resolve({ scene: new Group(), manifest: withPrimitivePath(createWorkbenchManifest(), "meshes/older/primitives/0") });
    });
    await waitFor(() => expect(loader.analyze).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ byteSize: 4 }) })));
    await act(async () => second.resolve({ scene: new Group(), manifest: withPrimitivePath(createWorkbenchManifest(), "meshes/newer/primitives/0") }));
    expect(await screen.findByText(/exact · .*remapped/)).toBeTruthy();
    expect(editor.getSnapshot().objects["object-a"].asset.id).toBe("asset-a");
    expect(editor.getAssetWorkspacePayloads().find((item) => item.assetId === "asset-a")?.byteSize).toBe(4);
    expect(Object.values(editor.getSnapshot().nodes).some((node) => node.kind === "imported" && node.importKey === "glb:object-a/primitive:meshes/newer/primitives/0")).toBe(true);
    urls.restore();
  });

  it("reimports GLB assets from the default asset row through core remap API", async () => {
    const editor = createEditor();
    const initialManifest = createWorkbenchManifest();
    editor.dispatch({
      type: "import-glb",
      objectId: "object-a",
      name: "Robot arm",
      asset: {
        id: "asset-a",
        label: "robot.glb",
        source: new Uint8Array([1, 2, 3]),
        metadata: attachGlbImportManifestMetadata(undefined, initialManifest)
      },
      expandImportedTargets: true
    });
    const replacementManifest = withPrimitivePath(createWorkbenchManifest(), "meshes/panel/primitives/0");
    const loader: EditorRuntimeOptions["loader"] = {
      load: vi.fn(async () => new Group()),
      analyze: vi.fn(async () => ({ scene: new Group(), manifest: replacementManifest }))
    };
    const reimport = vi.spyOn(editor, "reimportGlbAsset");
    const urls = mockObjectUrls();

    render(<EditorWorkbench editor={editor} loader={loader} rendererFactory={fakeRenderer} />);
    const project = vi.spyOn(editor.getRuntime()!, "project");
    const projectCallsBeforeReimport = project.mock.calls.length;
    openLeftPanelView("Assets 1");

    const input = screen.getByLabelText("Reimport robot.glb") as HTMLInputElement;
    const file = new File([new Uint8Array([4, 5, 6])], "robot-v2.glb", { type: "model/gltf-binary" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(reimport).toHaveBeenCalledWith(expect.objectContaining({
        assetId: "asset-a",
        source: file,
        loader
      }));
    });
    expect(await screen.findByText(/remapped/)).toBeTruthy();
    expect(editor.getSnapshot().objects["object-a"].asset.id).toBe("asset-a");
    expect(Object.values(editor.getSnapshot().nodes).some((node) =>
      node.kind === "imported" && node.importKey === "glb:object-a/primitive:meshes/panel/primitives/0"
    )).toBe(true);
    expect(project).toHaveBeenCalledTimes(projectCallsBeforeReimport + 2);
    urls.restore();
  });

  it("routes default project open and export controls through core project APIs", async () => {
    const source = createEditor();
    source.dispatch({
      type: "import-glb",
      objectId: "restored-object",
      name: "Restored robot",
      asset: { id: "restored-asset", label: "restored.glb", source: new Uint8Array([1, 2, 3]) }
    });
    const packageBytes = source.exportProject().packageBytes as Uint8Array;
    const editor = createEditor();
    const importProject = vi.spyOn(editor, "importProject");
    const exportProject = vi.spyOn(editor, "exportProject");
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    const fileInput = document.querySelector(".ek-workbench__file-input") as HTMLInputElement;
    const file = new File([packageBytes], "restored.ek3d", { type: "application/octet-stream" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText("Opened restored.ek3d")).toBeTruthy();
    expect(importProject.mock.calls[0]?.[0]).toBeInstanceOf(Uint8Array);
    expect(screen.getByText("Restored robot")).toBeTruthy();

    clickToolbarCommand("Export complete project");

    expect(exportProject).toHaveBeenLastCalledWith({ partial: false });
    expect(await screen.findByText("Exported project")).toBeTruthy();
  });

  it("renders the install-ready default shell when no regions are provided", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot arm", asset: { id: "asset-a", label: "robot.glb" } });
    editor.dispatch({ type: "add-light", light: { id: "light-a", kind: "ambient" } });

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    expect(screen.getByLabelText("Editor controls")).toBeTruthy();
    expect(screen.getByLabelText("Project panel")).toBeTruthy();
    expect(screen.getByLabelText("3D viewport")).toBeTruthy();
    expect(screen.getByLabelText("Inspector panel")).toBeTruthy();
    expect(screen.getByLabelText("Editor status")).toBeTruthy();
    expect(screen.getByText("Hierarchy")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Scene 2" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Assets 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Project 0" })).toBeTruthy();
    expect(screen.getByTitle("Move mode").querySelector("svg")).toBeTruthy();
    // Project commands live behind the project menu, which owns them from the shell's toolbar.
    expect(screen.getByRole("button", { name: "Project menu" }).getAttribute("aria-haspopup")).toBe("menu");
    expect(screen.getByText("Robot arm")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Assets" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Project" })).toBeNull();
    openLeftPanelView("Assets 1");
    expect(screen.getByRole("heading", { name: "Assets" })).toBeTruthy();
    expect(screen.getByText("robot.glb")).toBeTruthy();
    openLeftPanelView("Project 0");
    expect(screen.getByRole("heading", { name: "Project" })).toBeTruthy();
    expect(screen.getByText("Project Partial")).toBeTruthy();
    expect(screen.getByText("Selection none")).toBeTruthy();
    expect(within(screen.getByLabelText("Scene inspector")).getByText("No editable selection")).toBeTruthy();
    expect(screen.getByText("History")).toBeTruthy();
    expect(within(screen.getByLabelText("Editor status")).getByText(/Undo \d+/)).toBeTruthy();
    expect(within(screen.getByLabelText("Editor status")).getByText(/Redo \d+/)).toBeTruthy();

    clickToolbarCommand("Select all");

    expect(screen.getByText("Selection 2 nodes")).toBeTruthy();
    expect(within(screen.getByLabelText("Scene inspector")).getByText("2")).toBeTruthy();
  });

  it("keeps task-oriented left workspace tabs as UI-only state", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot arm", asset: { id: "asset-a", label: "robot.glb" } });
    const serializedBefore = editor.serialize();

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    const assetsTab = screen.getByRole("button", { name: "Assets 1" });
    const projectTab = screen.getByRole("button", { name: "Project 0" });
    fireEvent.click(assetsTab);
    expect(assetsTab.getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByLabelText("Hierarchy") as HTMLElement).hidden).toBe(true);
    expect(screen.getByLabelText("Assets")).toBeTruthy();
    expect((screen.getByLabelText("Project") as HTMLElement).hidden).toBe(true);
    fireEvent.click(projectTab);
    expect(projectTab.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByLabelText("Project")).toBeTruthy();
    expect((screen.getByLabelText("Hierarchy") as HTMLElement).hidden).toBe(true);
    expect((screen.getByLabelText("Assets") as HTMLElement).hidden).toBe(true);
    expect(editor.serialize()).toEqual(serializedBefore);
  });

  it("derives problem tones consistently from counts and severities", () => {
    expect(problemToneFromCounts({ warning: 0, error: 0 }, 0)).toBe("neutral");
    expect(problemToneFromCounts({ warning: 0, error: 0 }, 1)).toBe("info");
    expect(problemToneFromCounts({ warning: 1, error: 0 }, 1)).toBe("warning");
    expect(problemToneFromCounts({ warning: 1, error: 1 }, 2)).toBe("error");
    expect(problemToneFromSeverities([])).toBe("neutral");
    expect(problemToneFromSeverities([{ severity: "info" }])).toBe("info");
    expect(problemToneFromSeverities([{ severity: "warning" }, { severity: "info" }])).toBe("warning");
    expect(problemToneFromSeverities([{ severity: "warning" }, { severity: "error" }])).toBe("error");
  });

  it("renders representative default Workbench text in Simplified Chinese", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot arm", asset: { id: "asset-a", label: "robot.glb" } });

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} locale="zh-CN" />);

    expect(screen.getByLabelText("编辑器控件")).toBeTruthy();
    expect(screen.getByLabelText("项目面板")).toBeTruthy();
    expect(screen.getByLabelText("3D 视口")).toBeTruthy();
    expect(screen.getByLabelText("检查器面板")).toBeTruthy();
    expect(screen.getByLabelText("编辑器状态")).toBeTruthy();
    expect(screen.getByLabelText("场景检查器")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "层级" })).toBeTruthy();
    openLeftPanelView("资源 1");
    expect(screen.getByRole("heading", { name: "资源" })).toBeTruthy();
    openLeftPanelView("项目 0");
    expect(screen.getByRole("heading", { name: "项目" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "变换" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "材质" }));
    expect(screen.getByRole("heading", { name: "材质" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "环境" }));
    expect(screen.getByRole("heading", { name: "环境" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "场景" }));
    expect(screen.getByRole("heading", { name: "灯光" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "相机视图" }));
    expect(screen.getByRole("heading", { name: "相机视图" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "问题" }));
    expect(screen.getByRole("heading", { name: "问题" })).toBeTruthy();
    expect(screen.getByText("选择可变换节点以编辑变换。")).toBeTruthy();
    expect(screen.getByText("选择 GLB 对象以编辑材质覆盖。")).toBeTruthy();
    expect(screen.getByText("添加灯光以编辑场景灯光。")).toBeTruthy();
    expect(screen.getByText("捕获相机视图以编写展示状态。")).toBeTruthy();
    expect(screen.getByText("没有运行时问题。")).toBeTruthy();
    expect(screen.getByLabelText("灯光源")).toBeTruthy();
    expect(screen.getByLabelText("添加灯光")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "环境" }));
    expect(screen.getByRole("button", { name: "纯色背景" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "属性" }));
    expect(screen.getByTitle("旋转模式")).toBeTruthy();
    expect(screen.getByPlaceholderText("标签、ID、状态、诊断")).toBeTruthy();
    expect(screen.getByText("Robot arm")).toBeTruthy();
    openLeftPanelView("资源 1");
    expect(screen.getByText("robot.glb")).toBeTruthy();
    openLeftPanelView("项目 0");
    expect(screen.getByText("项目 部分")).toBeTruthy();
    expect(screen.getByText("选择 无")).toBeTruthy();

    openLeftPanelView("场景 1");
    fireEvent.click(screen.getByText("Robot arm"));
    expect((screen.getByLabelText("位置 X") as HTMLInputElement).value).toBe("0");
    expect(screen.getByLabelText("基础色")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("不透明度"), { target: { value: "2" } });
    fireEvent.blur(screen.getByLabelText("不透明度"));
    expect(screen.getByText(/输入无效：.*less than or equal to 1/)).toBeTruthy();
    expect(screen.getByText("选择 Robot arm")).toBeTruthy();
  });

  it("uses defaultLocale for uncontrolled initial Workbench copy", () => {
    const editor = createEditor();

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} defaultLocale="zh-CN" />);

    expect(screen.getByLabelText("编辑器控件")).toBeTruthy();
    expect((screen.getByLabelText("语言") as HTMLSelectElement).value).toBe("zh-CN");
  });

  it("switches uncontrolled locale without changing editor state or helper state", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot arm", asset: { id: "asset-a", label: "robot.glb" } });
    const onLocaleChange = vi.fn();

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} onLocaleChange={onLocaleChange} />);

    clickToolbarCommand("Rotate mode");
    clickToolbarCommand("Toggle viewport grid");
    const serializedBefore = editor.serialize();

    const runtime = editor.getRuntime();
    expect(screen.getByRole("button", { name: "Project menu" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "简体中文" }));

    expect(onLocaleChange).toHaveBeenCalledWith("zh-CN");
    expect(screen.getByTitle("旋转模式").getAttribute("aria-pressed")).toBe("true");
    expect(toolbarCommand("切换视口网格").checked).toBe("false");
    expect(editor.transformMode.get()).toBe("rotate");
    expect(editor.serialize()).toEqual(serializedBefore);
    expect(JSON.stringify(editor.serialize())).not.toContain("zh-CN");
    expect(JSON.stringify(editor.serialize())).not.toContain("旋转");
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(onLocaleChange).toHaveBeenLastCalledWith("en");
    expect(screen.getByLabelText("Editor controls")).toBeTruthy();
    expect(editor.getRuntime()).toBe(runtime);
    expect(editor.serialize()).toEqual(serializedBefore);
  });

  it("supports controlled locale, hidden switch, disabled switch, and host translation override", () => {
    const editor = createEditor();
    const onLocaleChange = vi.fn();
    const { rerender } = render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        locale="en"
        showLocaleSwitcher={false}
        translate={(descriptor, locale) =>
          descriptor.key === "reactWorkbench.toolbar.project.open.label" && locale === "zh-CN"
            ? "载入工程"
            : undefined}
        onLocaleChange={onLocaleChange}
        toolbar={({ i18n }) => <span>Custom {i18n.t("reactWorkbench.toolbar.project.open.label")}</span>}
      />
    );

    expect(screen.queryByLabelText("Language")).toBeNull();
    expect(screen.queryByRole("button", { name: "简体中文" })).toBeNull();
    expect(screen.getByText("Custom Open")).toBeTruthy();

    rerender(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        locale="zh-CN"
        localeSwitcherDisabled
        showLocaleSwitcher={false}
        translate={(descriptor, locale) =>
          descriptor.key === "reactWorkbench.toolbar.project.open.label" && locale === "zh-CN"
            ? "载入工程"
            : undefined}
        onLocaleChange={onLocaleChange}
        toolbar={({ i18n }) => <span>Custom {i18n.t("reactWorkbench.toolbar.project.open.label")}</span>}
      />
    );

    expect(screen.getByText("Custom 载入工程")).toBeTruthy();
    expect(screen.queryByLabelText("语言")).toBeNull();
    expect(screen.queryByRole("button", { name: "English" })).toBeNull();
    expect(onLocaleChange).not.toHaveBeenCalled();
  });

  it("calls onLocaleChange from an enabled controlled switch without changing host-controlled copy before rerender", () => {
    const editor = createEditor();
    const onLocaleChange = vi.fn();

    window.localStorage.setItem("ek-aiot.workbench.locale", "zh-CN");
    const { rerender } = render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} locale="en" onLocaleChange={onLocaleChange} />);

    fireEvent.click(screen.getByRole("button", { name: "简体中文" }));

    expect(onLocaleChange).toHaveBeenCalledWith("zh-CN");
    expect(screen.getByLabelText("Editor controls")).toBeTruthy();
    expect(screen.queryByLabelText("编辑器控件")).toBeNull();
    expect(window.localStorage.getItem("ek-aiot.workbench.locale")).toBe("en");
    rerender(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} locale="zh-CN" onLocaleChange={onLocaleChange} />);
    expect(window.localStorage.getItem("ek-aiot.workbench.locale")).toBe("zh-CN");
  });

  it("re-resolves completed asset import queue statuses after locale changes", async () => {
    const editor = createEditor();
    const urls = mockObjectUrls();

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    const input = screen.getByLabelText("Import assets") as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array([1])], "paint.png", { type: "image/png" })]
      }
    });

    expect(await screen.findByText(/succeeded · Texture · Imported asset-/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "zh-CN" } });

    expect(await screen.findByText(/已成功 · 纹理 · 已导入 asset-/)).toBeTruthy();
    expect(screen.getAllByText("paint.png").length).toBeGreaterThan(0);
    urls.restore();
  });

  it("re-resolves failed recovery statuses after locale changes while preserving raw details", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "texture-a", label: "Broken texture" } });
    const replaceAsset = vi.spyOn(editor, "replaceAsset").mockResolvedValue({
      ok: false,
      problems: [createReplacementProblem()]
    });

    render(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
      />
    );

    await act(async () => {
      await editor.getRuntime()?.project();
    });

    fireEvent.click(screen.getByRole("tab", { name: "Scene", exact: true }));
    fireEvent.click(screen.getByRole("tab", { name: "Problems", exact: true }));
    const input = screen.getByLabelText(/Replace asset.*Broken texture/s) as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array([1])], "still-broken.png", { type: "image/png" })]
      }
    });

    expect((await screen.findAllByText("Asset could not be resolved")).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "zh-CN" } });

    expect((await screen.findAllByText("无法解析资源")).length).toBeGreaterThan(0);
    expect(replaceAsset).toHaveBeenCalledWith(expect.objectContaining({
      assetId: "texture-a",
      label: "still-broken.png"
    }));
  });

  it("localizes asset payload, package, import, diagnostic, and recovery descriptors in zh-CN", async () => {
    const editor = createEditor();
    editor.dispatch({
      type: "import-glb",
      objectId: "object-a",
      name: "Robot arm",
      asset: {
        id: "asset-a",
        label: "robot.glb",
        metadata: attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
          diagnostics: [{
            id: "glb-load-failed",
            severity: "error",
            code: "glb-load-failed",
            target: { kind: "asset", assetId: "asset-a" },
            message: "loader exploded",
            recoverability: "user-action",
            display: {
              title: "GLB failed to load",
              detail: "loader exploded",
              actionLabel: "Replace asset"
            }
          }]
        }))
      }
    });
    editor.dispatch({ type: "register-asset", asset: { id: "unused-image", kind: "image", label: "Unused image" } });

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} locale="zh-CN" />);

    openLeftPanelView("资源 2");
    const rows = within(screen.getByLabelText("资源工作区行"));
    const rowElement = rows.getByText("robot.glb", { selector: ".ek-workbench__asset-label" }).closest("li")!;
    const rowText = rowElement.textContent ?? "";

    expect(rowText).toContain("GLB");
    expect(rowText).toContain("缺失");
    expect(rowText).toContain("阻塞");
    expect(rowText).toContain("失败");
    expect(rowText).toContain("GLB 加载失败");
    expect(rows.getByLabelText("重新导入 robot.glb")).toBeTruthy();
    expect((rows.getByText("Unused image").closest("li")!.textContent ?? "")).toContain("未引用");
  });

  it("renders descriptor-backed missing asset recovery actions in zh-CN", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a", label: "Missing box" } });

    render(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
        locale="zh-CN"
      />
    );

    await act(async () => {
      await editor.getRuntime()?.project();
    });

    openLeftPanelView("资源 1");
    expect(await screen.findByLabelText("缺失资源恢复")).toBeTruthy();
    expect(screen.getAllByText("替换资源").length).toBeGreaterThan(0);
    expect(screen.getAllByText("无法解析资源").length).toBeGreaterThan(0);
    const inspector = within(screen.getByLabelText("场景检查器"));
    fireEvent.click(inspector.getByRole("tab", { name: "场景" }));
    fireEvent.click(inspector.getByRole("tab", { name: "问题" }));
    expect(inspector.getByRole("heading", { name: "问题" })).toBeTruthy();
    expect(inspector.getByText("无法解析资源")).toBeTruthy();
    expect(inspector.getByText("资源 asset-a 缺失或不可用。")).toBeTruthy();
    expect(inspector.getByText(/警告 · 资源解析器 · asset-a · 替换资源/)).toBeTruthy();
    expect(JSON.stringify(editor.serialize())).not.toContain("zh-CN");
    expect(JSON.stringify(editor.serialize())).not.toContain("无法解析资源");
  });

  it("keeps locale interactions and replacement files out of serialized and exported state", async () => {
    const editor = createEditor();
    seedI18nDurableEditor(editor);
    const { rerender } = render(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
        locale="en"
        showLocaleSwitcher={false}
        translate={(descriptor, locale) =>
          descriptor.key === "reactWorkbench.toolbar.project.open.label" && locale === "zh-CN"
            ? "宿主打开"
            : undefined}
      />
    );

    rerender(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
        locale="zh-CN"
        localeSwitcherDisabled
        showLocaleSwitcher={false}
        translate={(descriptor, locale) =>
          descriptor.key === "reactWorkbench.toolbar.project.open.label" && locale === "zh-CN"
            ? "宿主打开"
            : undefined}
      />
    );
    fireEvent.click(screen.getByText("Pump A"));
    const positionXInput = screen.getAllByLabelText("位置 X")
      .find((input) => (input as HTMLInputElement).value === "0") as HTMLInputElement | undefined;
    expect(positionXInput).toBeTruthy();
    fireEvent.change(positionXInput!, { target: { value: "2" } });
    fireEvent.blur(positionXInput!);
    const replacementFile = new File([new Uint8Array([10, 11, 12, 13])], "motor-control-panel.glb", { type: "model/gltf-binary" });
    await act(async () => {
      await editor.replaceAsset({
        assetId: "asset-a",
        source: replacementFile,
        label: replacementFile.name,
        mimeType: replacementFile.type
      });
    });

    const exported = editor.exportProject({ partial: true });
    const serialized = editor.serialize();
    const packageBytes = await resolveProjectPackageBytes(exported.packageBytes);
    const packageText = decodeProjectPackageText(packageBytes);

    expect(packageBytes).toBeInstanceOf(Uint8Array);
    expect(serialized.objects["object-a"].transform.position[0]).toBe(2);
    expect(editor.getAssetWorkspacePayloads().find((payload) => payload.assetId === "asset-a")?.byteSize).toBe(4);
    expectAuthoredValuesPresent(serialized);
    expectAuthoredValuesPresent(packageText);
    expectNoI18nDurableLeakage(serialized);
    expectNoI18nDurableLeakage(packageText);
    expectNoRuntimeOnlyLeakage(serialized);
    expectNoRuntimeOnlyLeakage(packageText);
    expect(JSON.stringify(serialized)).not.toContain("宿主打开");
    expect(packageText).not.toContain("宿主打开");
  });

  it("does not recreate editor or remount runtime when controlled locale changes", () => {
    const editor = createEditor();
    const mountRuntime = vi.spyOn(editor, "mountRuntime");
    const rendererDispose = vi.fn();
    const rendererFactory = (container: HTMLElement) => fakeRenderer(container, rendererDispose);
    const { rerender, unmount } = render(
      <EditorWorkbench editor={editor} rendererFactory={rendererFactory} locale="en" />
    );
    const runtime = editor.getRuntime();

    act(() => {
      rerender(
        <EditorWorkbench editor={editor} rendererFactory={rendererFactory} locale="zh-CN" />
      );
    });

    expect(editor.getRuntime()).toBe(runtime);
    expect(mountRuntime).toHaveBeenCalledTimes(1);
    expect(rendererDispose).not.toHaveBeenCalled();
    expect(editor.disposed).toBe(false);
    expect(screen.getByText("选择 无")).toBeTruthy();

    unmount();
  });

  it("searches descendants and restores collapsed branches without changing the scene", () => {
    const editor = createEditor();
    editor.dispatch({ type: "create-group", nodeId: "group-a", name: "Assembly" });
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot arm", asset: { id: "asset-a" }, parentId: "group-a" });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const hierarchy = within(screen.getByLabelText("Hierarchy"));
    const row = (label: string) => hierarchy.queryByRole("treeitem", { name: label });
    const before = editor.getSnapshot();
    fireEvent.click(hierarchy.getByLabelText("Collapse Assembly"));
    expect(row("Robot arm")).toBeNull();
    fireEvent.change(hierarchy.getByLabelText("Search hierarchy"), { target: { value: "  ROBOT  " } });
    expect(row("Assembly")).toBeTruthy();
    expect(row("Robot arm")).toBeTruthy();
    fireEvent.change(hierarchy.getByLabelText("Search hierarchy"), { target: { value: "absent" } });
    expect(hierarchy.getByText("No matching nodes")).toBeTruthy();
    fireEvent.change(hierarchy.getByLabelText("Search hierarchy"), { target: { value: "" } });
    expect(row("Robot arm")).toBeNull();
    fireEvent.click(hierarchy.getByLabelText("Expand Assembly"));
    expect(row("Robot arm")).toBeTruthy();
    expect(editor.getSnapshot()).toEqual(before);
  });

  it("synchronizes modifier selection and reveals a selected imported descendant", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot", asset: {
      id: "asset-a", metadata: attachGlbImportManifestMetadata(undefined, createWorkbenchManifest({ twoSlots: true }))
    }, expandImportedTargets: true });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const hierarchy = within(screen.getByLabelText("Hierarchy"));
    const imported = Object.values(editor.getSnapshot().nodes).find((node) => node.kind === "imported" && node.source.kind === "node")!;
    const importedButton = () => hierarchy.getByRole("treeitem", { name: imported.name });
    fireEvent.click(hierarchy.getByLabelText("Expand Robot"));
    fireEvent.click(hierarchy.getByText("Robot"));
    fireEvent.click(importedButton(), { ctrlKey: true });
    expect(editor.getSnapshot().selection.nodeIds).toEqual(["object-a", imported.id]);
    expect(screen.getByText("Selection 2 nodes")).toBeTruthy();
    expect(importedButton().getAttribute("aria-selected")).toBe("true");
    fireEvent.click(importedButton(), { metaKey: true });
    expect(editor.getSnapshot().selection.nodeIds).toEqual(["object-a"]);
    fireEvent.click(importedButton(), { shiftKey: true });
    expect(editor.getSnapshot().selection.nodeIds).toEqual(["object-a", imported.id]);
    fireEvent.click(importedButton(), { altKey: true });
    expect(editor.getSnapshot().selection.nodeIds).toEqual(["object-a"]);
    fireEvent.click(hierarchy.getByLabelText("Collapse Robot"));
    act(() => { editor.dispatch({ type: "select-node", nodeId: imported.id }); });
    expect(importedButton().getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText(`Selection ${imported.name}`)).toBeTruthy();
    expect(screen.getByLabelText("Position X")).toBeTruthy();
    clickToolbarCommand("Clear selection");
    expect(editor.getSnapshot().selection.nodeIds).toEqual([]);
    expect(importedButton().getAttribute("aria-selected")).toBe("false");
  });

  it("focuses a double-clicked row through the existing runtime camera", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot", asset: { id: "asset-a" } });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const frame = vi.spyOn(editor.getRuntime()!, "frameSelected");
    fireEvent.doubleClick(within(screen.getByLabelText("Hierarchy")).getByText("Robot"));
    expect(editor.getSnapshot().selection.nodeId).toBe("object-a");
    expect(frame).toHaveBeenCalledOnce();
  });

  it("keeps light and camera hierarchy selection and search drafts across locale changes", () => {
    const editor = createEditor();
    editor.dispatch({ type: "add-light", light: { id: "light-a", name: "Key light", kind: "point" } });
    editor.dispatch({ type: "create-camera-view", view: { id: "camera-a", name: "Front view" } });
    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const hierarchy = within(screen.getByLabelText("Hierarchy"));
    fireEvent.click(hierarchy.getByText("Key light"));
    expect(editor.getSnapshot().nodes[editor.getSnapshot().selection.nodeId!].kind).toBe("light");
    expect(screen.getByText("Selection Key light")).toBeTruthy();
    fireEvent.click(hierarchy.getByText("Front view"));
    expect(editor.getSnapshot().nodes[editor.getSnapshot().selection.nodeId!].kind).toBe("camera");
    expect(screen.getByText("Selection Front view")).toBeTruthy();
    fireEvent.change(hierarchy.getByLabelText("Search hierarchy"), { target: { value: "Front" } });
    const before = editor.getSnapshot();
    const runtime = editor.getRuntime();
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "zh-CN" } });
    expect((screen.getByLabelText("搜索层级") as HTMLInputElement).value).toBe("Front");
    expect(screen.getByText("选择 Front view")).toBeTruthy();
    expect(editor.getSnapshot()).toEqual(before);
    expect(editor.getRuntime()).toBe(runtime);
    fireEvent.change(screen.getByLabelText("搜索层级"), { target: { value: "absent" } });
    expect(screen.getByText("没有匹配的节点")).toBeTruthy();
  });

  it("selects hierarchy rows through core node selection and updates inspector and status", () => {
    const editor = createEditor();
    editor.dispatch({ type: "create-group", nodeId: "group-a", name: "Assembly" });
    editor.dispatch({ type: "import-glb", objectId: "object-a", name: "Robot arm", asset: { id: "asset-a", label: "robot.glb" }, parentId: "group-a" });

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    fireEvent.click(screen.getByText("Robot arm"));

    expect(editor.getSnapshot().selection.nodeId).toBe("object-a");
    expect(screen.getByText("Selection Robot arm")).toBeTruthy();
    expect((screen.getByLabelText("Position X") as HTMLInputElement).value).toBe("0");
  });

  it("edits material slots through the default Workbench inspector", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "import-glb",
      objectId: "object-a",
      name: "Panel",
      asset: {
        id: "asset-a",
        label: "panel.glb",
        metadata: attachGlbImportManifestMetadata(undefined, createWorkbenchManifest({ twoSlots: true }))
      },
      expandImportedTargets: true
    });
    editor.dispatch({ type: "select-node", nodeId: "object-a" });
    const slotId = getWorkbenchSlotIds(editor)[1]!;

    render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    fireEvent.click(screen.getByRole("tab", { name: "Material" }));
    fireEvent.click(screen.getByLabelText(/Screen/));
    setInspectorColor(screen.getByLabelText("Base color"), "#336699");

    expect(editor.getSnapshot().materials.assignments[`material-slot:object-a:${slotId}`]).toMatchObject({
      target: { kind: "material-slot", objectId: "object-a", slotId }
    });
    expect(editor.getSnapshot().materials.assignments["object:object-a"]).toBeUndefined();
    expect(JSON.stringify(editor.getSnapshot())).not.toContain("ek-material-target");
  });

  it("supports explicit left/right region overrides while keeping sidePanel compatible", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });

    const { rerender } = render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        leftPanel={({ assets, project, snapshot }) => (
          <span>
            Left {Object.keys(snapshot.assets).length}:{project.exportProject().ok ? "exportable" : "blocked"}:{typeof assets.replaceAsset}
          </span>
        )}
        rightPanel={({ inspector }) => <span>Right {inspector.selection.count}</span>}
        sidePanel={() => <span>Legacy side content</span>}
      />
    );

    expect(screen.getByText("Left 1:blocked:function")).toBeTruthy();
    expect(screen.getByText("Right 0")).toBeTruthy();
    expect(screen.queryByText("Legacy side content")).toBeNull();
    expect(screen.queryByText("Hierarchy")).toBeNull();
    expect(screen.queryByText("Transform")).toBeNull();

    rerender(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        sidePanel={({ selection, history, transform, camera, problems }) => (
          <span>
            Side {selection.count}:{history.undoCount}:{transform.mode}:{camera.ready ? "ready" : "missing"}:{problems.totalCount}
          </span>
        )}
        rightPanel={({ editor }) => <span>Custom right {editor.disposed ? "disposed" : "usable"}</span>}
      />
    );

    expect(screen.getByText("Side 0:1:translate:ready:0")).toBeTruthy();
    expect(screen.getByText("Custom right usable")).toBeTruthy();
  });

  it("can hide the default toolbar while preserving extension regions", () => {
    const editor = createEditor();

    render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        showDefaultToolbar={false}
        toolbar={({ runtimeReady }) => <span>Runtime {runtimeReady ? "ready" : "missing"}</span>}
      />
    );

    expect(screen.queryByTitle("Move mode")).toBeNull();
    expect(screen.getAllByText("Runtime ready").length).toBeGreaterThan(0);
  });

  it("routes light list choices through node selection and exposes node-aware context", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });
    editor.dispatch({ type: "add-light", light: { id: "light-a", kind: "ambient" } });
    editor.dispatch({ type: "add-light", light: { id: "light-b", kind: "point" } });

    render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        status={({ activeLightId, selectedNodeId, selectedNodeKind, selectedObjectId, selectedLightId }) => (
          <span>
            Active {activeLightId ?? "none"} · Node {selectedNodeId}:{selectedNodeKind} · Object {selectedObjectId ?? "none"} · Light {selectedLightId ?? "none"}
          </span>
        )}
      />
    );

    expect(screen.getByText(/Active none .* Node object-a:object .* Object object-a .* Light none/)).toBeTruthy();

    const pointLightButton = screen.getByLabelText("Inspector panel").querySelector('[data-node-id="light-b"]');
    expect(pointLightButton).toBeTruthy();
    fireEvent.click(pointLightButton as HTMLElement);

    expect(editor.getSnapshot().selection).toMatchObject({
      nodeId: "light-b",
      nodeIds: ["light-b"],
      objectId: null,
      objectIds: []
    });
    expect(screen.getByText(/Active light-b .* Node light-b:light .* Object none .* Light light-b/)).toBeTruthy();
  });

  it("keeps setActiveLightId as a compatibility selector for light nodes only", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });
    editor.dispatch({ type: "add-light", light: { id: "light-a", kind: "ambient" } });

    render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
        status={({ setActiveLightId }) => (
          <>
            <button onClick={() => setActiveLightId(null)}>Clear light focus</button>
            <button onClick={() => setActiveLightId("light-a")}>Focus light</button>
          </>
        )}
      />
    );

    fireEvent.click(screen.getByText("Clear light focus"));
    expect(editor.getSnapshot().selection.nodeId).toBe("object-a");

    fireEvent.click(screen.getByText("Focus light"));
    expect(editor.getSnapshot().selection.nodeId).toBe("light-a");

    fireEvent.click(screen.getByText("Clear light focus"));
    expect(editor.getSnapshot().selection.nodeId).toBeNull();
  });

  it("forwards runtime options to the core viewport boundary", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    const resolver = new AssetResolverBridge((asset) => asset.kind === "glb" ? { uri: "/box.glb" } : null);
    const loader: EditorRuntimeOptions["loader"] = { load: vi.fn(async () => new Group()) };

    render(<EditorWorkbench editor={editor} resolver={resolver} loader={loader} rendererFactory={fakeRenderer} />);

    await act(async () => {
      await editor.getRuntime()?.project();
    });

    expect(loader.load).toHaveBeenCalledWith(expect.objectContaining({ uri: "/box.glb" }));
  });

  it("forwards interaction options and runtime readiness through workbench", () => {
    const editor = createEditor();
    const mountRuntime = vi.spyOn(editor, "mountRuntime");
    const runtimeReady = vi.fn();
    const interactions: EditorRuntimeOptions["interactions"] = {
      camera: { enableDamping: true },
      pointerSelection: true,
      marqueeSelection: { defaultMode: "add" },
      resize: true,
      selectionVisuals: true,
      transform: true
    };
    const { unmount } = render(
      <EditorWorkbench
        editor={editor}
        interactions={interactions}
        onRuntimeReady={runtimeReady}
        rendererFactory={fakeRenderer}
        status={({ runtimeReady }) => <span>Runtime {runtimeReady ? "ready" : "missing"}</span>}
      />
    );

    expect(mountRuntime).toHaveBeenCalledWith(expect.objectContaining({ interactions }));
    expect(runtimeReady).toHaveBeenCalledWith(expect.objectContaining({ disposed: false }));
    expect(screen.getAllByText("Runtime ready").length).toBeGreaterThan(0);

    unmount();

    expect(runtimeReady).toHaveBeenLastCalledWith(null);
    expect(editor.disposed).toBe(false);
  });

  it("keeps marquee selection off by default and enables it from the toolbar", () => {
    const editor = createEditor();
    const mountRuntime = vi.spyOn(editor, "mountRuntime");
    const { container, unmount } = render(
      <EditorWorkbench
        editor={editor}
        rendererFactory={fakeRenderer}
      />
    );

    expect(mountRuntime).toHaveBeenCalledWith(expect.objectContaining({
      interactions: expect.objectContaining({
        pointerSelection: true,
        marqueeSelection: false,
        viewportHelpers: true
      })
    }));
    const viewport = container.querySelector(".ek-workbench__viewport");
    expect(viewport).not.toBeNull();
    expect(screen.getByRole("button", { name: "Marquee" }).getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Marquee" }));

    expect(screen.getByRole("button", { name: "Marquee" }).getAttribute("aria-pressed")).toBe("true");
    expect(mountRuntime).toHaveBeenLastCalledWith(expect.objectContaining({
      interactions: expect.objectContaining({
        marqueeSelection: true
      })
    }));

    unmount();
  });

  it("exposes runtime problems through built-in UI and render context without serialization", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });

    render(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
        status={({ runtimeProblems }) => <span>Runtime problems {runtimeProblems.length}</span>}
      />
    );

    await act(async () => {
      await editor.getRuntime()?.project();
    });

    expect(await screen.findByText("Runtime problems 1")).toBeTruthy();
    expect(screen.getAllByText("Asset could not be resolved").length).toBeGreaterThan(0);
    expect(JSON.stringify(editor.serialize())).not.toContain("asset-unresolved");
  });

  it("routes problem-panel replacement files through the core project API", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    const replaceAsset = vi.spyOn(editor, "replaceAsset");

    render(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
      />
    );

    await act(async () => {
      await editor.getRuntime()?.project();
    });

    const input = document.querySelector(".ek-inspector-file-action input") as HTMLInputElement;
    const file = new File([new Uint8Array([1, 2, 3])], "box.glb", { type: "model/gltf-binary" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(replaceAsset).toHaveBeenCalledWith({
      assetId: "asset-a",
      source: file,
      label: "box.glb",
      mimeType: "model/gltf-binary"
    });
  });

  it("surfaces missing asset recovery in the default left panel", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a", label: "Missing box" } });
    const replaceAsset = vi.spyOn(editor, "replaceAsset");

    render(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
      />
    );

    await act(async () => {
      await editor.getRuntime()?.project();
    });

    openLeftPanelView("Assets 1");
    expect(await screen.findByLabelText("Missing asset recovery")).toBeTruthy();
    const recoveryPanel = screen.getByLabelText("Missing asset recovery");
    const input = recoveryPanel.querySelector("input") as HTMLInputElement;
    const file = new File([new Uint8Array([1, 2, 3])], "recovered.glb", { type: "model/gltf-binary" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(replaceAsset).toHaveBeenCalledWith({
      assetId: "asset-a",
      source: file,
      label: "recovered.glb",
      mimeType: "model/gltf-binary"
    });
    await waitFor(() => {
      expect(screen.queryByLabelText("Missing asset recovery")).toBeNull();
    });
    expect(within(screen.getByLabelText("Asset recovery status")).getByText("Replaced with recovered.glb")).toBeTruthy();
  });

  it("keeps stale overlapping missing-asset replacements from overwriting newer success feedback", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a", label: "Missing box" } });
    const replaceAssetOriginal = editor.replaceAsset.bind(editor);
    const first = createDeferred<Awaited<ReturnType<typeof editor.replaceAsset>>>();
    const replaceAsset = vi.spyOn(editor, "replaceAsset")
      .mockReturnValueOnce(first.promise);

    render(
      <EditorWorkbench
        editor={editor}
        resolver={new AssetResolverBridge(() => null)}
        rendererFactory={fakeRenderer}
      />
    );

    await act(async () => {
      await editor.getRuntime()?.project();
    });

    openLeftPanelView("Assets 1");
    const recoveryPanel = await screen.findByLabelText("Missing asset recovery");
    const input = recoveryPanel.querySelector("input") as HTMLInputElement;
    const firstFile = new File([new Uint8Array([1])], "first.glb", { type: "model/gltf-binary" });
    const secondFile = new File([new Uint8Array([2, 3])], "second.glb", { type: "model/gltf-binary" });

    fireEvent.change(input, { target: { files: [firstFile] } });
    fireEvent.change(input, { target: { files: [secondFile] } });

    expect(replaceAsset).toHaveBeenNthCalledWith(1, expect.objectContaining({ label: "first.glb" }));
    expect(replaceAsset).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.resolve(await replaceAssetOriginal({
        assetId: "asset-a",
        source: firstFile,
        label: "first.glb",
        mimeType: "model/gltf-binary"
      }));
      await first.promise;
    });

    await waitFor(() => expect(within(screen.getByLabelText("Asset recovery status")).getByText("Replaced with second.glb")).toBeTruthy());
    expect(replaceAsset).toHaveBeenNthCalledWith(2, expect.objectContaining({ label: "second.glb" }));
    expect(editor.getAssetWorkspacePayloads().find((item) => item.assetId === "asset-a")?.byteSize).toBe(2);
    expect(screen.queryByText("Replaced with first.glb")).toBeNull();
  });

  it("does not dispose a host-owned editor on unmount", () => {
    const editor = createEditor();
    const { unmount } = render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    unmount();

    expect(editor.disposed).toBe(false);
    expect(editor.getSnapshot().version).toBe(11);
  });

  it("disposes a shell-created editor when the workbench unmounts", async () => {
    let capturedEditor = createEditor();
    const { unmount } = render(
      <EditorWorkbench
        rendererFactory={fakeRenderer}
        toolbar={({ editor }) => {
          capturedEditor = editor;
          return null;
        }}
      />
    );

    unmount();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(capturedEditor.disposed).toBe(true);
  });

  it("balances runtime cleanup under React StrictMode", () => {
    const editor = createEditor();
    const rendererDispose = vi.fn();

    const { unmount } = render(
      <StrictMode>
        <EditorWorkbench editor={editor} rendererFactory={(container) => fakeRenderer(container, rendererDispose)} />
      </StrictMode>
    );

    unmount();

    expect(rendererDispose.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(editor.disposed).toBe(false);
    expect(editor.getRuntime()?.disposed ?? true).toBe(true);
  });

  it("keeps runtime ownership stable under StrictMode when locale changes", () => {
    const editor = createEditor();
    const rendererDispose = vi.fn();
    const mountRuntime = vi.spyOn(editor, "mountRuntime");
    const { rerender, unmount } = render(
      <StrictMode>
        <EditorWorkbench editor={editor} rendererFactory={(container) => fakeRenderer(container, rendererDispose)} locale="en" />
      </StrictMode>
    );
    const mountCallsBeforeLocaleChange = mountRuntime.mock.calls.length;

    rerender(
      <StrictMode>
        <EditorWorkbench editor={editor} rendererFactory={(container) => fakeRenderer(container, rendererDispose)} locale="zh-CN" />
      </StrictMode>
    );

    expect(mountRuntime.mock.calls.length).toBeLessThanOrEqual(mountCallsBeforeLocaleChange + 1);
    expect(editor.disposed).toBe(false);
    expect(screen.getByText("选择 无")).toBeTruthy();

    unmount();

    expect(editor.disposed).toBe(false);
  });

  it("keeps a shell-created editor alive during React StrictMode effect replay", async () => {
    let capturedEditor = createEditor();
    const { unmount } = render(
      <StrictMode>
        <EditorWorkbench
          rendererFactory={fakeRenderer}
          toolbar={({ editor }) => {
            capturedEditor = editor;
            return <span>Workbench ready</span>;
          }}
        />
      </StrictMode>
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(capturedEditor.disposed).toBe(false);

    unmount();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(capturedEditor.disposed).toBe(true);
  });

  it("keeps useWorkbench ownership explicit", () => {
    const editor = createEditor();
    const { result, unmount } = renderHookWithResult(() => useWorkbench({ editor }));

    expect(result().editor).toBe(editor);
    expect(result().ownsEditor).toBe(false);
    expect(result().exportProject().ok).toBe(true);

    unmount();
    expect(editor.disposed).toBe(false);
  });

  it("exposes Workbench i18n helpers from direct useWorkbench consumers", () => {
    const editor = createEditor();
    const { result, unmount } = renderHookWithResult(() => useWorkbench({ editor, locale: "zh-CN" }));

    expect(result().i18n.locale).toBe("zh-CN");
    expect(result().i18n.t("reactWorkbench.toolbar.project.open.label")).toBe("打开");
    expect(result().i18n.localeLabel("zh-CN")).toBe("简体中文");

    unmount();
  });

  it("refreshes useWorkbench asset workspace after payload-only replacement", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    const { result, unmount } = renderHookWithResult(() => useWorkbench({ editor }));

    expect(result().model.assets.workspace!.items.find((asset) => asset.id === "asset-a")?.payloadStatus).toBe("missing");
    await act(async () => {
      await editor.replaceAsset({ assetId: "asset-a", source: new Uint8Array([1, 2, 3]) });
    });

    expect(result().model.assets.workspace!.items.find((asset) => asset.id === "asset-a")?.payloadStatus).toBe("available");
    unmount();
  });
});

function fakeRenderer(container: HTMLElement, dispose: () => void = () => {}): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose
  };
}

function renderHookWithResult<T>(callback: () => T) {
  let value: T;
  function Harness() {
    value = callback();
    return null;
  }

  const view = render(<Harness />);
  return {
    ...view,
    result: () => value!
  };
}

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(reason?: unknown): void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function openLeftPanelView(label: string): void {
  fireEvent.click(screen.getByRole("button", { name: label }));
}

function mockObjectUrls(): {
  createObjectURL: ReturnType<typeof vi.fn>;
  revokeObjectURL: ReturnType<typeof vi.fn>;
  restore(): void;
} {
  let count = 0;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const createObjectURL = vi.fn(() => `blob:react-workbench-${count++}`);
  const revokeObjectURL = vi.fn();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  return {
    createObjectURL,
    revokeObjectURL,
    restore() {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  };
}

function createWorkbenchManifest(options: { twoSlots?: boolean } = {}) {
  return createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name: "Panel", mesh: 0 }],
          meshes: [{
            name: "Panel mesh",
            primitives: options.twoSlots
              ? [
                  { attributes: { POSITION: 0 }, material: 0 },
                  { attributes: { POSITION: 1 }, material: 1 }
                ]
              : [{ attributes: { POSITION: 0 }, material: 0 }]
          }],
          materials: options.twoSlots ? [{ name: "Body" }, { name: "Screen" }] : [{ name: "Red" }]
        }
      }
    }
  });
}

function getWorkbenchSlotIds(editor: ReturnType<typeof createEditor>) {
  return Object.values(editor.getSnapshot().nodes)
    .filter((node) => node.kind === "imported")
    .flatMap((node) => node.materialSlots?.map((slot) => slot.slotKey) ?? []);
}

function withPrimitivePath(manifest: ReturnType<typeof createWorkbenchManifest>, path: string) {
  const mesh = manifest.meshes[0]!;
  const primitive = mesh.primitives[0]!;
  return {
    ...manifest,
    meshes: [{
      ...mesh,
      primitives: [{
        ...primitive,
        path
      }]
    }]
  };
}

function createReplacementProblem(): ProjectProblem {
  return {
    id: "project:asset-unresolved",
    severity: "error",
    code: "asset-unresolved",
    source: "validation",
    target: { kind: "asset", assetId: "texture-a" },
    assetId: "texture-a",
    recoverability: "user-action",
    message: "Asset texture-a could not be resolved.",
    display: {
      title: "Asset could not be resolved",
      titleDescriptor: createMessageDescriptor({
        key: "problem.asset.unresolved.title",
        fallback: "Asset could not be resolved",
        values: { assetId: "texture-a", objectId: null }
      }),
      detail: "Asset texture-a is missing or unavailable.",
      detailDescriptor: createMessageDescriptor({
        key: "problem.asset.unresolved.detail",
        fallback: "Asset {assetId} is missing or unavailable.",
        values: { assetId: "texture-a", objectId: null }
      }),
      actionLabel: "Replace asset",
      actionLabelDescriptor: createMessageDescriptor({
        key: "problem.asset.unresolved.actionLabel",
        fallback: "Replace asset",
        values: { assetId: "texture-a", objectId: null }
      })
    }
  };
}

/**
 * Activates a workbench command by its tooltip title, opening the project menu or viewport menu
 * that holds it. Menu commands run on pointerup, so they are pressed the way a pointer presses them.
 */
const VIEWPORT_MENU_TITLES = ["Viewport helpers", "视口辅助", "Camera", "相机", "Node operations", "节点操作"];
const PROJECT_MENU_TITLES = ["Project actions", "项目操作"];

/**
 * Reads a command's pressed state by title, opening its menu when the command is a menu item.
 */
function toolbarCommand(title: string) {
  clickToolbarCommand(title, { activate: false });
  const command = screen.getByTitle(title);
  return {
    role: command.getAttribute("role"),
    pressed: command.getAttribute("aria-pressed"),
    checked: command.getAttribute("aria-checked"),
    disabled: command.getAttribute("aria-disabled")
  };
}

function clickToolbarCommand(title: string, { activate = true } = {}): void {
  // A menu renders its commands only while open, so a command that is not on screen yet is reached
  // through its trigger first: viewport triggers name their menu, and the project trigger is titled
  // after the menu it opens ("Project actions").
  if (screen.queryAllByTitle(title).length === 0) {
    for (const name of [...VIEWPORT_MENU_TITLES, ...PROJECT_MENU_TITLES]) {
      const trigger = screen.queryByTitle(name);
      if (trigger && trigger.getAttribute("aria-expanded") === "false") fireEvent.click(trigger);
      if (screen.queryAllByTitle(title).length > 0) break;
    }
  }
  const button = screen.getByTitle(title);
  if (button.getAttribute("role") === "menuitem" || button.getAttribute("role") === "menuitemcheckbox") {
    const panel = button.closest<HTMLElement>("[id]")!;
    const trigger = document.querySelector<HTMLElement>(`[aria-controls="${panel.id}"]`);
    if (trigger?.getAttribute("aria-expanded") === "false") fireEvent.click(trigger);
    if (!activate) return;
    fireEvent.click(button);
    // A closed menu hands focus back to its trigger; drop it so Escape stays a menu-level key.
    act(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
    return;
  }
  fireEvent.click(button);
}