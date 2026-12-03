import React, { act } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDeleteNodeDeviceBindingCommand,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench } from "../src/components/EditorWorkbench";

describe("React data source references", () => {
  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("blocks deleting a data source referenced by top-level and internal child device bindings and re-enables delete once unbound", () => {
    const editor = createSeedEditor();
    const imported = Object.values(editor.getSnapshot().nodes).find((node) =>
      node.kind === "imported" && node.ownerObjectId === "object-a" && node.source.kind === "node"
    )!;
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, imported.id, "pump-02");

    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    openDataPanel();

    const deleteConnection = screen.getByRole("button", { name: "Delete Plant API" }) as HTMLButtonElement;
    expect(deleteConnection.disabled).toBe(true);
    expect(screen.getByText("2 device bindings")).toBeTruthy();
    expect(screen.getByText("Remove the device bindings using this data source first.")).toBeTruthy();
    expect(screen.getByText(/Applied to Pump object.*Impeller|Applied to Impeller.*Pump object/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Test request/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit query/i })).toBeNull();

    view.rerender(<EditorWorkbench editor={editor} locale="zh-CN" rendererFactory={fakeRenderer} />);
    expect(screen.getByText("2 个设备绑定")).toBeTruthy();
    expect(screen.getByText("请先移除引用该数据源的设备绑定。")).toBeTruthy();

    act(() => {
      const delA = buildDeleteNodeDeviceBindingCommand(editor.getSnapshot(), "object-a");
      if (!delA.ok) throw new Error(delA.problems.map((p) => p.message).join("\n"));
      expect(editor.dispatch(delA.command).ok).toBe(true);
      const delChild = buildDeleteNodeDeviceBindingCommand(editor.getSnapshot(), imported.id);
      if (!delChild.ok) throw new Error(delChild.problems.map((p) => p.message).join("\n"));
      expect(editor.dispatch(delChild.command).ok).toBe(true);
    });

    view.rerender(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    expect((screen.getByRole("button", { name: "Delete Plant API" }) as HTMLButtonElement).disabled).toBe(false);

    view.unmount();
    editor.dispose();
  });

  it("blocks deleting a data source referenced by data display cards and shows card reference count", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000
      }
    });
    editor.dispatch({
      type: "create-data-display",
      nodeId: "card-1",
      name: "Pump 1 · Temperature",
      source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: "temperature" }
    });
    editor.dispatch({
      type: "create-data-display",
      nodeId: "card-2",
      name: "Pump 1 · Status",
      source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: null }
    });
    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    openDataPanel();

    const deleteButton = screen.getByRole("button", { name: "Delete Plant API" }) as HTMLButtonElement;
    expect(deleteButton.disabled).toBe(true);
    expect(screen.getByText("2 data display cards")).toBeTruthy();
    expect(screen.getByText("Remove the data display cards using this data source first.")).toBeTruthy();

    view.rerender(<EditorWorkbench editor={editor} locale="zh-CN" rendererFactory={fakeRenderer} />);
    expect(screen.getByText("2 张数据展示卡片")).toBeTruthy();
    expect(screen.getByText("请先移除引用该数据源的数据展示卡片。")).toBeTruthy();

    view.unmount();
    editor.dispose();
  });

  it("shows combined delete protection guidance when both device bindings and data display cards reference a data source", () => {
    const editor = createSeedEditor();
    saveBinding(editor, "object-a", "pump-01");
    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-1",
      name: "Pump 1 · Temperature",
      source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: "temperature" }
    }).ok).toBe(true);

    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    openDataPanel();

    const deleteButton = screen.getByRole("button", { name: "Delete Plant API" }) as HTMLButtonElement;
    expect(deleteButton.disabled).toBe(true);
    expect(screen.getByText("1 device binding")).toBeTruthy();
    expect(screen.getByText("1 data display card")).toBeTruthy();
    expect(screen.getByText("Remove the device bindings and data display cards using this data source first.")).toBeTruthy();

    view.rerender(<EditorWorkbench editor={editor} locale="zh-CN" rendererFactory={fakeRenderer} />);
    expect(screen.getByText("1 个设备绑定")).toBeTruthy();
    expect(screen.getByText("1 张数据展示卡片")).toBeTruthy();
    expect(screen.getByText("请先移除引用该数据源的设备绑定和数据展示卡片。")).toBeTruthy();

    view.unmount();
    editor.dispose();
  });

  it("tells the user that a duplicated object stays linked to the same device", () => {
    const editor = createSeedEditor();
    saveBinding(editor, "object-a", "pump-01");
    const view = render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);

    fireEvent.click(screen.getByTitle("Pump object"));
    fireEvent.click(screen.getByRole("button", { name: "Node operations" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Duplicate/ }));

    const bindings = editor.getSnapshot().dataSources.bindings;
    expect(Object.keys(bindings)).toHaveLength(2);
    expect(Object.values(bindings).map((binding) => binding.deviceId)).toEqual(["pump-01", "pump-01"]);
    expect(screen.getByText(
      "This copy stays linked to the same device: pump-01. Change it in Device data if needed."
    )).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(
      "This copy stays linked to the same device: pump-01. Change it in Device data if needed."
    )).toBeNull();
    view.unmount();
    editor.dispose();
  });
});

function createSeedEditor() {
  const editor = createEditor();
  const conn = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
      }
    }
  });
  if (!conn.ok) throw new Error(conn.error);
  const imported = editor.dispatch({
    type: "import-glb",
    objectId: "object-a",
    name: "Pump object",
    expandImportedTargets: true,
    asset: {
      id: "asset-a",
      metadata: attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              nodes: [{ name: "Impeller", mesh: 0 }],
              meshes: [{ name: "ImpellerMesh", primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
              materials: [{ name: "Default" }]
            }
          }
        }
      }))
    }
  });
  if (!imported.ok) throw new Error(imported.error);
  return editor;
}

function saveBinding(
  editor: ReturnType<typeof createEditor>,
  nodeId: string,
  deviceId: string
): void {
  const result = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId,
    connectionId: "connection-a",
    deviceId
  });
  if (!result.ok) throw new Error(result.problems.map((problem) => problem.message).join("\n"));
  const dispatched = editor.dispatch(result.command);
  if (!dispatched.ok) throw new Error(dispatched.error);
}

function openDataPanel(): void {
  const navigation = within(screen.getByLabelText("Workspace views"));
  fireEvent.click(navigation.getByRole("button", { name: /^Data \d/ }));
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}
