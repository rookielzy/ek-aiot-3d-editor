import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  type DataRequestDescriptor,
  type DataRequestExecutor,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench } from "../src/components/EditorWorkbench";

describe("same-origin HTTP data source smoke", () => {
  let host: HTMLElement | null = null;
  let root: Root | null = null;
  let editor: ReturnType<typeof createEditor> | null = null;

  afterEach(() => {
    root?.unmount();
    editor?.dispose();
    host?.remove();
    root = null;
    editor = null;
    host = null;
  });

  it("saves and reopens both standard device endpoints and tests them independently", async () => {
    const requests: string[] = [];
    editor = createEditor({
      executor: async (request) => {
        const url = new URL(request.url);
        requests.push(url.pathname + url.search);
        const response = await fetch(request.url, { method: request.method, headers: request.headers, signal: request.signal });
        return {
          status: response.status,
          contentType: response.headers.get("content-type"),
          body: await response.text()
        };
      }
    });
    expect(editor.dispatch({
      type: "create-data-connection",
      connection: {
        name: "Standard API",
        baseUrl: `${window.location.origin}/__fixtures__/http-data-source`,
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      }
    }).ok).toBe(true);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} rightPanel={() => null} />);
    await waitFor(() => expect(button(host!, "Data", true)).toBeTruthy());
    await userEvent.click(button(host, "Data", true)!);

    const endpoints = [
      { action: "Configure device list for Standard API", path: "/standard-device-list", tag: "plant north" },
      { action: "Configure device realtime data for Standard API", path: "/standard-device-realtime" }
    ];
    for (const endpoint of endpoints) {
      await userEvent.click(await waitForButton(host, endpoint.action));
      await userEvent.fill(field(host, "Request path"), endpoint.path);
      if (endpoint.tag) {
        await userEvent.click(await waitForButton(host, "Add parameter"));
        await userEvent.fill(field(host, "Parameter 1 name"), "tag");
        await userEvent.fill(field(host, "Parameter 1 default"), endpoint.tag);
      }
      await userEvent.click(await waitForButton(host, "Save endpoint"));
      await userEvent.click(await waitForButton(host, "Close request"));
    }
    expect(requests).toEqual([]);

    for (const endpoint of endpoints) {
      await userEvent.click(await waitForButton(host, endpoint.action));
      expect(field(host, "Request path").value).toBe(endpoint.path);
      if (endpoint.tag) {
        expect(field(host, "Parameter 1 default").value).toBe(endpoint.tag);
        expect(button(host, "Parameter 1 location")?.textContent).toContain("Automatic");
      }
      await userEvent.click(await waitForButton(host, "Run request"));
      const result = await waitForElement(host, '[aria-label="Request result"]');
      await waitFor(() => expect(result.getAttribute("data-status")).toBe("success"));
      expect(result.textContent).toContain("2 records");
      await userEvent.click(await waitForButton(host, "Close request"));
    }
    expect(requests).toEqual([
      "/__fixtures__/http-data-source/standard-device-list?tag=plant+north",
      "/__fixtures__/http-data-source/standard-device-realtime"
    ]);
    expect(JSON.stringify(editor.serialize())).not.toContain("runningStatusEnum");
  });

  it("sends a real encoded GET to the local fixture from the standard endpoint dialog", async () => {
    const executor: DataRequestExecutor = async (request) => {
      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        signal: request.signal
      });
      return {
        status: response.status,
        contentType: response.headers.get("content-type"),
        body: await response.text()
      };
    };
    editor = createEditor({ executor });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} rightPanel={() => null} />);

    await waitFor(() => expect(button(host!, "Data", true)).toBeTruthy());
    await userEvent.click(button(host, "Data", true)!);
    await userEvent.click(await waitForButton(host, "New connection"));
    await userEvent.fill(field(host, "Connection name"), "Fixture API");
    await userEvent.fill(field(host, "Service URL"), `${window.location.origin}/__fixtures__/http-data-source`);
    await userEvent.click(button(host, "Add header")!);
    await userEvent.fill(field(host, "Header name 1"), "X-Fixture-Probe");
    await userEvent.fill(field(host, "Header value 1"), "browser-smoke");
    await userEvent.click(button(host, "Save connection")!);
    await waitForButton(host, "Configure device list for Fixture API");

    await userEvent.click(button(host, "Configure device list for Fixture API")!);
    await userEvent.fill(field(host, "Request path"), "/standard-device-list");
    await userEvent.click(button(host, "Add parameter")!);
    await userEvent.fill(field(host, "Parameter 1 name"), "areaId");
    await userEvent.fill(field(host, "Parameter 1 default"), "A");
    await userEvent.click(field(host, "Override parameter 1"));
    await userEvent.fill(field(host, "Parameter 1 test value"), "B");
    await userEvent.click(button(host, "Add parameter")!);
    await userEvent.fill(field(host, "Parameter 2 name"), "tag");
    await userEvent.fill(field(host, "Parameter 2 default"), "a b");

    const expectedUrl = `${window.location.origin}/__fixtures__/http-data-source/standard-device-list?areaId=B&tag=a+b`;
    await waitFor(() => expect(host!.textContent).toContain(expectedUrl));
    await userEvent.click(button(host, "Run request")!);

    const result = await waitForElement(host, '[aria-label="Request result"]');
    await waitFor(() => expect(result.getAttribute("data-status")).toBe("success"));
    expect(new URL(expectedUrl).origin).toBe(window.location.origin);
    expect(result.textContent).toContain(expectedUrl);
    expect(result.textContent).toContain("200");
    expect(result.textContent).toContain("Config revision");
    expect(result.textContent).toContain("2 records");
    expect(editor.getSnapshot().dataSources.bindings).toEqual({});
    expect(JSON.stringify(editor.serialize())).not.toContain("same-origin-fixture");
  });

  it("posts typed body values with a host-injected authentication header", async () => {
    const secrets: Record<string, string> = { "credential-fixture": "fixture-secret" };
    const requests: DataRequestDescriptor[] = [];
    const executor: DataRequestExecutor = async (request) => {
      requests.push(request);
      const headers: Record<string, string> = { ...request.headers };
      if (request.auth.kind === "api-key" && request.credentialRef) {
        headers[request.auth.headerName] = secrets[request.credentialRef];
      }
      const response = await fetch(request.url, {
        method: request.method,
        headers,
        body: request.body === null ? undefined : JSON.stringify(request.body),
        signal: request.signal
      });
      return {
        status: response.status,
        contentType: response.headers.get("content-type"),
        body: await response.text()
      };
    };
    editor = createEditor({
      executor,
      credentials: [{ ref: "credential-fixture", label: "Fixture key", available: true }]
    });
    const connection = editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-post",
        name: "Fixture POST API",
        baseUrl: `${window.location.origin}/__fixtures__/http-data-source`,
        auth: { kind: "api-key", credentialRef: "credential-fixture", headerName: "X-Zone-Key" },
        headers: { "X-Trace": "connection-trace" },
        timeoutMs: 10_000
      }
    });
    expect(connection.ok).toBe(true);

    const result = await editor.getDataService!().executeQueryDraft({
      connectionId: "connection-post",
      method: "POST",
      readOnly: true,
      path: "/search/{area}",
      headers: { "X-Trace": "query-trace" },
      parameters: [
        { name: "area", type: "string", defaultValue: "A", location: "path" },
        { name: "offset", type: "number", defaultValue: 0, location: "body" },
        { name: "include", type: "boolean", defaultValue: false, location: "body" },
        { name: "label", type: "string", defaultValue: "", location: "body" }
      ]
    }).result;

    expect(result.status).toBe("success");
    expect(result.problems).toEqual([]);
    expect(result.request?.method).toBe("POST");
    const echo = result.response?.json as Record<string, unknown>;
    expect(echo.method).toBe("POST");
    expect(echo.path).toBe("/__fixtures__/http-data-source/search/A");
    expect(echo.body).toEqual({ offset: 0, include: false, label: "" });
    expect(echo.bodyTypes).toEqual({ offset: "number", include: "boolean", label: "string" });
    const receivedHeaders = echo.headers as Record<string, string>;
    expect(receivedHeaders["x-zone-key"]).toBe("fixture-secret");
    expect(receivedHeaders["x-trace"]).toBe("query-trace");
    expect(receivedHeaders["content-type"]).toBe("application/json");
    expect(requests).toHaveLength(1);
    expect(requests[0].credentialRef).toBe("credential-fixture");
    expect(requests[0].headers).toMatchObject({ "Content-Type": "application/json" });
    expect(JSON.stringify(requests[0].headers)).not.toContain("fixture-secret");
    expect(JSON.stringify(result.request)).not.toContain("fixture-secret");
    expect(JSON.stringify(editor.serialize())).not.toContain("fixture-secret");
  });

  it("reports a device contract failure when testing a non-standard endpoint payload", async () => {
    const requests: DataRequestDescriptor[] = [];
    const executor: DataRequestExecutor = async (request) => {
      requests.push(request);
      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body === null ? undefined : JSON.stringify(request.body),
        signal: request.signal
      });
      return {
        status: response.status,
        contentType: response.headers.get("content-type"),
        body: await response.text()
      };
    };
    editor = createEditor({ executor });
    const connection = editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-contract",
        name: "Contract fixture",
        baseUrl: `${window.location.origin}/__fixtures__/http-data-source`,
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000
      }
    });
    expect(connection.ok).toBe(true);

    const result = await editor.getDataService!().executeQueryDraft({
      connectionId: "connection-contract",
      method: "POST",
      readOnly: true,
      path: "/business-failure",
      parameters: [{ name: "area", type: "string", defaultValue: "A", location: "body" }]
    }, { deviceEndpoint: "deviceList" }).result;

    expect(result.status).toBe("error");
    expect(result.problems.map((problem) => problem.code)).toEqual(["response-device-contract"]);
    expect(result.response?.status).toBe(200);
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(editor.serialize())).not.toContain("same-origin-fixture");
  });

  it("serves two bound objects from one same-origin standard deviceRealtime request", async () => {
    const urls: string[] = [];
    const executor: DataRequestExecutor = async (request) => {
      urls.push(request.url);
      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        signal: request.signal
      });
      return {
        status: response.status,
        contentType: response.headers.get("content-type"),
        body: await response.text()
      };
    };
    editor = createEditor({ executor });
    const connection = editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-browser",
        name: "Browser fixture",
        baseUrl: `${window.location.origin}/__fixtures__/http-data-source`,
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000,
        deviceEndpoints: {
          deviceList: { method: "GET", readOnly: true, path: "/standard-device-list", parameters: [] },
          deviceRealtime: { method: "GET", readOnly: true, path: "/standard-device-realtime", parameters: [] }
        }
      }
    });
    expect(connection.ok).toBe(true);
    for (const [objectId, name, deviceId] of [
      ["object-a", "Pump object", "pump-1"],
      ["object-b", "Pump object 2", "pump-2"]
    ] as const) {
      const imported = editor.dispatch({
        type: "import-glb",
        objectId,
        name,
        asset: { id: `asset-${objectId}` }
      });
      expect(imported.ok).toBe(true);
      const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
        nodeId: objectId,
        connectionId: "connection-browser",
        deviceId
      });
      if (!binding.ok) throw new Error(binding.problems.map((problem) => problem.message).join("\n"));
      expect(editor.dispatch(binding.command).ok).toBe(true);
    }

    const dataService = editor.getDataService!();
    const unsubA = dataService.subscribeNodeDeviceRealtime("object-a", () => {});
    const unsubB = dataService.subscribeNodeDeviceRealtime("object-b", () => {});
    try {
      await waitFor(() => {
        expect(dataService.getNodeDeviceRealtime("object-a").status).toBe("ready");
        expect(dataService.getNodeDeviceRealtime("object-b").status).toBe("ready");
      });
      expect(urls).toEqual([`${window.location.origin}/__fixtures__/http-data-source/standard-device-realtime`]);
      expect(dataService.getNodeDeviceRealtime("object-a").device?.deviceId).toBe("pump-1");
      expect(dataService.getNodeDeviceRealtime("object-b").device?.deviceId).toBe("pump-2");
      expect(JSON.stringify(editor.serialize())).not.toContain("runningStatusEnum");
    } finally {
      unsubA();
      unsubB();
    }
    expect(urls).toHaveLength(1);
  });
});

function button(host: HTMLElement, label: string, startsWith = false): HTMLButtonElement | undefined {
  return [...host.querySelectorAll<HTMLButtonElement>("button")].find((candidate) => {
    const aria = candidate.getAttribute("aria-label") ?? "";
    const text = candidate.textContent?.trim() ?? "";
    return startsWith ? aria.startsWith(label) : aria === label || text === label;
  });
}

async function waitForButton(host: HTMLElement, label: string): Promise<HTMLButtonElement> {
  let found: HTMLButtonElement | undefined;
  await waitFor(() => {
    found = button(host, label);
    expect(found, `Expected button ${label}`).toBeTruthy();
  });
  return found!;
}

function field(host: HTMLElement, label: string): HTMLInputElement | HTMLSelectElement {
  const found = [...host.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")].find(
    (candidate) => candidate.getAttribute("aria-label") === label
  );
  expect(found, `Expected field ${label}`).toBeTruthy();
  return found!;
}

async function waitForElement(host: HTMLElement, selector: string): Promise<HTMLElement> {
  let found: HTMLElement | null = null;
  await waitFor(() => {
    found = host.querySelector<HTMLElement>(selector);
    expect(found, `Expected element ${selector}`).toBeTruthy();
  });
  return found!;
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}

async function waitFor(assertion: () => void, timeout = 4000): Promise<void> {
  const startedAt = performance.now();
  let lastError: unknown;
  while (performance.now() - startedAt < timeout) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    }
  }
  throw lastError;
}
