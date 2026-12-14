import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildSaveDataConnectionCommand,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  getNodeMotions,
  type DataRequestExecutor,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import {
  verifyWorkbenchCameraTransition,
  verifyWorkbenchDeviceDataMotion,
  verifyWorkbenchExplodeAndReassemble,
  verifyWorkbenchFollowAndLookAt,
  verifyWorkbenchGlbAnimationClips,
  verifyWorkbenchMultiMotionAndMaterial,
  verifyWorkbenchNodeMotion,
  verifyWorkbenchNodeMotionPicker,
  verifyWorkbenchOneWayMotionAndTriggers,
  verifyWorkbenchParticleMotion,
  verifyWorkbenchPathMotion,
  verifyWorkbenchPresentationRoundtrip,
  verifyWorkbenchScaleMotion,
  verifyWorkbenchScanLightAndFlow,
  verifyWorkbenchMaterialSlotUvMotion,
  verifyWorkbenchNodeTextureUvMotion,
  verifyWorkbenchUvMotion,
  verifyWorkbenchUvRealtimeDataMapping
} from "../../test/workbench-node-motion";
import { EditorWorkbench } from "../src/components/EditorWorkbench";
import { inspectorOptionValues, selectInspectorOption } from "./support/inspector-controls";

it("authors, switches, and stops node motion in the React Workbench", async () => {
  await verifyWorkbenchNodeMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("browses, searches, filters, and switches motions with animated SVG previews in the React Workbench", async () => {
  await verifyWorkbenchNodeMotionPicker(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors one-way translation, playback settings, and triggers in the React Workbench", async () => {
  await verifyWorkbenchOneWayMotionAndTriggers(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("restores a door .ek3d project and plays click-to-open in React presentation mode", async () => {
  await verifyWorkbenchPresentationRoundtrip(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host })
  );
});

it("authors multiple motions and material transitions with parallel playback in the React Workbench", async () => {
  await verifyWorkbenchMultiMotionAndMaterial(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors scale motion with origin, elastic easing, and parallel color playback in the React Workbench", async () => {
  await verifyWorkbenchScaleMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("authors device data-condition triggers and real-time mapping with channel control in the React Workbench", async () => {
  await verifyWorkbenchDeviceDataMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("authors path motion with waypoints, speed, orient-to-path, and real-time path positioning in the React Workbench", async () => {
  await verifyWorkbenchPathMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("authors follow and look-at motions with axes, offset, damping, and target diagnostics in the React Workbench", async () => {
  await verifyWorkbenchFollowAndLookAt(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors GLB animation clips with clip selection, speed, loop count, hold, and missing-clip diagnostics in the React Workbench", async () => {
  await verifyWorkbenchGlbAnimationClips(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors explode and reassemble with part offsets, stagger, toggle playback, and missing-part diagnostics in the React Workbench", async () => {
  await verifyWorkbenchExplodeAndReassemble(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors scan light and flow indicator with live speed/color data rules in the React Workbench", async () => {
  await verifyWorkbenchScanLightAndFlow(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors particle emission parameters, previews steam, and toggles start/stop in the React Workbench", async () => {
  await verifyWorkbenchParticleMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors camera transitions between saved views, previews and restores browsing state, and diagnoses missing views in the React Workbench", async () => {
  await verifyWorkbenchCameraTransition(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors preset UV motion, previews/toggles flow alongside material transitions, and diagnoses missing UVs in the React Workbench", async () => {
  await verifyWorkbenchUvMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors node-texture UV motion with shared-texture isolation, pause/resume, and missing-texture diagnostics in the React Workbench", async () => {
  await verifyWorkbenchNodeTextureUvMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors material-slot scoped UV motions with parallel multi-slot playback, overlap handoff, and remap diagnostics in the React Workbench", async () => {
  await verifyWorkbenchMaterialSlotUvMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("links UV motions to flow-speed and flow-color real-time mappings with zero freeze, negative reversal, and texture-mode color protection in the React Workbench", async () => {
  await verifyWorkbenchUvRealtimeDataMapping(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("discovers dynamic realtime fields with enum hints, bound child sources, offline retention + refresh, and shares one request with data display cards", async () => {
  window.localStorage?.removeItem?.("ek-aiot.workbench.locale");
  let mode: "offline" | "omitted" | "ready" = "offline";
  let realtimeRequestCount = 0;
  const executor: DataRequestExecutor = async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/devices") {
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { deviceId: "pump-main", deviceName: "Main Pump" },
          { deviceId: "impeller-sensor", deviceName: "Impeller Sensor" }
        ])
      };
    }
    realtimeRequestCount += 1;
    if (mode === "offline") {
      return { status: 503, contentType: "application/json", body: JSON.stringify({ error: "offline" }) };
    }
    const pumpData = mode === "omitted"
      ? [{ key: "rpm", desc: "RPM", valueType: "number", value: 1200, unit: "rpm" }]
      : [
        { key: "rpm", desc: "RPM", valueType: "number", value: 1200, unit: "rpm" },
        {
          key: "mode",
          desc: "Mode",
          valueType: "string",
          value: "auto",
          valueEnum: [
            { value: "auto", desc: "Automatic" },
            { value: "manual", desc: "Manual" }
          ]
        },
        { key: "alarm", desc: "Alarm", valueType: "boolean", value: false },
        { key: "legacyField", desc: "Legacy Field", valueType: "number", value: 10 }
      ];
    return {
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          deviceId: "pump-main",
          runningStatus: 1,
          runningStatusEnum: [
            { value: 0, desc: "Stopped" },
            { value: 1, desc: "Running" },
            { value: 2, desc: "Fault" }
          ],
          data: pumpData
        },
        {
          deviceId: "impeller-sensor",
          runningStatus: 1,
          runningStatusEnum: [
            { value: 0, desc: "Idle" },
            { value: 1, desc: "Spinning" }
          ],
          data: [
            { key: "vibration", desc: "Vibration", valueType: "number", value: 3.4, unit: "mm/s" }
          ]
        }
      ])
    };
  };

  const editor = createEditor({ executor });
  editor.dispatch({
    type: "import-glb",
    objectId: "pump",
    name: "Pump",
    expandImportedTargets: true,
    asset: {
      id: "pump-asset",
      metadata: attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              nodes: [
                { name: "Impeller", mesh: 0 },
                { name: "Casing", mesh: 0 }
              ],
              meshes: [{ name: "PumpMesh", primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
              materials: [{ name: "Default" }]
            }
          }
        }
      }))
    }
  });
  const impellerId = Object.values(editor.getSnapshot().nodes).find((n) => n.name === "Impeller")!.id;
  const casingId = Object.values(editor.getSnapshot().nodes).find((n) => n.name === "Casing")!.id;

  const conn = buildSaveDataConnectionCommand(editor.getSnapshot(), {
    id: "conn-plant",
    name: "Plant API",
    baseUrl: "https://plant.example.test",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5_000,
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    }
  });
  if (!conn.ok) throw new Error("conn failed");
  expect(editor.dispatch(conn.command).ok).toBe(true);

  const bindPump = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "pump",
    connectionId: "conn-plant",
    deviceId: "pump-main"
  });
  if (!bindPump.ok) throw new Error("bindPump failed");
  expect(editor.dispatch(bindPump.command).ok).toBe(true);

  const bindImpeller = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: impellerId,
    connectionId: "conn-plant",
    deviceId: "impeller-sensor"
  });
  if (!bindImpeller.ok) throw new Error("bindImpeller failed");
  expect(editor.dispatch(bindImpeller.command).ok).toBe(true);

  // Add a Data Display card on the same data source so we verify shared single /realtime request.
  expect(editor.dispatch({
    type: "create-data-display",
    nodeId: "card-rpm",
    name: "Pump RPM",
    source: { connectionId: "conn-plant", deviceId: "pump-main", fieldKey: "rpm" }
  }).ok).toBe(true);

  // Seed a saved data-mapping motion on Casing (unbound child -> falls back to Pump) referencing legacyField.
  expect(editor.dispatch({
    type: "set-node-motions",
    nodeId: casingId,
    motions: [
      {
        kind: "data-mapping",
        propertyKey: "legacyField",
        property: "rotation",
        axis: "y",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 90,
        clamp: true
      },
      {
        kind: "continuous-spin",
        axis: "y",
        degreesPerSecond: 90,
        trigger: {
          kind: "data-condition",
          propertyKey: "runningStatus",
          operator: "eq",
          value: 1
        }
      }
    ]
  }).ok).toBe(true);

  expect(editor.dispatch({ type: "select-node", nodeId: casingId }).ok).toBe(true);
  const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
  const inspector = within(screen.getByRole("complementary", { name: "Scene inspector", exact: true }));

  try {
    // 1. Offline mode: open Motion tab -> saved propertyKey is preserved with offline hint + Refresh fields button.
    fireEvent.click(await inspector.findByRole("tab", { name: "Motion", exact: true }));
    const motionPanel = await inspector.findByRole("tabpanel", { name: "Motion", exact: true });
    const getCards = () => [...motionPanel.querySelectorAll<HTMLElement>("[data-motion-index]")];

    const mapCard = within(getCards()[0]!);
    await waitFor(() => {
      expect(mapCard.getByText(/Device real-time endpoint is currently unavailable/i)).toBeTruthy();
    });
    const offlineInput = mapCard.getByRole<HTMLInputElement>("textbox", { name: "Device field", exact: true });
    expect(offlineInput.value).toBe("legacyField");
    // Data display card + NodeMotionInspector share the same core channel (1 request so far, not 2).
    expect(realtimeRequestCount).toBe(1);

    // 2. Backend comes online omitting legacyField -> preserved in select with omitted hint, numeric-only filtering applies.
    mode = "omitted";
    fireEvent.click(mapCard.getByRole("button", { name: "Refresh fields", exact: true }));
    await waitFor(() => expect(realtimeRequestCount).toBe(2));
    await waitFor(() => {
      expect(mapCard.getByText(/not present in the latest device response/i)).toBeTruthy();
    });
    const mapFieldTrigger = await mapCard.findByRole("combobox", { name: "Device field", exact: true });
    const omittedValues = inspectorOptionValues(mapFieldTrigger);
    expect(omittedValues).toContain("legacyField");
    expect(omittedValues).toContain("rpm");
    expect(omittedValues).not.toContain("runningStatus");

    // 3. Backend returns full payload -> numeric mapping filters out runningStatus/mode/alarm,
    //    while data-condition shows runningStatus + all fields + enum dropdown & enum hints!
    mode = "ready";
    fireEvent.click(mapCard.getByRole("button", { name: "Refresh fields", exact: true }));
    await waitFor(() => expect(realtimeRequestCount).toBe(3));
    await waitFor(() => {
      expect(mapCard.queryByText(/not present in the latest device response/i)).toBeNull();
    });
    const numericFieldValues = inspectorOptionValues(mapCard.getByRole("combobox", { name: "Device field", exact: true }));
    expect(numericFieldValues).toEqual(["rpm", "legacyField"]);

    // Bound GLB internal child node (Impeller) is selectable as a data source object!
    const sourceValues = inspectorOptionValues(mapCard.getByRole("combobox", { name: "Data source object", exact: true }));
    expect(sourceValues).toContain(impellerId);
    selectInspectorOption(mapCard.getByRole("combobox", { name: "Data source object", exact: true }), impellerId);
    await waitFor(() => {
      expect(getNodeMotions(editor.getSnapshot().nodes[casingId])[0]).toMatchObject({
        sourceNodeId: impellerId,
        propertyKey: "vibration"
      });
    });

    // Trigger card on Casing (falls back to Pump) shows runningStatus + mode + alarm + enum options & hints!
    const triggerCard = within(getCards()[1]!);
    const triggerFieldValues = inspectorOptionValues(triggerCard.getByRole("combobox", { name: "Device field", exact: true }));
    expect(triggerFieldValues).toEqual(expect.arrayContaining(["runningStatus", "rpm", "mode", "alarm"]));
    expect(triggerCard.getByText(/0: Stopped/)).toBeTruthy();
    expect(triggerCard.getByText(/1: Running/)).toBeTruthy();
    expect(triggerCard.getByText(/2: Fault/)).toBeTruthy();
    selectInspectorOption(triggerCard.getByRole("combobox", { name: "Threshold", exact: true }), "2");
    await waitFor(() => {
      expect(getNodeMotions(editor.getSnapshot().nodes[casingId])[1]).toMatchObject({
        trigger: { kind: "data-condition", propertyKey: "runningStatus", operator: "eq", value: 2 }
      });
    });

    // Switching trigger field to string enum `mode` exposes enum value options and hints.
    selectInspectorOption(triggerCard.getByRole("combobox", { name: "Device field", exact: true }), "mode");
    await waitFor(() => expect(triggerCard.getByText(/auto: Automatic/)).toBeTruthy());
    selectInspectorOption(triggerCard.getByRole("combobox", { name: "Threshold", exact: true }), "manual");
    await waitFor(() => {
      expect(getNodeMotions(editor.getSnapshot().nodes[casingId])[1]).toMatchObject({
        trigger: { kind: "data-condition", propertyKey: "mode", operator: "eq", value: "manual" }
      });
    });

    // Flow-color rule shows enum hints on numeric operators and switches to enum dropdown for eq/ne (`runningStatus`).
    fireEvent.click(within(motionPanel).getByRole("button", { name: "Add motion", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Add flow indicator", exact: true }));
    fireEvent.click(within(motionPanel).getByRole("button", { name: "Add motion", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Add real-time mapping", exact: true }));
    await waitFor(() => expect(getCards()).toHaveLength(4));
    const flowColorCard = within(getCards()[3]!);
    selectInspectorOption(flowColorCard.getByRole("combobox", { name: "Target property", exact: true }), "flow-color");
    selectInspectorOption(flowColorCard.getByRole("combobox", { name: "Device field", exact: true }), "runningStatus");
    await waitFor(() => expect(flowColorCard.getByText(/0: Stopped · 1: Running · 2: Fault/)).toBeTruthy());
    selectInspectorOption(flowColorCard.getByRole("combobox", { name: "Rule 1 condition", exact: true }), "eq");
    const rule1Combo = await flowColorCard.findByRole("combobox", { name: "Rule 1 value", exact: true });
    selectInspectorOption(rule1Combo, "2");
    await waitFor(() => {
      expect(getNodeMotions(editor.getSnapshot().nodes[casingId])[3]).toMatchObject({
        kind: "data-mapping",
        property: "flow-color",
        propertyKey: "runningStatus",
        colorRules: [{ operator: "eq", value: 2, color: "#ef4444" }]
      });
    });

    // Switching selection to Impeller (bound child) uses Impeller's own binding ("vibration") without firing an extra request!
    const requestsBeforeImpeller = realtimeRequestCount;
    act(() => {
      editor.dispatch({ type: "select-node", nodeId: impellerId });
    });
    fireEvent.click(within(await inspector.findByRole("tabpanel", { name: "Motion", exact: true }))
      .getByRole("button", { name: "Add real-time mapping", exact: true }));
    await waitFor(() => {
      expect(getNodeMotions(editor.getSnapshot().nodes[impellerId])[0]).toMatchObject({
        kind: "data-mapping",
        propertyKey: "vibration"
      });
    });
    expect(realtimeRequestCount).toBe(requestsBeforeImpeller);
  } finally {
    view.unmount();
    editor.dispose();
  }
}, 20_000);

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}
