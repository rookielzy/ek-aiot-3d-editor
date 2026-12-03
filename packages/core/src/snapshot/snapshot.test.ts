import { describe, expect, it } from "vitest";
import { Object3D } from "three";
import { createLightDefinition } from "../lights/defaults";
import { createEmptySnapshot, createLightNode, createTransform } from "./defaults";
import { migrateSerializedSnapshot } from "./migrations";
import type { SceneSnapshot, V5SceneSnapshot, V4SceneSnapshot, V7SceneSnapshot, V8SceneSnapshot, V9SceneSnapshot, V10SceneSnapshot } from "./types";
import { isJsonCompatible, validateSceneSnapshot } from "./validation";

describe("scene snapshot contract", () => {
  it("creates a versioned JSON-compatible empty snapshot", () => {
    const snapshot = createEmptySnapshot("scene-a");

    expect(snapshot.version).toBe(11);
    expect(snapshot.scene.id).toBe("scene-a");
    expect(snapshot.nodes).toEqual({});
    expect(snapshot.rootNodeIds).toEqual([]);
    expect(snapshot.dataSources).toEqual({ connections: {}, bindings: {} });
    expect("queries" in snapshot.dataSources).toBe(false);
    expect(snapshot.materials).toEqual({ definitions: {}, assignments: {} });
    expect(snapshot.environment.lighting.source).toEqual({ kind: "none" });
    expect(snapshot.environment.background.source).toEqual({ kind: "none" });
    expect(snapshot.lights).toEqual({});
    expect(snapshot.cameras).toEqual({});
    expect(snapshot.presentation).toEqual({ defaultCameraId: null });
    expect(snapshot.problems).toEqual({ acknowledged: {} });
    expect(snapshot.selection).toEqual({ nodeId: null, nodeIds: [], objectId: null, objectIds: [] });
    expect(isJsonCompatible(snapshot)).toBe(true);
    expect(validateSceneSnapshot(snapshot)).toEqual({ ok: true, errors: [], danglingDataReferences: [] });
  });

  it("rejects browser and runtime objects before serialization", () => {
    const runtimeObject = new URL("blob:https://example.test/runtime");
    const snapshot = {
      ...createEmptySnapshot("scene-a"),
      metadata: {
        runtimeObject
      }
    };

    const result = validateSceneSnapshot(snapshot);

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("JSON-compatible");
  });

  it.each([
    ["function", () => undefined],
    ["Object3D", new Object3D()],
    ["class instance", new (class RuntimeValue {})()],
    ["object URL", new URL("blob:https://example.test/runtime")],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY]
  ])("rejects %s metadata as non-JSON-compatible", (_label, value) => {
    const snapshot = {
      ...createEmptySnapshot("scene-a"),
      metadata: { value }
    };

    const result = validateSceneSnapshot(snapshot);

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("JSON-compatible");
  });

  it("rejects File and Blob metadata when browser constructors are available", () => {
    const values = [
      typeof Blob === "undefined" ? undefined : new Blob(["runtime"]),
      typeof File === "undefined" ? undefined : new File(["runtime"], "runtime.txt")
    ].filter((value): value is Blob | File => Boolean(value));

    for (const value of values) {
      const result = validateSceneSnapshot({
        ...createEmptySnapshot("scene-a"),
        metadata: { value }
      });

      expect(result.ok).toBe(false);
      expect(result.errors.join("\n")).toContain("JSON-compatible");
    }
  });

  it("rejects circular metadata as non-JSON-compatible", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const snapshot = {
      ...createEmptySnapshot("scene-a"),
      metadata: circular
    };

    const result = validateSceneSnapshot(snapshot);

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("JSON-compatible");
  });

  it("rejects missing object, asset, and selection references", () => {
    const snapshot = {
      ...createEmptySnapshot("scene-a"),
      nodes: {
        "object-a": {
          id: "object-a",
          kind: "object",
          name: "Broken",
          objectId: "object-a",
          parentId: null,
          children: ["missing-child"],
          transform: createTransform()
        }
      },
      rootNodeIds: ["missing-root"],
      objects: {
        "object-a": {
          id: "object-a",
          name: "Broken",
          kind: "glb",
          parentId: null,
          children: ["missing-child"],
          asset: { id: "missing-asset", kind: "glb" },
          transform: createTransform()
        }
      },
      rootObjectIds: ["missing-root"],
      selection: {
        nodeId: "missing-selection",
        nodeIds: ["missing-selection", "missing-selection"],
        objectId: "missing-selection",
        objectIds: ["missing-selection", "missing-selection"]
      }
    };

    const result = validateSceneSnapshot(snapshot);

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("Root node missing-root");
    expect(result.errors.join("\n")).toContain("Selected node missing-selection");
    expect(result.errors.join("\n")).toContain("Root object missing-root");
    expect(result.errors.join("\n")).toContain("Selected object missing-selection");
    expect(result.errors.join("\n")).toContain("must not be duplicated");
    expect(result.errors.join("\n")).toContain("child missing-child");
    expect(result.errors.join("\n")).toContain("asset missing-asset");
  });

  it("rejects primary selection outside the ordered selected IDs", () => {
    const snapshot: SceneSnapshot = {
      ...createValidObjectSnapshot(),
      selection: {
        nodeId: "object-b",
        nodeIds: ["object-a"],
        objectId: "object-b",
        objectIds: ["object-a"]
      }
    };

    const result = validateSceneSnapshot(snapshot);

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("Primary selected node object-b");
    expect(result.errors.join("\n")).toContain("Primary selected object object-b");
  });

  it.each([
    ["missing payload", (snapshot: SceneSnapshot) => ({ ...snapshot, nodes: { ...snapshot.nodes, "object-a": { ...snapshot.nodes["object-a"], objectId: "missing" } } })],
    ["duplicate child", (snapshot: SceneSnapshot) => ({ ...snapshot, nodes: { ...snapshot.nodes, "object-a": { ...snapshot.nodes["object-a"], children: ["object-b", "object-b"] } } })],
    ["child-parent mismatch", (snapshot: SceneSnapshot) => ({ ...snapshot, nodes: { ...snapshot.nodes, "object-a": { ...snapshot.nodes["object-a"], children: ["object-b"] }, "object-b": { ...snapshot.nodes["object-b"], parentId: null } } })],
    ["cycle", (snapshot: SceneSnapshot) => ({ ...snapshot, nodes: { ...snapshot.nodes, "object-a": { ...snapshot.nodes["object-a"], parentId: "object-b", children: ["object-b"] }, "object-b": { ...snapshot.nodes["object-b"], parentId: "object-a", children: ["object-a"] } }, rootNodeIds: [] })],
    ["invalid root", (snapshot: SceneSnapshot) => ({ ...snapshot, rootNodeIds: ["missing"] })],
    ["invalid transform", (snapshot: SceneSnapshot) => ({ ...snapshot, nodes: { ...snapshot.nodes, "object-a": { ...snapshot.nodes["object-a"], transform: { position: [0, Number.NaN, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } } } })],
    ["duplicate selection", (snapshot: SceneSnapshot) => ({ ...snapshot, selection: { nodeId: "object-a", nodeIds: ["object-a", "object-a"], objectId: "object-a", objectIds: ["object-a"] } })],
    ["object selection mirror mismatch", (snapshot: SceneSnapshot) => ({ ...snapshot, selection: { nodeId: "object-a", nodeIds: ["object-a"], objectId: "object-b", objectIds: ["object-b"] } })]
  ])("rejects invalid node graph: %s", (_label, mutate) => {
    const result = validateSceneSnapshot(mutate(createValidObjectSnapshot()));

    expect(result.ok).toBe(false);
  });

  it("rejects camera payload and node mirror divergence", () => {
    const snapshot: SceneSnapshot = {
      ...createEmptySnapshot("scene-a"),
      cameras: {
        "view-a": {
          id: "view-a",
          name: "Hero",
          projection: { kind: "perspective", fov: 50 },
          position: [1, 2, 3],
          target: [0, 0, 0],
          near: 0.1,
          far: 1000,
          metadata: { tag: "payload" }
        }
      },
      nodes: {
        "view-a": {
          id: "view-a",
          kind: "camera",
          name: "Different",
          cameraId: "view-a",
          parentId: null,
          children: [],
          transform: createTransform({ position: [3, 2, 1] }),
          metadata: { tag: "node" }
        }
      },
      rootNodeIds: ["view-a"]
    };

    const result = validateSceneSnapshot(snapshot);

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("name must mirror");
    expect(result.errors.join("\n")).toContain("transform position must mirror");
    expect(result.errors.join("\n")).toContain("metadata must mirror");
  });

  it("rejects non-string asset labels", () => {
    const snapshot = {
      ...createEmptySnapshot("scene-a"),
      assets: {
        "asset-a": {
          id: "asset-a",
          kind: "glb",
          label: 123
        }
      }
    };

    const result = validateSceneSnapshot(snapshot);

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("label must be a string");
  });

  it("migrates v5 snapshots by adding empty presentation state", () => {
    const { cameras: _cameras, presentation: _presentation, ...v5 } = createValidObjectSnapshot();
    const migrated = migrateSerializedSnapshot({
      ...v5,
      version: 5
    } satisfies V5SceneSnapshot);

    expect(migrated.version).toBe(11);
    expect(migrated.cameras).toEqual({});
    expect(migrated.presentation).toEqual({ defaultCameraId: null });
    expect(migrated.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(migrated.nodes["object-a"]).toEqual(v5.nodes["object-a"]);
    expect(migrated.objects["object-a"]).toEqual(v5.objects["object-a"]);
  });

  it("migrates v4 snapshots without inventing imported targets", () => {
    const v4: V4SceneSnapshot = {
      ...createValidObjectSnapshot(),
      version: 4,
      nodes: {
        "object-a": createValidObjectSnapshot().nodes["object-a"],
        "object-b": createValidObjectSnapshot().nodes["object-b"]
      }
    };

    const migrated = migrateSerializedSnapshot(v4);

    expect(migrated.version).toBe(11);
    expect(migrated.cameras).toEqual({});
    expect(migrated.presentation).toEqual({ defaultCameraId: null });
    expect(migrated.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(Object.values(migrated.nodes).some((node) => node.kind === "imported")).toBe(false);
    expect(migrated.nodes["object-a"]).toEqual(v4.nodes["object-a"]);
  });

  it("migrates v7 lights by adding disabled shadow defaults to shadow-capable kinds", () => {
    const { lights: _lights, ...base } = createEmptySnapshot("scene-a");
    const ambient = createLightDefinition("ambient", { id: "ambient" });
    const directional = {
      id: "directional",
      kind: "directional" as const,
      name: "Sun",
      color: "#ffffff",
      intensity: 1,
      transform: createTransform(),
      target: [0, 0, 0] as [number, number, number]
    };
    const point = {
      id: "point",
      kind: "point" as const,
      name: "Bulb",
      color: "#ffffff",
      intensity: 1,
      transform: createTransform()
    };
    const spot = {
      id: "spot",
      kind: "spot" as const,
      name: "Spot",
      color: "#ffffff",
      intensity: 1,
      transform: createTransform(),
      target: [0, 0, 0] as [number, number, number],
      angle: Math.PI / 4
    };
    const v7: V7SceneSnapshot = {
      ...base,
      version: 7,
      nodes: {
        ambient: createLightNode(ambient),
        directional: createLightNode(directional),
        point: createLightNode(point),
        spot: createLightNode(spot)
      },
      rootNodeIds: ["ambient", "directional", "point", "spot"],
      lights: {
        ambient,
        directional,
        point,
        spot
      }
    };

    const migrated = migrateSerializedSnapshot(v7);

    expect(migrated.version).toBe(11);
    expect(migrated.dataSources).toEqual({ connections: {}, bindings: {} });
    expect("shadow" in migrated.lights.ambient).toBe(false);
    expect(migrated.lights.directional).toMatchObject({
      kind: "directional",
      shadow: {
        enabled: false,
        mapSize: { width: 1024, height: 1024 },
        camera: { near: 0.5, far: 500, left: -10, right: 10, top: 10, bottom: -10 }
      }
    });
    expect(migrated.lights.point).toMatchObject({
      kind: "point",
      shadow: {
        enabled: false,
        mapSize: { width: 512, height: 512 },
        camera: { near: 0.5, far: 100 }
      }
    });
    expect(migrated.lights.spot).toMatchObject({
      kind: "spot",
      shadow: {
        enabled: false,
        mapSize: { width: 1024, height: 1024 },
        camera: { near: 0.5, far: 100 }
      }
    });
  });

  it("migrates v8 snapshots by adding an empty data source domain", () => {
    const { dataSources: _dataSources, ...v8 } = createValidObjectSnapshot();
    const migrated = migrateSerializedSnapshot({
      ...v8,
      version: 8
    } satisfies V8SceneSnapshot);

    expect(migrated.version).toBe(11);
    expect(migrated.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(migrated.nodes["object-a"]).toEqual(v8.nodes["object-a"]);
    expect(migrated.selection).toEqual(v8.selection);
  });

  it("migrates v9 snapshots by preserving connections and endpoints while discarding legacy queries, bindings, motions, and timelines", () => {
    const base = createValidImportedSnapshot();
    const connection = createStandardConnection("connection-a");
    const v9 = {
      ...base,
      version: 9 as const,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"],
          motion: { kind: "spin", axis: "y", speed: 1 }
        }
      },
      timelines: [{ id: "legacy-tl", name: "Old", durationSeconds: 2, tracks: [] }],
      dataSources: {
        connections: { "connection-a": connection },
        queries: { "query-a": { id: "query-a", connectionId: "connection-a", name: "Legacy" } },
        bindings: { "object-a": { objectNodeId: "object-a", queryId: "query-a", deviceId: "dev-1", enabled: true } }
      }
    } as unknown as V9SceneSnapshot;

    const migrated = migrateSerializedSnapshot(v9);

    expect(migrated.version).toBe(11);
    expect(migrated.dataSources).toEqual({
      connections: { "connection-a": connection },
      bindings: {}
    });
    expect("queries" in migrated.dataSources).toBe(false);
    expect("motion" in migrated.nodes["object-a"]).toBe(false);
    expect(migrated.timelines).toBeUndefined();
    expect(migrated.objects["object-a"]).toEqual(base.objects["object-a"]);
  });

  it("migrates v10 snapshots by preserving connections, endpoints, motions, data display cards, and timelines while clearing legacy queries and bindings", () => {
    const base = createValidImportedSnapshot();
    const connection = createStandardConnection("connection-a");
    const light = createLightDefinition("point", { id: "light-a", name: "Spot" });
    const camera = {
      id: "cam-a",
      name: "Front",
      projection: { kind: "perspective" as const, fov: 50 },
      position: [1, 2, 3] as [number, number, number],
      target: [0, 0, 0] as [number, number, number],
      near: 0.1,
      far: 100
    };
    const motion = {
      id: "motion-a",
      kind: "fixed-rotation" as const,
      axis: "y" as const,
      degrees: 90,
      durationSeconds: 1,
      easing: "linear" as const
    };
    const timelines = [{
      id: "tl-1",
      name: "Sequence",
      durationSeconds: 3,
      tracks: [],
      actions: [{
        id: "act-1",
        kind: "node-motion" as const,
        nodeId: "object-a",
        motionId: "motion-a",
        startTimeSeconds: 0
      }]
    }];
    const v10 = {
      ...base,
      version: 10 as const,
      lights: { "light-a": light },
      cameras: { "cam-a": camera },
      nodes: {
        ...base.nodes,
        "object-a": { ...base.nodes["object-a"], motions: [motion] },
        "light-a": createLightNode(light),
        "cam-a": {
          id: "cam-a",
          kind: "camera" as const,
          name: "Front",
          cameraId: "cam-a",
          parentId: null,
          children: [],
          transform: createTransform({ position: [1, 2, 3] })
        },
        "card-a": {
          id: "card-a",
          kind: "data-display" as const,
          name: "Temp Card",
          parentId: null,
          children: [],
          transform: createTransform({ position: [0, 2, 0] }),
          source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: "temperature" },
          style: {
            width: 120,
            height: 48,
            backgroundColor: "#111827",
            borderColor: "#334155",
            fontSize: 16,
            textColor: "#f8fafc"
          }
        }
      },
      rootNodeIds: [...base.rootNodeIds, "light-a", "cam-a", "card-a"],
      timelines,
      dataSources: {
        connections: { "connection-a": connection },
        queries: { "query-a": { id: "query-a", connectionId: "connection-a", name: "Old Query" } },
        bindings: {
          "object-a": {
            objectNodeId: "object-a",
            queryId: "query-a",
            deviceId: "pump-01",
            enabled: true,
            parameterOverrides: {},
            details: [{ key: "temp", label: null, precision: 1 }],
            color: null
          }
        }
      }
    } as unknown as V10SceneSnapshot;

    const migrated = migrateSerializedSnapshot(v10);

    expect(migrated.version).toBe(11);
    expect(migrated.dataSources).toEqual({
      connections: { "connection-a": connection },
      bindings: {}
    });
    expect("queries" in migrated.dataSources).toBe(false);
    expect(migrated.nodes["object-a"]).toMatchObject({ motions: [motion] });
    expect(migrated.nodes["card-a"]).toMatchObject({
      kind: "data-display",
      source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: "temperature" }
    });
    expect(migrated.lights["light-a"]).toEqual(light);
    expect(migrated.cameras["cam-a"]).toEqual(camera);
    expect(migrated.timelines).toEqual(timelines);
  });

  it("validates v11 pure node device bindings on object and imported nodes and rejects extra fields or non-model targets", () => {
    const base = createValidImportedSnapshot();
    const connection = createStandardConnection("connection-a");
    const valid: SceneSnapshot = {
      ...base,
      dataSources: {
        connections: { "connection-a": connection },
        bindings: {
          "object-a": { nodeId: "object-a", connectionId: "connection-a", deviceId: "pump-01" },
          "imported-root": { nodeId: "imported-root", connectionId: "connection-a", deviceId: "pump-01" }
        }
      }
    };
    expect(validateSceneSnapshot(valid)).toEqual({ ok: true, errors: [], danglingDataReferences: [] });

    // Rejects extra/runtime/metadata fields on a binding (ADR-0004).
    const withExtraField = {
      ...valid,
      dataSources: {
        ...valid.dataSources,
        bindings: {
          "object-a": {
            nodeId: "object-a",
            connectionId: "connection-a",
            deviceId: "pump-01",
            deviceName: "Pump 1"
          }
        }
      }
    };
    expect(validateSceneSnapshot(withExtraField).ok).toBe(false);
    expect(validateSceneSnapshot(withExtraField).danglingDataReferences).toEqual([]);

    // Rejects legacy queries key in v11.
    const withLegacyQueries = {
      ...valid,
      dataSources: {
        ...valid.dataSources,
        queries: {}
      }
    };
    expect(validateSceneSnapshot(withLegacyQueries).ok).toBe(false);

    // Flags missing connection and incomplete endpoints as dangling references.
    const missingConn = validateSceneSnapshot({
      ...valid,
      dataSources: {
        connections: {},
        bindings: {
          "object-a": { nodeId: "object-a", connectionId: "connection-missing", deviceId: "pump-01" }
        }
      }
    });
    expect(missingConn.ok).toBe(false);
    expect(missingConn.danglingDataReferences).toMatchObject([{ code: "connection-missing" }]);

    const incompleteEndpoints = validateSceneSnapshot({
      ...valid,
      dataSources: {
        connections: {
          "connection-a": {
            ...connection,
            deviceEndpoints: { deviceList: connection.deviceEndpoints!.deviceList }
          }
        },
        bindings: {
          "object-a": { nodeId: "object-a", connectionId: "connection-a", deviceId: "pump-01" }
        }
      }
    });
    expect(incompleteEndpoints.ok).toBe(false);
    expect(incompleteEndpoints.danglingDataReferences).toMatchObject([{ code: "connection-endpoints-incomplete" }]);

    // Rejects binding targeting a group node.
    const groupTarget = validateSceneSnapshot({
      ...valid,
      nodes: {
        ...valid.nodes,
        "group-a": {
          id: "group-a",
          kind: "group",
          name: "Group A",
          parentId: null,
          children: [],
          transform: createTransform()
        }
      },
      rootNodeIds: [...valid.rootNodeIds, "group-a"],
      dataSources: {
        connections: { "connection-a": connection },
        bindings: {
          "group-a": { nodeId: "group-a", connectionId: "connection-a", deviceId: "pump-01" }
        }
      }
    });
    expect(groupTarget.ok).toBe(false);
    expect(groupTarget.danglingDataReferences).toMatchObject([{ code: "target-not-model" }]);
  });

  it("accepts valid imported GLB target nodes owned by a GLB object", () => {
    const snapshot: SceneSnapshot = {
      ...createValidObjectSnapshot(),
      nodes: {
        ...createValidObjectSnapshot().nodes,
        "object-a": {
          ...createValidObjectSnapshot().nodes["object-a"],
          children: ["imported-root"]
        },
        "imported-root": {
          id: "imported-root",
          kind: "imported",
          name: "Panel",
          ownerObjectId: "object-a",
          importKey: "glb:object-a/node:nodes/0",
          source: { kind: "node", path: "nodes/0", index: 0 },
          parentId: "object-a",
          children: [],
          materialSlots: [{
            slotKey: "glb:object-a/slot:meshes/0/primitives/0:material-0",
            label: "Red",
            source: {
              kind: "material-slot",
              path: "meshes/0/primitives/0",
              meshIndex: 0,
              primitiveIndex: 0,
              materialIndex: 0
            }
          }],
          remap: { status: "resolved", metadata: { fingerprint: "nodes/0" } },
          metadata: { durable: true }
        }
      }
    };

    expect(validateSceneSnapshot(snapshot)).toEqual({ ok: true, errors: [], danglingDataReferences: [] });
  });

  it.each([
    ["missing owner", (snapshot: SceneSnapshot) => ({
      ...snapshot,
      nodes: { ...snapshot.nodes, "imported-root": { ...snapshot.nodes["imported-root"], ownerObjectId: "missing" } }
    })],
    ["duplicate import key", (snapshot: SceneSnapshot) => ({
      ...snapshot,
      nodes: {
        ...snapshot.nodes,
        "object-a": { ...snapshot.nodes["object-a"], children: ["imported-root", "imported-child"] },
        "imported-child": {
          ...snapshot.nodes["imported-root"],
          id: "imported-child",
          parentId: "object-a"
        }
      }
    })],
    ["regular child under imported", (snapshot: SceneSnapshot) => ({
      ...snapshot,
      nodes: {
        ...snapshot.nodes,
        "imported-root": { ...snapshot.nodes["imported-root"], children: ["object-b"] },
        "object-b": { ...snapshot.nodes["object-b"], parentId: "imported-root" }
      },
      rootNodeIds: ["object-a"]
    })],
    ["runtime metadata", (snapshot: SceneSnapshot) => ({
      ...snapshot,
      nodes: {
        ...snapshot.nodes,
        "imported-root": { ...snapshot.nodes["imported-root"], metadata: { runtime: new Object3D() } }
      }
    })]
  ])("rejects invalid imported node graph: %s", (_label, mutate) => {
    const result = validateSceneSnapshot(mutate(createValidImportedSnapshot()));

    expect(result.ok).toBe(false);
  });

  it("rejects duplicate imported material slot keys within one owner", () => {
    const snapshot = createValidImportedSnapshot();
    const slot = {
      slotKey: "glb:object-a/slot:meshes/0/primitives/0:material-0",
      label: "Red",
      source: {
        kind: "material-slot" as const,
        path: "meshes/0/primitives/0"
      }
    };
    const result = validateSceneSnapshot({
      ...snapshot,
      nodes: {
        ...snapshot.nodes,
        "object-a": { ...snapshot.nodes["object-a"], children: ["imported-root", "imported-child"] },
        "imported-root": {
          ...snapshot.nodes["imported-root"],
          materialSlots: [slot]
        },
        "imported-child": {
          ...snapshot.nodes["imported-root"],
          id: "imported-child",
          importKey: "glb:object-a/primitive:meshes/0/primitives/1",
          parentId: "object-a",
          materialSlots: [slot]
        }
      }
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("must be unique within owner object-a");
  });

  it("normalizes missing transform fields to default vectors", () => {
    expect(createTransform({ position: [1, 2, 3] })).toEqual({
      position: [1, 2, 3],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    });
  });
});

function createValidObjectSnapshot(): SceneSnapshot {
  const snapshot = createEmptySnapshot("scene-a");
  return {
    ...snapshot,
    assets: {
      "asset-a": { id: "asset-a", kind: "glb" },
      "asset-b": { id: "asset-b", kind: "glb" }
    },
    nodes: {
      "object-a": {
        id: "object-a",
        kind: "object",
        name: "A",
        objectId: "object-a",
        parentId: null,
        children: [],
        transform: createTransform()
      },
      "object-b": {
        id: "object-b",
        kind: "object",
        name: "B",
        objectId: "object-b",
        parentId: null,
        children: [],
        transform: createTransform()
      }
    },
    rootNodeIds: ["object-a", "object-b"],
    objects: {
      "object-a": {
        id: "object-a",
        name: "A",
        kind: "glb",
        parentId: null,
        children: [],
        asset: { id: "asset-a", kind: "glb" },
        transform: createTransform()
      },
      "object-b": {
        id: "object-b",
        name: "B",
        kind: "glb",
        parentId: null,
        children: [],
        asset: { id: "asset-b", kind: "glb" },
        transform: createTransform()
      }
    },
    rootObjectIds: ["object-a", "object-b"]
  };
}

function createStandardConnection(id: string) {
  return {
    id,
    name: "Plant API",
    baseUrl: "https://api.example.test/v1",
    auth: { kind: "none" as const },
    headers: {},
    timeoutMs: 10_000,
    deviceEndpoints: {
      deviceList: { method: "GET" as const, readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET" as const, readOnly: true, path: "/devices/realtime", parameters: [] }
    }
  };
}

function createValidImportedSnapshot(): SceneSnapshot {
  const snapshot = createValidObjectSnapshot();
  return {
    ...snapshot,
    nodes: {
      ...snapshot.nodes,
      "object-a": {
        ...snapshot.nodes["object-a"],
        children: ["imported-root"]
      },
      "imported-root": {
        id: "imported-root",
        kind: "imported",
        name: "Panel",
        ownerObjectId: "object-a",
        importKey: "glb:object-a/node:nodes/0",
        source: { kind: "node", path: "nodes/0", index: 0 },
        parentId: "object-a",
        children: []
      }
    }
  };
}
