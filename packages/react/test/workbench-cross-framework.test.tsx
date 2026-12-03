import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDataConfigProblems,
  buildSaveDataDeviceEndpointCommand,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  findBoundNodeIdsByDevice,
  getNodeDeviceBinding,
  listNodeDeviceBindings,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench } from "../src/components/EditorWorkbench";
import { decodeArchiveJson, defaultArchiveAdapter, encodeArchiveJson } from "../../core/src/project/archive-adapter";
import { PROJECT_SCENE_PATH } from "../../core/src/project/package-types";

/**
 * Cross-framework React Workbench handoff contract (mirror of the Vue suite):
 * - A v11 `.ek3d` project authored in another host (with standard dual
 *   endpoints, top-level GLB object binding, GLB internal child node binding,
 *   and a data display card) opens in the React Workbench, reports reconnect
 *   when credentials are absent, stays editable, and repairs in place via
 *   `setHostCapabilities()`.
 * - v11 JSON snapshots and cross-editor clipboard copy-paste (including GLB
 *   internal child node bindings) round-trip losslessly without leaking secrets
 *   or runtime metadata.
 * - Packages with missing or incomplete-endpoint data sources open non-fatally
 *   with repairable warnings instead of failing project open.
 */
describe("React Workbench receives a v11 project authored in another host", () => {
  let editor: ReturnType<typeof createEditor> | null = null;
  let unmount: (() => void) | null = null;

  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    unmount?.();
    unmount = null;
    editor?.dispose();
    editor = null;
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("opens a foreign v11 project, reports the reconnect, preserves top-level + child bindings, and repairs via host capabilities", async () => {
    const { bytes: packageBytes, childNodeId } = authoredProjectPackage();
    const urls: string[] = [];
    editor = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: false }] });
    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} rightPanel={() => null} />);
    unmount = view.unmount;

    await openPackage(packageBytes, "handoff.ek3d");

    expect(projectStatus().getAttribute("data-tone")).toBe("warning");
    expect(projectStatus().textContent).toMatch(/reconnection required/i);
    expect(getNodeDeviceBinding(editor.getSnapshot(), "plant-pump")).toEqual({
      nodeId: "plant-pump",
      connectionId: "plant-api",
      deviceId: "pump-01"
    });
    expect(getNodeDeviceBinding(editor.getSnapshot(), childNodeId)).toEqual({
      nodeId: childNodeId,
      connectionId: "plant-api",
      deviceId: "impeller-01"
    });
    expect(findBoundNodeIdsByDevice(editor.getSnapshot(), "plant-api", "impeller-01")).toEqual([childNodeId]);
    expect(editor.getSnapshot().dataSources.connections["plant-api"]).toMatchObject({
      name: "Plant API",
      auth: { kind: "bearer", credentialRef: "plant-token" }
    });

    // Data panel opens for repair with standard dual endpoints only (no legacy query rows or preview button).
    fireEvent.click(screen.getByRole("button", { name: /^Data \d+$/ }));
    const dataPanel = await waitFor(() => {
      const panel = document.querySelector(".ek-workbench__data-panel") as HTMLElement | null;
      expect(panel).toBeTruthy();
      return panel!;
    });
    expect(await within(dataPanel).findByText("Plant API")).toBeTruthy();
    expect(within(dataPanel).getByRole("button", { name: "Configure device list for Plant API" })).toBeTruthy();
    expect(within(dataPanel).getByRole("button", { name: "Configure device realtime data for Plant API" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start data preview" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Test request/i })).toBeNull();

    // Host repairs capabilities in place while the project remains open.
    act(() => {
      editor!.getDataService().setHostCapabilities({
        executor: async (request) => {
          urls.push(request.url);
          const headers: Record<string, string> = { ...request.headers };
          if (request.credentialRef === "plant-token") headers.Authorization = "Bearer plant-secret";
          if (request.url.endsWith("/devices")) {
            return okListResponse();
          }
          return okRealtimeResponse();
        },
        credentials: [{ ref: "plant-token", label: "Plant token", available: true }]
      });
    });

    await act(async () => {
      await editor!.getDataService().refreshDeviceRealtime("plant-api");
    });

    const liveOwner = editor.getDataService().getNodeDeviceRealtime("plant-pump");
    expect(liveOwner.status).toBe("ready");
    expect(liveOwner.device?.deviceId).toBe("pump-01");
    expect(liveOwner.data.find((field) => field.key === "temperature")?.value).toBe(41.5);

    const liveChild = editor.getDataService().getNodeDeviceRealtime(childNodeId);
    expect(liveChild.status).toBe("ready");
    expect(liveChild.device?.deviceId).toBe("impeller-01");
    expect(liveChild.data.find((field) => field.key === "vibration")?.value).toBe(2.4);
    expect(urls.some((url) => url.endsWith("/realtime"))).toBe(true);

    // Durable snapshot carries credentialRef only, never secrets or runtime metadata.
    expect(editor.getSnapshot().dataSources.connections["plant-api"]?.auth).toEqual({
      kind: "bearer",
      credentialRef: "plant-token"
    });
    const serialized = JSON.stringify(editor.serialize());
    expect(serialized).not.toContain("plant-secret");
    expect(serialized).not.toContain("runningStatusEnum");
    expect(serialized).not.toContain("Impeller sensor");
  }, 20000);

  it("round-trips v11 snapshots and cross-editor clipboard payloads including GLB internal child bindings", async () => {
    const { snapshot: foreignSnapshot, childNodeId } = authoredProjectPackage();
    const foreign = createEditor({
      snapshot: foreignSnapshot,
      credentials: [{ ref: "plant-token", label: "Plant token", available: true }]
    });

    // 1. v11 snapshot serialize/restore inside React Workbench preserves all connections, bindings, and cards.
    editor = createEditor({
      snapshot: foreign.serialize(),
      credentials: [{ ref: "plant-token", label: "Plant token", available: true }]
    });
    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} rightPanel={() => null} />);
    unmount = view.unmount;

    expect(editor.getSnapshot().version).toBe(11);
    expect(editor.getSnapshot().dataSources).toEqual(foreign.getSnapshot().dataSources);
    expect(listNodeDeviceBindings(editor.getSnapshot())).toEqual([
      { nodeId: "plant-pump", connectionId: "plant-api", deviceId: "pump-01" },
      { nodeId: childNodeId, connectionId: "plant-api", deviceId: "impeller-01" }
    ]);

    // 2. Cross-editor clipboard copy from foreign editor -> paste into a fresh React-hosted editor
    // carries the GLB top-level object, its internal child node, both device bindings, and the data source.
    foreign.dispatch({ type: "select-node", nodeId: "plant-pump" });
    const clipboardPayload = foreign.operations.copy();
    expect(clipboardPayload).not.toBeNull();
    expect(JSON.stringify(clipboardPayload)).not.toContain("plant-secret");

    unmount();
    unmount = null;
    editor.dispose();

    editor = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: true }] });
    // Target host has the shared GLB asset registered before receiving the cross-editor clipboard paste.
    const sourceAsset = foreign.getSnapshot().assets["plant-pump-model"]!;
    expect(editor.dispatch({
      type: "register-asset",
      asset: {
        ...sourceAsset,
        source: new Uint8Array([103, 108, 84, 70])
      }
    }).ok).toBe(true);
    const receiverView = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} rightPanel={() => null} />);
    unmount = receiverView.unmount;

    act(() => {
      const pasted = editor!.operations.paste(clipboardPayload!);
      expect(pasted.ok, pasted.error).toBe(true);
    });

    const pastedSnap = editor.getSnapshot();
    expect(pastedSnap.dataSources.connections["plant-api"]).toEqual(foreign.getSnapshot().dataSources.connections["plant-api"]);
    const pastedObject = Object.values(pastedSnap.nodes).find((node) => node.kind === "object" && node.name === "Plant pump");
    const pastedChild = Object.values(pastedSnap.nodes).find((node) => node.kind === "imported" && node.source.kind === "node");
    expect(pastedObject).toBeDefined();
    expect(pastedChild).toBeDefined();
    expect(getNodeDeviceBinding(pastedSnap, pastedObject!.id)).toEqual({
      nodeId: pastedObject!.id,
      connectionId: "plant-api",
      deviceId: "pump-01"
    });
    expect(getNodeDeviceBinding(pastedSnap, pastedChild!.id)).toEqual({
      nodeId: pastedChild!.id,
      connectionId: "plant-api",
      deviceId: "impeller-01"
    });

    // Re-exporting from React and restoring back into another editor stays byte-for-byte consistent on dataSources.
    const exportedBack = editor.exportProject().packageBytes as Uint8Array;
    const roundTrip = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: true }] });
    const restored = roundTrip.importProject(new Uint8Array(exportedBack));
    expect(restored.ok).toBe(true);
    expect(restored.outcome).toMatchObject({ kind: "none", missingCredentialCount: 0 });
    expect(roundTrip.getSnapshot().dataSources).toEqual(pastedSnap.dataSources);

    roundTrip.dispose();
    foreign.dispose();
  }, 20000);

  it("reports missing data sources as non-fatal repairable config damage, not a failed project open", async () => {
    const { bytes } = authoredProjectPackage();
    const broken = stripConnectionFromPackage(bytes);
    editor = createEditor({ credentials: [] });
    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} rightPanel={() => null} />);
    unmount = view.unmount;

    await openPackage(broken, "missing-connection.ek3d");

    const status = projectStatus();
    expect(status.getAttribute("data-tone")).toBe("error");
    expect(status.textContent).toMatch(/damaged/i);
    expect(status.textContent).not.toMatch(/Project open failed/i);
    expect(editor.getSnapshot().objects["plant-pump"]).toBeDefined();
    expect(Object.keys(editor.getSnapshot().dataSources.bindings)).toHaveLength(2);
    expect(buildDataConfigProblems(editor.getSnapshot()).some((problem) => problem.code === "config-connection-missing")).toBe(true);
  }, 20000);

  it("opens packages with incomplete-endpoint data sources non-fatally with warnings and allows endpoint repair", async () => {
    const { bytes, childNodeId } = authoredProjectPackage();
    const incomplete = stripRealtimeEndpointFromPackage(bytes);
    editor = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: true }] });
    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} rightPanel={() => null} />);
    unmount = view.unmount;

    await openPackage(incomplete, "incomplete-endpoints.ek3d");

    const status = projectStatus();
    expect(status.textContent).toMatch(/damaged/i);
    expect(status.textContent).not.toMatch(/Project open failed/i);
    expect(editor.getSnapshot().objects["plant-pump"]).toBeDefined();
    expect(getNodeDeviceBinding(editor.getSnapshot(), "plant-pump")?.deviceId).toBe("pump-01");
    expect(getNodeDeviceBinding(editor.getSnapshot(), childNodeId)?.deviceId).toBe("impeller-01");
    expect(
      buildDataConfigProblems(editor.getSnapshot()).some((problem) => problem.code === "config-connection-endpoints-incomplete")
    ).toBe(true);

    // Repairing the missing deviceRealtime endpoint clears the incomplete-endpoint diagnostic.
    const repair = buildSaveDataDeviceEndpointCommand(editor.getSnapshot(), "plant-api", "deviceRealtime", {
      method: "GET",
      readOnly: true,
      path: "/realtime",
      parameters: []
    });
    expect(repair.ok).toBe(true);
    act(() => {
      if (repair.ok) {
        expect(editor!.dispatch(repair.command).ok).toBe(true);
      }
    });
    expect(
      buildDataConfigProblems(editor.getSnapshot()).some((problem) => problem.code === "config-connection-endpoints-incomplete")
    ).toBe(false);
  }, 20000);
});

/** Remove the saved connection so the bindings dangle, keeping everything else intact. */
function stripConnectionFromPackage(bytes: Uint8Array): Uint8Array {
  const entries = defaultArchiveAdapter.read(bytes);
  const sceneEntry = entries.find((entry) => entry.path === PROJECT_SCENE_PATH)!;
  const scene = decodeArchiveJson(sceneEntry.bytes) as {
    dataSources: { connections: Record<string, unknown> };
  };
  scene.dataSources.connections = {};
  return defaultArchiveAdapter.write(entries.map((entry) => entry.path === PROJECT_SCENE_PATH
    ? { path: entry.path, bytes: encodeArchiveJson(scene) }
    : entry));
}

/** Remove `deviceRealtime` from the saved connection so its dual endpoints are incomplete. */
function stripRealtimeEndpointFromPackage(bytes: Uint8Array): Uint8Array {
  const entries = defaultArchiveAdapter.read(bytes);
  const sceneEntry = entries.find((entry) => entry.path === PROJECT_SCENE_PATH)!;
  const scene = decodeArchiveJson(sceneEntry.bytes) as {
    dataSources: {
      connections: Record<string, { deviceEndpoints?: Record<string, unknown> }>;
    };
  };
  delete scene.dataSources.connections["plant-api"]?.deviceEndpoints?.deviceRealtime;
  return defaultArchiveAdapter.write(entries.map((entry) => entry.path === PROJECT_SCENE_PATH
    ? { path: entry.path, bytes: encodeArchiveJson(scene) }
    : entry));
}

function authoredProjectPackage(): { bytes: Uint8Array; snapshot: ReturnType<ReturnType<typeof createEditor>["serialize"]>; childNodeId: string } {
  const source = createEditor();
  const connection = source.dispatch({
    type: "create-data-connection",
    connection: {
      id: "plant-api",
      name: "Plant API",
      baseUrl: "https://plant.example.test/__fixtures__/http-data-source",
      auth: { kind: "bearer", credentialRef: "plant-token" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);
  const imported = source.dispatch({
    type: "import-glb",
    objectId: "plant-pump",
    name: "Plant pump",
    expandImportedTargets: true,
    asset: {
      id: "plant-pump-model",
      source: new Uint8Array([103, 108, 84, 70]),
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
  const childNode = Object.values(source.getSnapshot().nodes).find((node) =>
    node.kind === "imported" && node.ownerObjectId === "plant-pump" && node.source.kind === "node"
  );
  if (!childNode) throw new Error("Expected an imported child node.");

  const ownerBinding = buildSaveNodeDeviceBindingCommand(source.getSnapshot(), {
    nodeId: "plant-pump",
    connectionId: "plant-api",
    deviceId: "pump-01"
  });
  if (!ownerBinding.ok) throw new Error(ownerBinding.problems.map((problem) => problem.message).join("\n"));
  if (!source.dispatch(ownerBinding.command).ok) throw new Error("Failed to save owner binding.");

  const childBinding = buildSaveNodeDeviceBindingCommand(source.getSnapshot(), {
    nodeId: childNode.id,
    connectionId: "plant-api",
    deviceId: "impeller-01"
  });
  if (!childBinding.ok) throw new Error(childBinding.problems.map((problem) => problem.message).join("\n"));
  if (!source.dispatch(childBinding.command).ok) throw new Error("Failed to save child binding.");

  if (!source.dispatch({
    type: "create-data-display",
    nodeId: "card-temp",
    name: "Plant pump · Temperature",
    source: { connectionId: "plant-api", deviceId: "pump-01", fieldKey: "temperature" }
  }).ok) {
    throw new Error("Failed to create data display card.");
  }

  const snapshot = source.serialize();
  const bytes = source.exportProject().packageBytes;
  if (!(bytes instanceof Uint8Array)) throw new Error("Expected a synchronous project package.");
  source.dispose();
  return { bytes, snapshot, childNodeId: childNode.id };
}

function okListResponse() {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([
      { deviceId: "pump-01", deviceName: "Plant pump" },
      { deviceId: "impeller-01", deviceName: "Impeller sensor" }
    ])
  };
}

function okRealtimeResponse() {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([
      {
        deviceId: "pump-01",
        runningStatus: 1,
        runningStatusEnum: [{ value: 1, desc: "Running" }],
        data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: 41.5, unit: "°C" }]
      },
      {
        deviceId: "impeller-01",
        runningStatus: 1,
        runningStatusEnum: [{ value: 1, desc: "Spinning" }],
        data: [{ key: "vibration", desc: "Vibration", valueType: "number", value: 2.4, unit: "mm/s" }]
      }
    ])
  };
}

async function openPackage(bytes: Uint8Array, fileName: string): Promise<void> {
  const fileInput = document.querySelector(".ek-workbench__file-input") as HTMLInputElement;
  fireEvent.change(fileInput, { target: { files: [new File([bytes], fileName, { type: "application/octet-stream" })] } });
  await waitFor(() => expect(projectStatus().textContent).not.toMatch(/Opening/));
}

function projectStatus(): HTMLElement {
  return document.querySelector(".ek-workbench__toolbar-status") as HTMLElement;
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}
