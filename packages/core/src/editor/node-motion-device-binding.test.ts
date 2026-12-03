import { describe, expect, it, vi } from "vitest";
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  addFlowColorMappingRule,
  AssetResolverBridge,
  buildDataConfigProblems,
  buildNodeMotionFields,
  buildSaveDataConnectionCommand,
  buildSaveNodeDeviceBindingCommand,
  collectNodeMotionDataConnectionIds,
  createDefaultUvMotion,
  createEditor,
  createNodeMotionForNode,
  DATA_CONFIG_PROBLEM_CODES,
  DATA_DEVICE_RUNNING_STATUS_KEY,
  DEFAULT_DATA_MAPPING_MOTION,
  getFlowColorRuleOperators,
  getFlowColorRuleValueKind,
  getFlowColorRuleValueOptions,
  getNodeMotionBoundProperties,
  getNodeMotionDataProblemKey,
  getNodeMotionDataSourceCandidates,
  inspectNodeMotionDataConfig,
  NODE_MOTION_DATA_OPERATORS,
  NODE_MOTION_INSPECTOR_MESSAGES,
  resolveNodeMotionDataInspectorState,
  resolveNodeMotionDataSourceNodeId,
  updateFlowColorMappingRuleField,
  updateNodeMotionField,
  wrapUvMotionPhase,
  type DataConnectionInput,
  type DataDeviceEndpointRequest,
  type DataDeviceRealtimeItem,
  type DataMappingMotion,
  type DataRequestExecutor,
  type Editor,
  type FlowColorDataMappingMotion,
  type NodeMotion,
  type SceneImportedGlbNode,
  type SceneSnapshot
} from "../index";

function encodeGlb(json: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  const raw = new TextEncoder().encode(JSON.stringify(json));
  const paddedLength = Math.ceil(raw.byteLength / 4) * 4;
  const jsonChunk = new Uint8Array(paddedLength);
  jsonChunk.fill(0x20);
  jsonChunk.set(raw);
  const totalLength = 12 + 8 + paddedLength;
  const bytes = new Uint8Array(new ArrayBuffer(totalLength));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);
  view.setUint32(12, paddedLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(jsonChunk, 20);
  return bytes;
}

const STANDARD_DEVICE_ENDPOINTS: Record<"deviceList" | "deviceRealtime", DataDeviceEndpointRequest> = {
  deviceList: { method: "GET", readOnly: true, path: "/api/devices", parameters: [] },
  deviceRealtime: { method: "GET", readOnly: true, path: "/api/devices/realtime", parameters: [] }
};

function addStandardConnection(
  editor: Editor,
  overrides: Partial<DataConnectionInput> = {}
): string {
  const id = overrides.id ?? "conn-plant";
  const result = buildSaveDataConnectionCommand(editor.getSnapshot(), {
    id,
    name: overrides.name ?? "Plant API",
    baseUrl: overrides.baseUrl ?? "https://plant.example.test",
    auth: overrides.auth ?? { kind: "none" },
    headers: overrides.headers ?? {},
    timeoutMs: overrides.timeoutMs ?? 5_000,
    deviceEndpoints: overrides.deviceEndpoints ?? STANDARD_DEVICE_ENDPOINTS
  });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Failed to build connection command");
  expect(editor.dispatch(result.command).ok).toBe(true);
  return id;
}

function bindNode(editor: Editor, nodeId: string, connectionId: string, deviceId: string): void {
  const result = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId,
    connectionId,
    deviceId
  });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`Failed to bind ${nodeId}`);
  expect(editor.dispatch(result.command).ok).toBe(true);
}

async function importAssembly(
  editor: Editor,
  objectId: string,
  name: string,
  childNames: readonly string[]
): Promise<Record<string, string>> {
  const glb = encodeGlb({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: childNames.map((_, index) => index) }],
    nodes: childNames.map((childName) => ({ name: childName }))
  });
  const imported = await editor.importGlbAsset({
    objectId,
    name,
    expandImportedTargets: true,
    asset: { id: `${objectId}-glb`, kind: "glb", label: `${objectId}.glb`, source: glb, metadata: { assetTag: objectId } },
    loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
  });
  expect(imported.ok).toBe(true);
  const byName: Record<string, string> = {};
  for (const childName of childNames) {
    const found = Object.values(editor.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.ownerObjectId === objectId && node.name === childName
    );
    expect(found).toBeDefined();
    byName[childName] = found!.id;
  }
  return byName;
}

describe("node motion v11 device binding adaptation", () => {
  it("lists all bound top-level and imported child nodes as data source candidates and resolves child self-binding before owner fallback", async () => {
    const editor = createEditor();
    try {
      const valveChildren = await importAssembly(editor, "valve", "Valve", ["ValveHandle", "ValveSensor"]);
      const pumpChildren = await importAssembly(editor, "pump", "Pump", ["PumpMotor"]);
      await importAssembly(editor, "tank", "Tank", ["TankLid"]);
      expect(editor.dispatch({ type: "create-group", nodeId: "group-a", name: "Group A" }).ok).toBe(true);

      const handleId = valveChildren.ValveHandle!;
      const sensorId = valveChildren.ValveSensor!;
      const motorId = pumpChildren.PumpMotor!;

      const connId = addStandardConnection(editor);
      bindNode(editor, "valve", connId, "dev-valve");
      bindNode(editor, handleId, connId, "dev-handle");
      bindNode(editor, "pump", connId, "dev-pump");
      bindNode(editor, motorId, connId, "dev-motor");

      const snapshot = editor.getSnapshot();

      // Imported child with own binding resolves to itself; unbound child falls back to owning top-level object
      expect(resolveNodeMotionDataSourceNodeId(snapshot, handleId)).toBe(handleId);
      expect(resolveNodeMotionDataSourceNodeId(snapshot, sensorId)).toBe("valve");
      expect(resolveNodeMotionDataSourceNodeId(snapshot, sensorId, motorId)).toBe(motorId);
      expect(resolveNodeMotionDataSourceNodeId(snapshot, "valve")).toBe("valve");

      // Public candidates list includes ALL bound GLB top-level objects and GLB internal children
      const candidates = getNodeMotionDataSourceCandidates(snapshot);
      expect(candidates.map((candidate) => candidate.nodeId).sort()).toEqual(
        ["valve", handleId, "pump", motorId].sort()
      );
      expect(candidates.find((candidate) => candidate.nodeId === handleId)).toMatchObject({
        nodeId: handleId,
        label: "Valve / Node 0 / ValveHandle",
        nodeKind: "imported",
        connectionId: connId,
        deviceId: "dev-handle"
      });
      expect(candidates.find((candidate) => candidate.nodeId === "valve")).toMatchObject({
        nodeId: "valve",
        label: "Valve",
        nodeKind: "object",
        connectionId: connId,
        deviceId: "dev-valve"
      });

      // Unbound object's inspector field offers all 4 bound nodes (top-level + internal children)
      const tankFields = buildNodeMotionFields(DEFAULT_DATA_MAPPING_MOTION, "ready", {
        snapshot,
        nodeId: "tank"
      });
      const tankSourceField = tankFields.find((field) => field.id === "motion.dataSourceNode");
      expect(tankSourceField?.options?.map((opt) => opt.value)).toEqual(
        expect.arrayContaining(["", "valve", handleId, "pump", motorId])
      );
      expect(tankSourceField?.options).toHaveLength(5);

      // Self-bound child ValveHandle defaults to itself ("") and still offers its owning top-level "valve" explicitly
      const handleFields = buildNodeMotionFields(DEFAULT_DATA_MAPPING_MOTION, "ready", {
        snapshot,
        nodeId: handleId
      });
      const handleSourceField = handleFields.find((field) => field.id === "motion.dataSourceNode");
      expect(handleSourceField?.options?.map((opt) => opt.value)).toEqual(
        expect.arrayContaining(["", "valve", "pump", motorId])
      );
      expect(handleSourceField?.options?.map((opt) => opt.value)).not.toContain(handleId);

      // Unbound child ValveSensor defaults to owner "valve" ("") and offers ValveHandle, pump, PumpMotor
      const sensorFields = buildNodeMotionFields(DEFAULT_DATA_MAPPING_MOTION, "ready", {
        snapshot,
        nodeId: sensorId
      });
      const sensorSourceField = sensorFields.find((field) => field.id === "motion.dataSourceNode");
      expect(sensorSourceField?.options?.map((opt) => opt.value)).toEqual(
        expect.arrayContaining(["", handleId, "pump", motorId])
      );
      expect(sensorSourceField?.options?.map((opt) => opt.value)).not.toContain("valve");
    } finally {
      editor.dispose();
    }
  });

  it("reports only structural config problems (missing binding, invalid/incomplete connection, unresolved child source) and never false-positives on offline property keys", async () => {
    const editor = createEditor();
    try {
      const valveChildren = await importAssembly(editor, "valve", "Valve", ["ValveHandle", "ValveSensor"]);
      await importAssembly(editor, "tank", "Tank", ["TankLid"]);
      const handleId = valveChildren.ValveHandle!;
      const sensorId = valveChildren.ValveSensor!;

      const connId = addStandardConnection(editor);
      bindNode(editor, "valve", connId, "dev-valve");
      bindNode(editor, handleId, connId, "dev-handle");

      const handleMapping: DataMappingMotion = {
        ...DEFAULT_DATA_MAPPING_MOTION,
        propertyKey: "offlineCustomKey"
      };
      const sensorTriggerMotion: NodeMotion = {
        kind: "fixed-rotation",
        axis: "y",
        degrees: 90,
        durationSeconds: 0.5,
        easing: "linear",
        trigger: {
          kind: "data-condition",
          propertyKey: "runningStatus",
          operator: "eq",
          value: 2
        }
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: handleId, motion: handleMapping }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motion", nodeId: sensorId, motion: sensorTriggerMotion }).ok).toBe(true);

      // Healthy structural bindings -> zero config problems even with offline/unloaded property keys
      const healthySnapshot = editor.getSnapshot();
      expect(inspectNodeMotionDataConfig(healthySnapshot, handleId, handleMapping)).toEqual({
        status: "ok",
        sourceNodeId: handleId,
        connectionId: connId,
        deviceId: "dev-handle"
      });
      expect(inspectNodeMotionDataConfig(healthySnapshot, sensorId, sensorTriggerMotion)).toEqual({
        status: "ok",
        sourceNodeId: "valve",
        connectionId: connId,
        deviceId: "dev-valve"
      });
      expect(buildDataConfigProblems(healthySnapshot)).toEqual([]);
      expect(getNodeMotionDataProblemKey(healthySnapshot, handleId, handleMapping)).toBeNull();

      // Missing binding on unbound tank
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "tank", motion: handleMapping }).ok).toBe(true);
      const unboundSnapshot = editor.getSnapshot();
      expect(inspectNodeMotionDataConfig(unboundSnapshot, "tank", handleMapping)).toEqual({
        status: "binding-missing",
        sourceNodeId: "tank"
      });
      expect(getNodeMotionDataProblemKey(unboundSnapshot, "tank", handleMapping)).toBe("inspector.motion.data-binding-missing");
      expect(buildDataConfigProblems(unboundSnapshot).map((p) => p.code)).toContain("config-motion-binding-missing");

      // Binding pointing to a missing connection
      const missingConnSnapshot: SceneSnapshot = {
        ...healthySnapshot,
        dataSources: {
          ...healthySnapshot.dataSources,
          connections: {}
        }
      };
      expect(inspectNodeMotionDataConfig(missingConnSnapshot, handleId, handleMapping)).toEqual({
        status: "connection-missing",
        sourceNodeId: handleId,
        connectionId: connId
      });
      expect(getNodeMotionDataProblemKey(missingConnSnapshot, handleId, handleMapping)).toBe("inspector.motion.data-connection-missing");

      // Binding pointing to a connection missing deviceRealtime endpoint
      const incompleteConnSnapshot: SceneSnapshot = {
        ...healthySnapshot,
        dataSources: {
          ...healthySnapshot.dataSources,
          connections: {
            [connId]: {
              ...healthySnapshot.dataSources.connections[connId]!,
              deviceEndpoints: {
                deviceList: STANDARD_DEVICE_ENDPOINTS.deviceList
              }
            }
          }
        }
      };
      expect(inspectNodeMotionDataConfig(incompleteConnSnapshot, handleId, handleMapping)).toEqual({
        status: "connection-endpoints-incomplete",
        sourceNodeId: handleId,
        connectionId: connId
      });
      expect(getNodeMotionDataProblemKey(incompleteConnSnapshot, handleId, handleMapping)).toBe("inspector.motion.data-endpoints-incomplete");

      // Motion referencing an unresolved imported child (explicit sourceNodeId from tank + self-bound handleId)
      const handleNode = healthySnapshot.nodes[handleId] as SceneImportedGlbNode;
      const tankMotionReferencingHandle: DataMappingMotion = {
        ...DEFAULT_DATA_MAPPING_MOTION,
        sourceNodeId: handleId,
        propertyKey: "opening"
      };
      const unresolvedChildSnapshot: SceneSnapshot = {
        ...healthySnapshot,
        nodes: {
          ...healthySnapshot.nodes,
          [handleId]: {
            ...handleNode,
            remap: {
              status: "unresolved",
              previousImportKey: handleNode.importKey
            }
          },
          tank: {
            ...healthySnapshot.nodes.tank as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
            motion: tankMotionReferencingHandle
          }
        }
      };
      expect(inspectNodeMotionDataConfig(unresolvedChildSnapshot, "tank", tankMotionReferencingHandle)).toEqual({
        status: "source-unresolved",
        sourceNodeId: handleId,
        connectionId: connId,
        deviceId: "dev-handle"
      });
      expect(getNodeMotionDataProblemKey(unresolvedChildSnapshot, "tank", tankMotionReferencingHandle)).toBe(
        "inspector.motion.data-source-unresolved"
      );
      expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-motion-source-unresolved");
      const unresolvedProblems = buildDataConfigProblems(unresolvedChildSnapshot);
      expect(unresolvedProblems).toEqual(expect.arrayContaining([
        expect.objectContaining({
          severity: "warning",
          code: "config-binding-target-unresolved"
        }),
        expect.objectContaining({
          severity: "warning",
          code: "config-motion-source-unresolved",
          target: { kind: "object", objectId: "tank" }
        })
      ]));

      // Bilingual inspector message catalogs stay in lockstep
      expect(Object.keys(NODE_MOTION_INSPECTOR_MESSAGES.en).sort()).toEqual(
        Object.keys(NODE_MOTION_INSPECTOR_MESSAGES["zh-CN"]).sort()
      );
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en["inspector.motion.data-connection-missing"]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en["inspector.motion.data-endpoints-incomplete"]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en["inspector.motion.data-source-unresolved"]).toBeTruthy();
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en).not.toHaveProperty("inspector.motion.data-query-missing");
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en).not.toHaveProperty("inspector.motion.data-field-missing");
      expect(NODE_MOTION_INSPECTOR_MESSAGES.en).not.toHaveProperty("inspector.motion.data-field-type-mismatch");
    } finally {
      editor.dispose();
    }
  });

  it("dynamically discovers runningStatus and data[] properties with enum hints, filters numeric mappings, and preserves saved keys offline", async () => {
    let responseStatus = 500;
    let records: DataDeviceRealtimeItem[] = [];
    const executor: DataRequestExecutor = async () => ({
      status: responseStatus,
      headers: { "content-type": "application/json" },
      body: responseStatus === 200 ? JSON.stringify(records) : JSON.stringify({ error: "offline" })
    });

    const editor = createEditor({ executor });
    try {
      const valveChildren = await importAssembly(editor, "valve", "Valve", ["ValveHandle", "ValveSensor"]);
      const handleId = valveChildren.ValveHandle!;
      const sensorId = valveChildren.ValveSensor!;
      const connId = addStandardConnection(editor);
      bindNode(editor, "valve", connId, "dev-valve");
      bindNode(editor, handleId, connId, "dev-handle");

      const dataService = editor.getDataService();
      const savedMapping: DataMappingMotion = {
        ...DEFAULT_DATA_MAPPING_MOTION,
        propertyKey: "opening"
      };
      const omittedTriggerMotion: NodeMotion = {
        kind: "fixed-rotation",
        axis: "y",
        degrees: 90,
        durationSeconds: 0.5,
        easing: "linear",
        trigger: {
          kind: "data-condition",
          propertyKey: "legacyFlag",
          operator: "eq",
          value: "on"
        }
      };
      expect(editor.dispatch({ type: "set-node-motions", nodeId: handleId, motions: [savedMapping, omittedTriggerMotion] }).ok).toBe(true);

      // 1. Before any realtime load (idle): saved propertyKey stays visible & editable as textField, no structural problem
      expect(collectNodeMotionDataConnectionIds(editor.getSnapshot(), handleId)).toEqual([connId]);
      const idleFields = buildNodeMotionFields(savedMapping, "ready", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      const idlePropField = idleFields.find((f) => f.id === "motion.dataProperty");
      expect(idlePropField).toMatchObject({ kind: "text", value: "opening" });
      expect(resolveNodeMotionDataInspectorState(editor.getSnapshot(), handleId, savedMapping, { dataService })).toMatchObject({
        sourceNodeId: handleId,
        connectionId: connId,
        deviceId: "dev-handle",
        numericOnly: true,
        configStatus: "ok",
        realtimeStatus: "idle",
        availableProperties: [],
        selectedProperty: null,
        savedPropertyKey: "opening",
        savedPropertyUnavailable: true,
        canRefresh: true,
        hintKey: "inspector.motion.data-fields-unavailable"
      });
      expect(getNodeMotionDataProblemKey(editor.getSnapshot(), handleId, savedMapping)).toBeNull();

      // 2. Offline request failure (HTTP 500): saved key still preserved & editable, non-blocking offline hint
      await dataService.refreshDeviceRealtime(connId);
      const offlineState = resolveNodeMotionDataInspectorState(editor.getSnapshot(), handleId, savedMapping, { dataService });
      expect(offlineState).toMatchObject({
        configStatus: "ok",
        realtimeStatus: "error",
        savedPropertyUnavailable: true,
        canRefresh: true,
        hintKey: "inspector.motion.data-fields-offline"
      });
      expect(getNodeMotionDataProblemKey(editor.getSnapshot(), handleId, savedMapping)).toBeNull();

      // 3. Backend comes online with standard deviceRealtime response for both dev-valve and dev-handle
      responseStatus = 200;
      records = [
        {
          deviceId: "dev-handle",
          runningStatus: 1,
          runningStatusEnum: [
            { value: 0, desc: "停机" },
            { value: 1, desc: "运行" },
            { value: 2, desc: "故障" }
          ],
          data: [
            { key: "opening", desc: "阀门开度", valueType: "number", value: 42, unit: "%" },
            { key: "temperature", desc: "温度", valueType: "number", value: 65, unit: "°C" },
            {
              key: "mode",
              desc: "运行模式",
              valueType: "string",
              value: "auto",
              valueEnum: [
                { value: "auto", desc: "自动" },
                { value: "manual", desc: "手动" }
              ]
            },
            { key: "alarm", desc: "告警开关", valueType: "boolean", value: false }
          ]
        },
        {
          deviceId: "dev-valve",
          runningStatus: 0,
          runningStatusEnum: [
            { value: 0, desc: "空闲" },
            { value: 1, desc: "开启" }
          ],
          data: [
            { key: "pressure", desc: "管压", valueType: "number", value: 3.2, unit: "bar" }
          ]
        }
      ];
      await dataService.refreshDeviceRealtime(connId);

      // Child self-binding discovers dev-handle fields; unbound child ValveSensor discovers owner dev-valve fields
      expect(getNodeMotionBoundProperties(editor.getSnapshot(), handleId, undefined, { dataService, numericOnly: true }).map((p) => p.key)).toEqual([
        "opening",
        "temperature"
      ]);
      expect(getNodeMotionBoundProperties(editor.getSnapshot(), sensorId, undefined, { dataService, numericOnly: true }).map((p) => p.key)).toEqual([
        "pressure"
      ]);

      // Numeric data-mapping filters to numeric data[] fields only (excludes string, boolean, and runningStatus)
      const onlineNumericFields = buildNodeMotionFields(savedMapping, "ready", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      const onlineNumericPropField = onlineNumericFields.find((f) => f.id === "motion.dataProperty");
      expect(onlineNumericPropField?.kind).toBe("select");
      expect(onlineNumericPropField?.options?.map((o) => ({ value: o.value, label: o.label }))).toEqual([
        { value: "opening", label: "阀门开度 (%)" },
        { value: "temperature", label: "温度 (°C)" }
      ]);
      expect(createNodeMotionForNode("data-mapping", editor.getSnapshot(), handleId, { dataService })).toMatchObject({
        kind: "data-mapping",
        propertyKey: "opening"
      });

      // Online but device omits saved key ("legacyFlag"): preserved in select options with non-blocking hint
      const omittedFields = buildNodeMotionFields(omittedTriggerMotion, "ready", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      const omittedPropField = omittedFields.find((f) => f.id === "motion.dataProperty");
      expect(omittedPropField?.kind).toBe("select");
      expect(omittedPropField?.options?.map((o) => o.value)).toEqual([
        "legacyFlag",
        DATA_DEVICE_RUNNING_STATUS_KEY,
        "opening",
        "temperature",
        "mode",
        "alarm"
      ]);
      expect(resolveNodeMotionDataInspectorState(editor.getSnapshot(), handleId, omittedTriggerMotion, { dataService })).toMatchObject({
        realtimeStatus: "ready",
        savedPropertyKey: "legacyFlag",
        savedPropertyUnavailable: true,
        hintKey: "inspector.motion.data-field-omitted"
      });
      expect(getNodeMotionDataProblemKey(editor.getSnapshot(), handleId, omittedTriggerMotion)).toBeNull();

      // Trigger with runningStatus: supports eq/ne/numeric operators and enum select options for eq/ne
      const statusTriggerMotion: NodeMotion = {
        ...omittedTriggerMotion,
        trigger: {
          kind: "data-condition",
          propertyKey: DATA_DEVICE_RUNNING_STATUS_KEY,
          operator: "eq",
          value: 1
        }
      };
      const statusFields = buildNodeMotionFields(statusTriggerMotion, "ready", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      const statusOpField = statusFields.find((f) => f.id === "motion.dataOperator");
      const statusValField = statusFields.find((f) => f.id === "motion.dataValue");
      expect(statusOpField?.options?.map((o) => o.value)).toEqual([...NODE_MOTION_DATA_OPERATORS]);
      expect(statusValField?.kind).toBe("select");
      expect(statusValField?.value).toBe("1");
      expect(statusValField?.options?.map((o) => ({ value: o.value, label: o.label }))).toEqual([
        { value: "0", label: "停机 (0)" },
        { value: "1", label: "运行 (1)" },
        { value: "2", label: "故障 (2)" }
      ]);
      const updatedStatusMotion = updateNodeMotionField(statusTriggerMotion, "motion.dataValue", "2", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      expect(updatedStatusMotion && updatedStatusMotion.kind === "fixed-rotation" ? updatedStatusMotion.trigger : null).toEqual({
        kind: "data-condition",
        propertyKey: DATA_DEVICE_RUNNING_STATUS_KEY,
        operator: "eq",
        value: 2
      });
      expect(resolveNodeMotionDataInspectorState(editor.getSnapshot(), handleId, statusTriggerMotion, { dataService })).toMatchObject({
        realtimeStatus: "ready",
        savedPropertyUnavailable: false,
        hintKey: null,
        enumHints: [
          { value: 0, desc: "停机" },
          { value: 1, desc: "运行" },
          { value: 2, desc: "故障" }
        ]
      });

      // Trigger with string valueEnum ("mode") exposes eq/ne only + enum options
      const modeTriggerMotion: NodeMotion = {
        ...omittedTriggerMotion,
        trigger: { kind: "data-condition", propertyKey: "mode", operator: "eq", value: "auto" }
      };
      const modeFields = buildNodeMotionFields(modeTriggerMotion, "ready", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      expect(modeFields.find((f) => f.id === "motion.dataOperator")?.options?.map((o) => o.value)).toEqual(["eq", "ne"]);
      expect(modeFields.find((f) => f.id === "motion.dataValue")).toMatchObject({
        kind: "select",
        value: "auto",
        options: [
          { value: "auto", label: "自动 (auto)" },
          { value: "manual", label: "手动 (manual)" }
        ]
      });

      // Flow-color mapping supports runningStatus + all data[] field types and enum value options
      const flowColorStatus: FlowColorDataMappingMotion = {
        kind: "data-mapping",
        propertyKey: DATA_DEVICE_RUNNING_STATUS_KEY,
        property: "flow-color"
      };
      expect(getFlowColorRuleOperators(editor.getSnapshot(), handleId, flowColorStatus, { dataService })).toEqual(
        NODE_MOTION_DATA_OPERATORS
      );
      const withRule = addFlowColorMappingRule(flowColorStatus, editor.getSnapshot(), handleId, { dataService });
      expect(withRule.colorRules).toEqual([{ operator: "eq", value: 0, color: "#ef4444" }]);
      expect(getFlowColorRuleValueKind(withRule.colorRules![0]!, editor.getSnapshot(), handleId, withRule, { dataService })).toBe("number");
      expect(getFlowColorRuleValueOptions(withRule.colorRules![0]!, editor.getSnapshot(), handleId, withRule, { dataService })).toEqual([
        { value: "0", label: "停机 (0)" },
        { value: "1", label: "运行 (1)" },
        { value: "2", label: "故障 (2)" }
      ]);
      const updatedRule = updateFlowColorMappingRuleField(withRule, 0, "value", "2", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      expect(updatedRule?.colorRules?.[0]).toEqual({ operator: "eq", value: 2, color: "#ef4444" });

      // Switching flow-color property from numeric runningStatus to string mode normalizes rules using enum default
      const switchedToMode = updateNodeMotionField(updatedRule!, "motion.dataProperty", "mode", {
        snapshot: editor.getSnapshot(),
        nodeId: handleId,
        dataService
      });
      expect(switchedToMode).toMatchObject({
        kind: "data-mapping",
        property: "flow-color",
        propertyKey: "mode",
        colorRules: [{ operator: "eq", value: "auto", color: "#ef4444" }]
      });
    } finally {
      editor.dispose();
    }
  });

  it("shares a single deviceRealtime request with data display cards in presentation mode, resolves child self-binding vs owner fallback, drives runningStatus triggers and UV mappings, and unsubscribes on exit/dispose", async () => {
    let records: DataDeviceRealtimeItem[] = [
      {
        deviceId: "dev-handle",
        runningStatus: 1,
        runningStatusEnum: [
          { value: 0, desc: "停机" },
          { value: 1, desc: "运行" },
          { value: 2, desc: "故障" }
        ],
        data: [{ key: "opening", desc: "开度", valueType: "number", value: 42, unit: "%" }]
      },
      {
        deviceId: "dev-valve",
        runningStatus: 1,
        runningStatusEnum: [{ value: 1, desc: "正常" }],
        data: [
          { key: "opening", desc: "开度", valueType: "number", value: 90, unit: "%" },
          { key: "pressure", desc: "管压", valueType: "number", value: 4, unit: "bar" }
        ]
      },
      {
        deviceId: "dev-pipe",
        runningStatus: 1,
        runningStatusEnum: [
          { value: 1, desc: "运行" },
          { value: 2, desc: "告警" }
        ],
        data: [{ key: "flowRate", desc: "流速", valueType: "number", value: 50, unit: "m3/h" }]
      }
    ];
    const requestedUrls: string[] = [];
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      requestedUrls.push(request.url);
      return {
        status: 200,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(records)
      };
    });

    const editor = createEditor({ executor });
    try {
      const valveChildren = await importAssembly(editor, "valve", "Valve", ["ValveHandle", "ValveSensor"]);
      await importAssembly(editor, "pipe", "Pipe", ["PipeMesh"]);
      await importAssembly(editor, "tank", "Tank", ["TankBody"]);
      const handleId = valveChildren.ValveHandle!;
      const sensorId = valveChildren.ValveSensor!;

      const connPlant = addStandardConnection(editor, { id: "conn-plant", name: "Plant API" });
      const connUnused = addStandardConnection(editor, {
        id: "conn-unused",
        name: "Unused API",
        baseUrl: "https://unused.example.test"
      });
      bindNode(editor, "valve", connPlant, "dev-valve");
      bindNode(editor, handleId, connPlant, "dev-handle");
      bindNode(editor, "pipe", connPlant, "dev-pipe");
      bindNode(editor, "tank", connUnused, "dev-tank");

      // Data display card referencing the same conn-plant data source
      expect(editor.dispatch({
        type: "create-data-display",
        nodeId: "card-pressure",
        name: "Pressure Card",
        source: { connectionId: connPlant, deviceId: "dev-valve", fieldKey: "pressure" }
      }).ok).toBe(true);

      // ValveHandle (self-bound to dev-handle): opening -> rotation y, runningStatus === 2 -> red highlight
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: handleId,
        motions: [
          {
            id: "handle-opening",
            kind: "data-mapping",
            propertyKey: "opening",
            property: "rotation",
            axis: "y",
            inputMin: 0,
            inputMax: 100,
            outputMin: 0,
            outputMax: 90,
            clamp: true
          },
          {
            id: "handle-fault",
            kind: "material-transition",
            property: "highlight",
            color: "#ef4444",
            emissiveIntensity: 1.5,
            durationSeconds: 0.2,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "data-condition", propertyKey: DATA_DEVICE_RUNNING_STATUS_KEY, operator: "eq", value: 2 }
          }
        ]
      }).ok).toBe(true);

      // ValveSensor (unbound child -> falls back to owner valve -> dev-valve): pressure -> position y
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: sensorId,
        motion: {
          id: "sensor-pressure",
          kind: "data-mapping",
          propertyKey: "pressure",
          property: "position",
          axis: "y",
          inputMin: 0,
          inputMax: 10,
          outputMin: 0,
          outputMax: 5,
          clamp: true
        }
      }).ok).toBe(true);

      // Pipe: UV motion driven by flowRate (flow-speed) and runningStatus (flow-color)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [
          {
            ...createDefaultUvMotion("preset"),
            id: "uv-main",
            preset: "arrows",
            speed: 0.5,
            color: "#0ea5e9",
            trigger: { kind: "scene-load" }
          },
          {
            id: "uv-speed",
            kind: "data-mapping",
            propertyKey: "flowRate",
            property: "flow-speed",
            flowMotionId: "uv-main",
            inputMin: 0,
            inputMax: 100,
            outputMin: 0,
            outputMax: 4,
            clamp: true
          },
          {
            id: "uv-color",
            kind: "data-mapping",
            propertyKey: DATA_DEVICE_RUNNING_STATUS_KEY,
            property: "flow-color",
            flowMotionId: "uv-main",
            colorRules: [
              { operator: "eq", value: 2, color: "#ef4444" },
              { operator: "eq", value: 1, color: "#22c55e" }
            ]
          }
        ]
      }).ok).toBe(true);

      const frames = new Map<number, FrameRequestCallback>();
      let frameHandle = 0;
      const stepFrame = (time: number) => {
        const queued = [...frames.entries()];
        frames.clear();
        for (const [, cb] of queued) cb(time);
      };
      const valveGlb = encodeGlb({
        asset: { version: "2.0" },
        scene: 0,
        scenes: [{ nodes: [0, 1] }],
        nodes: [{ name: "ValveHandle" }, { name: "ValveSensor" }]
      });
      const buildSceneForAsset = async (assetTag: unknown): Promise<Group> => {
        if (assetTag === "valve") {
          const scene = (await new GLTFLoader().parseAsync(valveGlb.buffer, "")).scene;
          for (const partName of ["ValveHandle", "ValveSensor"]) {
            const target = scene.getObjectByName(partName)!;
            const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#cbd5e1" }));
            mesh.name = `${partName}Mesh`;
            target.add(mesh);
          }
          return scene;
        }
        const root = new Group();
        if (assetTag === "pipe") {
          const p = new Mesh(new BoxGeometry(3, 1, 1), new MeshStandardMaterial({ color: "#94a3b8" }));
          p.name = "PipeMesh";
          root.add(p);
        } else {
          const t = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
          t.name = "TankBody";
          root.add(t);
        }
        return root;
      };

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb`, metadata: asset.metadata })),
        loader: { load: async (resolved) => buildSceneForAsset(resolved.metadata?.assetTag) },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (cb) => { frames.set(++frameHandle, cb); return frameHandle; },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      stepFrame(0);

      const handleTarget = runtime.getNodeTarget(handleId)!;
      const handleMesh = handleTarget.getObjectByName("ValveHandleMesh")! as Mesh;
      const sensorTarget = runtime.getNodeTarget(sensorId)!;
      const baseHandleQuat = handleTarget.quaternion.clone();
      const baseSensorY = sensorTarget.position.y;
      const baseHandleMat = handleMesh.material;
      const handleAngleDeg = () => handleTarget.quaternion.angleTo(baseHandleQuat) * (180 / Math.PI);
      const findUvOverlays = () => {
        const overlays: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };

      const dataService = editor.getDataService();

      // Data display card subscribes to conn-plant first -> 1 HTTP request
      const unsubCard = dataService.subscribeDeviceRealtime(connPlant, () => {});
      await dataService.refreshDeviceRealtime(connPlant);
      expect(executor).toHaveBeenCalledTimes(1);
      expect(dataService.getDeviceRealtimeState(connPlant).subscriberCount).toBe(1);

      // Enter presentation mode -> motion controller shares the exact same subscription (ZERO extra requests, ZERO unused requests!)
      runtime.setPresentationMode?.(true);
      expect(executor).toHaveBeenCalledTimes(1);
      expect(requestedUrls.some((url) => url.includes("unused.example.test"))).toBe(false);
      expect(dataService.getDeviceRealtimeState(connPlant).subscriberCount).toBe(2);
      expect(dataService.getDeviceRealtimeState(connUnused).subscriberCount).toBe(0);

      // Cached readings apply immediately:
      // - ValveHandle uses OWN binding dev-handle (opening 42% -> 37.8°, NOT dev-valve's 90%!)
      // - ValveSensor falls back to OWNER valve -> dev-valve (pressure 4/10 * 5 = +2.0 units)
      // - Pipe UV uses dev-pipe runningStatus=1 -> #22c55e, flowRate=50 -> speed 2.0 cycles/s
      expect(handleAngleDeg()).toBeCloseTo(37.8, 2);
      expect(sensorTarget.position.y).toBeCloseTo(baseSensorY + 2, 3);
      expect(handleMesh.material).toBe(baseHandleMat);
      const overlays = findUvOverlays();
      expect(overlays).toHaveLength(1);
      const uvMat = overlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect((uvMat.uniforms.uColor!.value as Color).getHexString()).toBe("22c55e");
      stepFrame(100);
      const p0 = uvMat.uniforms.uPhase!.value as number;
      stepFrame(200); // dt = 0.1s at speed 2.0 -> +0.2
      expect((uvMat.uniforms.uPhase!.value as number) - p0).toBeCloseTo(0.2, 4);

      // Next reading: runningStatus transitions 1 -> 2 on dev-handle & dev-pipe!
      records = [
        { ...records[0]!, runningStatus: 2, data: [{ key: "opening", desc: "开度", valueType: "number", value: 80, unit: "%" }] },
        records[1]!,
        { ...records[2]!, runningStatus: 2 }
      ];
      await dataService.refreshDeviceRealtime(connPlant);
      expect(executor).toHaveBeenCalledTimes(2);
      expect(handleAngleDeg()).toBeCloseTo(72, 2);
      expect((uvMat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
      stepFrame(300);
      stepFrame(500);
      expect((handleMesh.material as MeshStandardMaterial).emissive.getHexString()).toBe("ef4444");

      // Exit presentation mode -> releases motion subscription (card still has 1), restores base poses & cleans up overlays
      runtime.setPresentationMode?.(false);
      expect(dataService.getDeviceRealtimeState(connPlant).subscriberCount).toBe(1);
      expect(handleAngleDeg()).toBeCloseTo(0, 4);
      expect(sensorTarget.position.y).toBeCloseTo(baseSensorY, 4);
      expect(handleMesh.material).toBe(baseHandleMat);
      expect(findUvOverlays()).toHaveLength(0);

      // Unsubscribing the data display card drops subscriber count to 0
      unsubCard();
      expect(dataService.getDeviceRealtimeState(connPlant).subscriberCount).toBe(0);

      // Re-entering presentation mode subscribes again, and editor.dispose() releases subscription cleanly
      runtime.setPresentationMode?.(true);
      expect(dataService.getDeviceRealtimeState(connPlant).subscriberCount).toBe(1);
      editor.dispose();
      expect(dataService.getDeviceRealtimeState(connPlant).subscriberCount).toBe(0);
    } finally {
      if (!editor.disposed) editor.dispose();
    }
  });

  it("degrades safely (no trigger firing, restores base pose/speed/color) on HTTP failure, auth pause, missing device, missing property, null value, and type mismatch", async () => {
    let responseStatus = 200;
    let records: DataDeviceRealtimeItem[] = [
      {
        deviceId: "dev-unit",
        runningStatus: 2,
        runningStatusEnum: [
          { value: 0, desc: "停机" },
          { value: 1, desc: "运行" },
          { value: 2, desc: "告警" }
        ],
        data: [
          { key: "opening", desc: "开度", valueType: "number", value: 50, unit: "%" },
          { key: "flowRate", desc: "流速", valueType: "number", value: 50, unit: "m3/h" },
          { key: "mode", desc: "模式", valueType: "string", value: "normal" },
          { key: "temperature", desc: "温度", valueType: "number", value: 40, unit: "°C" }
        ]
      }
    ];
    const executor: DataRequestExecutor = async () => ({
      status: responseStatus,
      headers: { "content-type": "application/json" },
      body: responseStatus === 200 ? JSON.stringify(records) : JSON.stringify({ error: "fail" })
    });

    const editor = createEditor({ executor });
    try {
      await importAssembly(editor, "unit", "Unit", ["UnitMesh"]);
      const connId = addStandardConnection(editor);
      bindNode(editor, "unit", connId, "dev-unit");

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "unit",
        motions: [
          {
            id: "rt-rot",
            kind: "data-mapping",
            propertyKey: "opening",
            property: "rotation",
            axis: "y",
            inputMin: 0,
            inputMax: 100,
            outputMin: 0,
            outputMax: 90,
            clamp: true
          },
          {
            ...createDefaultUvMotion("preset"),
            id: "uv-1",
            preset: "arrows",
            speed: 0.5,
            color: "#0ea5e9",
            trigger: { kind: "scene-load" }
          },
          {
            id: "uv-speed",
            kind: "data-mapping",
            propertyKey: "flowRate",
            property: "flow-speed",
            flowMotionId: "uv-1",
            inputMin: 0,
            inputMax: 100,
            outputMin: 0,
            outputMax: 4,
            clamp: true
          },
          {
            id: "uv-color",
            kind: "data-mapping",
            propertyKey: DATA_DEVICE_RUNNING_STATUS_KEY,
            property: "flow-color",
            flowMotionId: "uv-1",
            colorRules: [{ operator: "eq", value: 2, color: "#ef4444" }]
          },
          {
            id: "mode-ne-trigger",
            kind: "scale",
            fromScale: 1,
            toScale: 2,
            origin: "pivot",
            durationSeconds: 0.1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "data-condition", propertyKey: "mode", operator: "ne", value: "normal" }
          },
          {
            id: "temp-gt-trigger",
            kind: "one-way-translation",
            axis: "y",
            distance: 2,
            durationSeconds: 0.1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "data-condition", propertyKey: "temperature", operator: "gt", value: 80 }
          }
        ]
      }).ok).toBe(true);

      const frames = new Map<number, FrameRequestCallback>();
      let frameHandle = 0;
      const stepFrame = (time: number) => {
        const queued = [...frames.entries()];
        frames.clear();
        for (const [, cb] of queued) cb(time);
      };
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/unit.glb" })),
        loader: {
          load: async () => {
            const root = new Group();
            const mesh = new Mesh(new BoxGeometry(2, 1, 1), new MeshStandardMaterial({ color: "#cbd5e1" }));
            mesh.name = "UnitMesh";
            root.add(mesh);
            return root;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (cb) => { frames.set(++frameHandle, cb); return frameHandle; },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      stepFrame(0);

      const unitObj = runtime.getNodeTarget("unit")!;
      const baseQuat = unitObj.quaternion.clone();
      const basePos = unitObj.position.clone();
      const angleDeg = () => unitObj.quaternion.angleTo(baseQuat) * (180 / Math.PI);
      const getUvMat = () => {
        let found: Mesh | null = null;
        runtime.scene.traverse((obj) => {
          if (!found && (obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
            found = obj as Mesh;
          }
        });
        expect(found).not.toBeNull();
        return found!.material as { uniforms: Record<string, { value: unknown }> };
      };

      const dataService = editor.getDataService();
      runtime.setPresentationMode?.(true);
      await dataService.refreshDeviceRealtime(connId);
      const uvMat = getUvMat();

      // Baseline healthy state: opening=50 -> 45°, runningStatus=2 -> #ef4444, flowRate=50 -> speed 2.0
      expect(angleDeg()).toBeCloseTo(45, 2);
      expect((uvMat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
      expect(unitObj.scale.x).toBeCloseTo(1, 4);
      expect(unitObj.position.y).toBeCloseTo(basePos.y, 4);
      stepFrame(0);
      const p0 = uvMat.uniforms.uPhase!.value as number;
      stepFrame(100); // dt=0.1s at speed 2.0 -> +0.2
      expect(uvMat.uniforms.uPhase!.value as number).toBeCloseTo(wrapUvMotionPhase(p0 + 0.2), 4);

      const expectDegradedToBase = (tStart: number) => {
        expect(angleDeg()).toBeCloseTo(0, 2);
        expect((uvMat.uniforms.uColor!.value as Color).getHexString()).toBe("0ea5e9");
        stepFrame(tStart);
        const beforePhase = uvMat.uniforms.uPhase!.value as number;
        stepFrame(tStart + 200); // dt=0.2s at base speed 0.5 -> +0.1
        expect(uvMat.uniforms.uPhase!.value as number).toBeCloseTo(wrapUvMotionPhase(beforePhase + 0.1), 3);
        // Neither ne nor gt trigger fired during degradation!
        expect(unitObj.scale.x).toBeCloseTo(1, 4);
        expect(unitObj.position.y).toBeCloseTo(basePos.y, 4);
      };

      // 1. HTTP 500 request failure
      responseStatus = 500;
      await dataService.refreshDeviceRealtime(connId);
      expectDegradedToBase(200);

      // 2. 401 authentication pause
      responseStatus = 401;
      await dataService.refreshDeviceRealtime(connId);
      expect(dataService.getDeviceRealtimeState(connId).status).toBe("paused");
      expectDegradedToBase(500);

      // Resume auth -> recovers cleanly
      responseStatus = 200;
      dataService.setHostCapabilities({ authRevision: 1 });
      await dataService.refreshDeviceRealtime(connId);
      expect(angleDeg()).toBeCloseTo(45, 2);
      expect((uvMat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");

      // 3. Missing device in response
      records = [];
      await dataService.refreshDeviceRealtime(connId);
      expectDegradedToBase(800);

      // 4. Missing properties on device (and runningStatus=0 -> base color)
      records = [{
        deviceId: "dev-unit",
        runningStatus: 0,
        runningStatusEnum: [{ value: 0, desc: "停机" }],
        data: []
      }];
      await dataService.refreshDeviceRealtime(connId);
      expectDegradedToBase(1100);

      // 5. Null values on properties
      records = [{
        deviceId: "dev-unit",
        runningStatus: 0,
        runningStatusEnum: [{ value: 0, desc: "停机" }],
        data: [
          { key: "opening", desc: "开度", valueType: "number", value: null, unit: "%" },
          { key: "flowRate", desc: "流速", valueType: "number", value: null, unit: "m3/h" },
          { key: "mode", desc: "模式", valueType: "string", value: null },
          { key: "temperature", desc: "温度", valueType: "number", value: null, unit: "°C" }
        ]
      }];
      await dataService.refreshDeviceRealtime(connId);
      expectDegradedToBase(1400);

      // 6. Type mismatch (string/boolean where number expected, number where string expected)
      records = [{
        deviceId: "dev-unit",
        runningStatus: 0,
        runningStatusEnum: [{ value: 0, desc: "停机" }],
        data: [
          { key: "opening", desc: "开度", valueType: "string", value: "fifty" },
          { key: "flowRate", desc: "流速", valueType: "boolean", value: true },
          { key: "mode", desc: "模式", valueType: "number", value: 123 },
          { key: "temperature", desc: "温度", valueType: "string", value: "hot" }
        ]
      }];
      await dataService.refreshDeviceRealtime(connId);
      expectDegradedToBase(1700);

      // 7. Recovery with valid matching values -> mapping + both rising-edge triggers fire cleanly!
      records = [{
        deviceId: "dev-unit",
        runningStatus: 2,
        runningStatusEnum: [{ value: 2, desc: "告警" }],
        data: [
          { key: "opening", desc: "开度", valueType: "number", value: 80, unit: "%" },
          { key: "flowRate", desc: "流速", valueType: "number", value: 75, unit: "m3/h" },
          { key: "mode", desc: "模式", valueType: "string", value: "fault" },
          { key: "temperature", desc: "温度", valueType: "number", value: 95, unit: "°C" }
        ]
      }];
      await dataService.refreshDeviceRealtime(connId);
      expect(angleDeg()).toBeCloseTo(72, 2);
      expect((uvMat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
      stepFrame(2000);
      stepFrame(2200);
      expect(unitObj.scale.x).toBeCloseTo(2, 3);
      expect(unitObj.position.y).toBeCloseTo(basePos.y + 2, 3);

      runtime.setPresentationMode?.(false);
    } finally {
      editor.dispose();
    }
  });
});
