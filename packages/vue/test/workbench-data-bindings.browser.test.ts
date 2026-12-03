import {
  attachGlbImportManifestMetadata,
  createEditor,
  createGlbImportManifest,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createApp, h, markRaw, type App } from "vue";
import EditorWorkbench from "../src/components/EditorWorkbench.vue";
import "../src/styles.css";

const host = document.createElement("div");
let editor: ReturnType<typeof createEditor>;
let app: App;

beforeEach(() => {
  editor = createSeedEditor();
  host.style.height = "700px";
  document.body.append(host);
  app = createApp({
    render: () => h(EditorWorkbench, {
      editor: markRaw(editor),
      locale: "en",
      rendererFactory: fakeRenderer
    })
  });
  app.mount(host);
});

afterEach(() => {
  app.unmount();
  editor.dispose();
  host.remove();
});

it("searches virtualized device lists, binds top-level and internal child nodes immediately, and undoes/unbinds cleanly", async () => {
  await page.getByRole("treeitem", { name: "Pump object" }).click();
  await page.getByRole("tab", { name: "Device data" }).click();

  await expect.element(page.getByRole("button", { name: "Start data preview" })).not.toBeInTheDocument();
  await page.getByRole("combobox", { name: "Data source" }).click();
  await page.getByRole("option", { name: "Plant API" }).click();

  const search = page.getByRole("combobox", { name: "Search by device name or ID" });
  await expect.element(search).toBeVisible();
  await search.click();
  await expect.element(page.getByRole("option", { name: /Water pump 0/ })).toBeVisible();
  expect(document.querySelectorAll('[role="option"]').length).toBeLessThan(100);

  await search.fill("pump-1999");
  await page.getByRole("option", { name: /Water pump 1999/ }).click();

  expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
    nodeId: "object-a",
    connectionId: "connection-a",
    deviceId: "pump-1999"
  });
  await expect.element(page.getByRole("region", { name: "Current binding" })).toHaveTextContent("Water pump 1999");

  await page.getByRole("button", { name: "Expand Pump object" }).click();
  await page.getByRole("treeitem", { name: "Impeller" }).click();
  const imported = Object.values(editor.getSnapshot().nodes).find((node) =>
    node.kind === "imported" && node.ownerObjectId === "object-a" && node.source.kind === "node"
  )!;
  await page.getByRole("combobox", { name: "Data source" }).click();
  await page.getByRole("option", { name: "Plant API" }).click();
  const childSearch = page.getByRole("combobox", { name: "Search by device name or ID" });
  await childSearch.click();
  await childSearch.fill("pump-42");
  await page.getByRole("option", { name: /Water pump 42/ }).click();

  expect(editor.getSnapshot().dataSources.bindings[imported.id]).toEqual({
    nodeId: imported.id,
    connectionId: "connection-a",
    deviceId: "pump-42"
  });

  await page.getByRole("button", { name: "Unbind" }).click();
  expect(editor.getSnapshot().dataSources.bindings[imported.id]).toBeUndefined();
  expect(editor.undo().snapshot.dataSources.bindings[imported.id]?.deviceId).toBe("pump-42");
});

function createSeedEditor() {
  const next = createEditor({
    executor: async (request) => {
      const path = new URL(request.url).pathname;
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(path === "/devices"
          ? Array.from({ length: 2000 }, (_, i) => ({ deviceId: `pump-${i}`, deviceName: `Water pump ${i}` }))
          : [{ deviceId: "pump-1999", runningStatus: 1, data: [] }])
      };
    }
  });
  const connection = next.dispatch({
    type: "create-data-connection",
    connection: {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);
  const imported = next.dispatch({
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
  return next;
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return { domElement: container.ownerDocument.createElement("canvas"), setSize() {}, render() {}, dispose() {} };
}
