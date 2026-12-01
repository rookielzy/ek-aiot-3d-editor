import { describe, expect, it } from "vitest";
import { createEditor } from "../editor/create-editor";
import { attachGlbImportManifestMetadata, createGlbImportManifest } from "../assets/import-pipeline";
import { createEmptySnapshot } from "../snapshot/defaults";
import type { SceneSnapshot } from "../snapshot/types";
import type { DataCredentialDescriptor } from "./types";
import { buildDataConfigProblems, classifyDataConfigProblems } from "./config-problems";
import { buildWorkbenchModel } from "../workbench/workbench-model";

describe("data config problems", () => {
  it("reports a binding to an unknown query as a config error", () => {
    const snapshot = withBindings(withObject(createEmptySnapshot("scene-a")), {
      "object-a": binding("object-a", "query-missing")
    });

    const problems = buildDataConfigProblems(snapshot);

    expect(problems).toMatchObject([{
      severity: "error",
      code: "config-query-missing",
      source: "data",
      target: { kind: "data-object", nodeId: "object-a", queryId: "query-missing" },
      metadata: expect.objectContaining({ dataKind: "config", status: "config-query-missing" })
    }]);
    expect(problems[0]!.display?.titleDescriptor?.key).toBe("problem.dataConfigProblem.title.title");
    expect(problems[0]!.display?.detailDescriptor?.key).toBe("problem.dataConfigProblem.configQueryMissing.detail");
  });

  it("reports a binding whose target node is not an object as a config error", () => {
    const editor = createEditor();
    editor.dispatch({ type: "create-group", nodeId: "group-a" });
    const snapshot = withBindings(editor.getSnapshot(), {
      "group-a": binding("group-a", "query-missing")
    });

    expect(buildDataConfigProblems(snapshot).map((problem) => problem.code)).toEqual([
      "config-query-missing",
      "config-target-not-object"
    ]);
    editor.dispose();
  });

  it("reports a query that points at a missing connection as a config error", () => {
    const snapshot = withQueries(createEmptySnapshot("scene-a"), {
      "query-a": query({ connectionId: "connection-missing" })
    });

    expect(buildDataConfigProblems(snapshot)).toMatchObject([{
      code: "config-connection-missing",
      target: { kind: "data-query", connectionId: "connection-missing", queryId: "query-a" }
    }]);
  });

  it("accepts a stored configuration without config problems", () => {
    const snapshot = withBindings(
      withQueries(withConnections(withObject(createEmptySnapshot("scene-a")), { "connection-a": connection() }), {
        "query-a": query()
      }),
      { "object-a": binding("object-a", "query-a") }
    );

    expect(buildDataConfigProblems(snapshot)).toEqual([]);
  });

  it("reports missing bindings, missing fields, and incompatible field types for data-linked node motions", () => {
    const base = withBindings(
      withQueries(withConnections(withObject(createEmptySnapshot("scene-a")), { "connection-a": connection() }), {
        "query-a": {
          ...query(),
          mapping: {
            ...query().mapping,
            properties: [
              {
                key: "temperature",
                label: "Temperature",
                type: "number",
                nullable: false,
                unit: "°C",
                source: [{ kind: "key", key: "temp" }],
                transform: { kind: "raw" },
                range: null,
                allowed: null
              },
              {
                key: "statusText",
                label: "Status",
                type: "string",
                nullable: false,
                unit: null,
                source: [{ kind: "key", key: "status" }],
                transform: { kind: "raw" },
                range: null,
                allowed: null
              }
            ]
          }
        }
      }),
      { "object-a": binding("object-a", "query-a") }
    );

    const withValidMotion: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              kind: "data-mapping",
              propertyKey: "temperature",
              property: "rotation",
              axis: "y",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 90
            },
            {
              kind: "material-transition",
              property: "highlight",
              color: "#ef4444",
              emissiveIntensity: 1,
              durationSeconds: 0.5,
              easing: "ease-in-out",
              trigger: { kind: "data-condition", propertyKey: "temperature", operator: "gt", value: 80 }
            }
          ]
        }
      }
    };
    expect(buildDataConfigProblems(withValidMotion)).toEqual([]);
    expect(classifyDataConfigProblems(withValidMotion, [credential(false)])).toMatchObject({
      kind: "reconnect",
      missingCredentialCount: 1
    });

    const withMissingField: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              kind: "data-mapping",
              propertyKey: "valveOpening",
              property: "rotation",
              axis: "y",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 90
            },
            {
              kind: "data-mapping",
              propertyKey: "statusText",
              property: "position",
              axis: "x",
              inputMin: 0,
              inputMax: 10,
              outputMin: 0,
              outputMax: 2
            }
          ]
        }
      }
    };
    const fieldProblems = buildDataConfigProblems(withMissingField);
    expect(fieldProblems.map((problem) => problem.code)).toEqual([
      "config-motion-field-missing",
      "config-motion-field-type-mismatch"
    ]);
    expect(fieldProblems[0]).toMatchObject({
      code: "config-motion-field-missing",
      target: { kind: "data-field", nodeId: "object-a", queryId: "query-a", propertyKey: "valveOpening" }
    });
    const workbenchModel = buildWorkbenchModel(withMissingField);
    expect(workbenchModel.hierarchy.rows.find((row) => row.id === "object-a")?.problemCount).toBe(2);

    const withoutBinding = withBindings(withMissingField, {});
    expect(buildDataConfigProblems(withoutBinding).map((problem) => problem.code)).toEqual([
      "config-motion-binding-missing",
      "config-motion-binding-missing"
    ]);

    // Cross-object missing field targets the motion owner object instead of pairing a foreign queryId
    const crossObject: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-b": {
          id: "object-b",
          kind: "object",
          name: "Beacon",
          objectId: "object-b",
          parentId: null,
          children: [],
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          motion: {
            kind: "material-transition",
            property: "highlight",
            color: "#ef4444",
            emissiveIntensity: 1,
            durationSeconds: 0.5,
            easing: "ease-in-out",
            trigger: { kind: "data-condition", sourceNodeId: "object-a", propertyKey: "missingField", operator: "gt", value: 80 }
          }
        }
      },
      rootNodeIds: ["object-a", "object-b"]
    };
    expect(buildDataConfigProblems(crossObject)).toMatchObject([{
      code: "config-motion-field-missing",
      target: { kind: "object", objectId: "object-b" }
    }]);
  });

  it("reports config-motion-path-missing when a path-progress data mapping has no resolvable path motion", () => {
    const base = withBindings(
      withQueries(withConnections(withObject(createEmptySnapshot("scene-a")), { "connection-a": connection() }), {
        "query-a": {
          ...query(),
          mapping: {
            ...query().mapping,
            properties: [
              {
                key: "progress",
                label: "Progress",
                type: "number",
                nullable: false,
                unit: "%",
                source: [{ kind: "key", key: "progress" }],
                transform: { kind: "raw" },
                range: null,
                allowed: null
              }
            ]
          }
        }
      }),
      { "object-a": binding("object-a", "query-a") }
    );

    const missingPath: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              kind: "data-mapping",
              propertyKey: "progress",
              property: "path-progress",
              pathMotionId: "route-1",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 100
            }
          ]
        }
      }
    };
    expect(buildDataConfigProblems(missingPath)).toMatchObject([{
      code: "config-motion-path-missing",
      target: { kind: "object", objectId: "object-a" }
    }]);

    const resolvedPath: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              id: "route-1",
              kind: "path",
              waypoints: [[0, 0, 0], [4, 0, 0], [4, 0, 4]],
              startProgress: 0,
              endProgress: 1,
              timingMode: "duration",
              durationSeconds: 4,
              speed: 2,
              orientToPath: true,
              easing: "linear"
            },
            {
              kind: "data-mapping",
              propertyKey: "progress",
              property: "path-progress",
              pathMotionId: "route-1",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 100
            }
          ]
        }
      }
    };
    expect(buildDataConfigProblems(resolvedPath)).toEqual([]);
  });

  it("reports config-motion-target-missing when a follow or look-at motion references an unavailable target and clears on restore", () => {
    const base = withObject(createEmptySnapshot("scene-a"));
    const withTwoObjects: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "marker-a": {
          id: "marker-a",
          kind: "object",
          name: "Marker",
          objectId: "marker-a",
          parentId: null,
          children: [],
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          motions: [
            {
              kind: "follow",
              targetNodeId: "missing-target",
              axes: "xyz",
              offset: [0, 2, 0],
              damping: 0.2
            },
            {
              kind: "look-at",
              targetNodeId: "marker-a",
              axis: "y",
              forwardAxis: "+z",
              damping: 0.2
            }
          ]
        }
      },
      rootNodeIds: ["object-a", "marker-a"]
    };

    expect(buildDataConfigProblems(withTwoObjects)).toMatchObject([
      {
        code: "config-motion-target-missing",
        target: { kind: "object", objectId: "marker-a" },
        metadata: { nodeId: "marker-a", targetNodeId: "missing-target", motionIndex: 0 }
      },
      {
        code: "config-motion-target-missing",
        target: { kind: "object", objectId: "marker-a" },
        metadata: { nodeId: "marker-a", targetNodeId: "marker-a", motionIndex: 1 }
      }
    ]);

    const resolved: SceneSnapshot = {
      ...withTwoObjects,
      nodes: {
        ...withTwoObjects.nodes,
        "marker-a": {
          ...withTwoObjects.nodes["marker-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              kind: "follow",
              targetNodeId: "object-a",
              axes: "xyz",
              offset: [0, 2, 0],
              damping: 0.2
            },
            {
              kind: "look-at",
              targetNodeId: "object-a",
              axis: "y",
              forwardAxis: "+z",
              damping: 0.2
            }
          ]
        }
      }
    };
    expect(buildDataConfigProblems(resolved)).toEqual([]);
  });

  it("reports config-motion-clip-missing when a glb-clip motion references an unavailable clip and clears on restore", () => {
    const base = withObject(createEmptySnapshot("scene-a"));
    const manifestWithLift = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            asset: { version: "2.0" },
            nodes: [{ name: "Fork" }],
            animations: [
              { name: "LiftForks", channels: [{}], samplers: [{}] },
              { name: "TiltMast", channels: [{}], samplers: [{}] }
            ]
          }
        }
      }
    });
    const manifestWithoutLift = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            asset: { version: "2.0" },
            nodes: [{ name: "Fork" }],
            animations: [
              { name: "Drive", channels: [{}], samplers: [{}] }
            ]
          }
        }
      }
    });

    const withMissingClip: SceneSnapshot = {
      ...base,
      assets: {
        "asset-a": {
          id: "asset-a",
          kind: "glb",
          metadata: attachGlbImportManifestMetadata(undefined, manifestWithoutLift)
        }
      },
      objects: {
        "object-a": {
          id: "object-a",
          name: "Forklift",
          kind: "glb",
          parentId: null,
          children: [],
          asset: {
            id: "asset-a",
            kind: "glb",
            metadata: attachGlbImportManifestMetadata(undefined, manifestWithoutLift)
          },
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
        }
      },
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motion: {
            kind: "glb-clip",
            clipName: "LiftForks",
            clipIndex: 0,
            speed: 1
          }
        }
      }
    };

    expect(buildDataConfigProblems(withMissingClip)).toMatchObject([
      {
        code: "config-motion-clip-missing",
        assetId: "asset-a",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", clipRef: "LiftForks", motionIndex: 0 }
      }
    ]);

    const restored: SceneSnapshot = {
      ...withMissingClip,
      assets: {
        "asset-a": {
          id: "asset-a",
          kind: "glb",
          metadata: attachGlbImportManifestMetadata(undefined, manifestWithLift)
        }
      },
      objects: {
        "object-a": {
          ...withMissingClip.objects["object-a"]!,
          asset: {
            id: "asset-a",
            kind: "glb",
            metadata: attachGlbImportManifestMetadata(undefined, manifestWithLift)
          }
        }
      }
    };
    expect(buildDataConfigProblems(restored)).toEqual([]);
  });

  it("reports config-motion-part-missing when an explode motion references missing or unresolved parts and clears on restore", () => {
    const base = withObject(createEmptySnapshot("scene-a"));
    const withUnresolvedPart: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          children: ["part-cover", "part-rotor"],
          motion: {
            kind: "explode",
            parts: [
              { nodeId: "part-cover", direction: [0, 1, 0], distance: 1.5 },
              { nodeId: "part-missing", direction: [1, 0, 0], distance: 1 }
            ],
            durationSeconds: 1,
            staggerSeconds: 0.2,
            easing: "ease-in-out"
          }
        },
        "part-cover": {
          id: "part-cover",
          kind: "imported",
          name: "TopCover",
          ownerObjectId: "object-a",
          importKey: "nodes/0",
          source: { kind: "node", path: "nodes/0", index: 0, name: "TopCover" },
          parentId: "object-a",
          children: [],
          remap: {
            status: "unresolved",
            previousImportKey: "nodes/0",
            candidateImportKeys: []
          }
        },
        "part-rotor": {
          id: "part-rotor",
          kind: "imported",
          name: "Rotor",
          ownerObjectId: "object-a",
          importKey: "nodes/1",
          source: { kind: "node", path: "nodes/1", index: 1, name: "Rotor" },
          parentId: "object-a",
          children: []
        }
      }
    };

    expect(buildDataConfigProblems(withUnresolvedPart)).toMatchObject([
      {
        code: "config-motion-part-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", partNodeId: "part-cover", partIndex: 0, motionIndex: 0 }
      },
      {
        code: "config-motion-part-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", partNodeId: "part-missing", partIndex: 1, motionIndex: 0 }
      }
    ]);

    // Empty parts list is also reported so the user can locate unconfigured explode motions.
    const withEmptyParts: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motion: {
            kind: "explode",
            parts: [],
            durationSeconds: 1,
            staggerSeconds: 0,
            easing: "ease-in-out"
          }
        }
      }
    };
    expect(buildDataConfigProblems(withEmptyParts)).toMatchObject([
      {
        code: "config-motion-part-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", partNodeId: "(none)", motionIndex: 0 }
      }
    ]);

    // Once all referenced parts exist and are resolved, config problems clear.
    const restored: SceneSnapshot = {
      ...withUnresolvedPart,
      nodes: {
        ...withUnresolvedPart.nodes,
        "object-a": {
          ...withUnresolvedPart.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motion: {
            kind: "explode",
            parts: [
              { nodeId: "part-cover", direction: [0, 1, 0], distance: 1.5 },
              { nodeId: "part-rotor", direction: [1, 0, 0], distance: 1 }
            ],
            durationSeconds: 1,
            staggerSeconds: 0.2,
            easing: "ease-in-out"
          }
        },
        "part-cover": {
          id: "part-cover",
          kind: "imported",
          name: "TopCover",
          ownerObjectId: "object-a",
          importKey: "nodes/0",
          source: { kind: "node", path: "nodes/0", index: 0, name: "TopCover" },
          parentId: "object-a",
          children: []
        }
      }
    };
    expect(buildDataConfigProblems(restored)).toEqual([]);
  });

  it("reports config-motion-flow-missing and field type mismatches for flow-speed and flow-color mappings", () => {
    const base = withBindings(withQueries(withConnections(withObject(createEmptySnapshot("scene-a")), {
      "connection-a": connection()
    }), {
      "query-a": {
        ...query("query-a", "connection-a"),
        mapping: {
          ...query("query-a", "connection-a").mapping,
          properties: [
            { key: "flowRate", label: "Flow rate", type: "number", nullable: false, unit: "L/min", source: [{ kind: "key", key: "flowRate" }], transform: { kind: "number" }, range: null, allowed: null },
            { key: "status", label: "Status", type: "string", nullable: false, unit: null, source: [{ kind: "key", key: "status" }], transform: { kind: "raw" }, range: null, allowed: null }
          ]
        }
      }
    }), {
      "object-a": binding("object-a", "query-a")
    });

    const missingFlow: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-speed",
              flowMotionId: "flow-1",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 4
            },
            {
              kind: "data-mapping",
              propertyKey: "status",
              property: "flow-color",
              flowMotionId: "flow-1",
              colorRules: [{ operator: "eq", value: "alarm", color: "#ef4444" }]
            }
          ]
        }
      }
    };

    expect(buildDataConfigProblems(missingFlow)).toMatchObject([
      {
        code: "config-motion-flow-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", flowMotionId: "flow-1", motionIndex: 0 }
      },
      {
        code: "config-motion-flow-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", flowMotionId: "flow-1", motionIndex: 1 }
      }
    ]);

    // Type mismatch: flow-speed on string field, flow-color numeric rule on string field, flow-color direct (no rules) on number field
    const mismatched: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              id: "flow-1",
              kind: "flow-indicator",
              shape: "linear-cylinder",
              axis: "x",
              direction: "forward",
              color: "#22c55e",
              speed: 1
            },
            {
              kind: "data-mapping",
              propertyKey: "status",
              property: "flow-speed",
              flowMotionId: "flow-1",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 4
            },
            {
              kind: "data-mapping",
              propertyKey: "status",
              property: "flow-color",
              flowMotionId: "flow-1",
              colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
            },
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-color",
              flowMotionId: "flow-1"
            }
          ]
        }
      }
    };

    expect(buildDataConfigProblems(mismatched).map((p) => p.code)).toEqual([
      "config-motion-field-type-mismatch",
      "config-motion-field-type-mismatch",
      "config-motion-field-type-mismatch"
    ]);

    // Valid flow indicator + speed mapping + rule-based color mapping + direct string color mapping produces zero problems
    const valid: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              id: "flow-1",
              kind: "flow-indicator",
              shape: "linear-cylinder",
              axis: "x",
              direction: "forward",
              color: "#22c55e",
              speed: 1
            },
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-speed",
              flowMotionId: "flow-1",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 4
            },
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-color",
              flowMotionId: "flow-1",
              colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
            },
            {
              kind: "data-mapping",
              propertyKey: "status",
              property: "flow-color",
              flowMotionId: "flow-1"
            }
          ]
        }
      }
    };
    expect(buildDataConfigProblems(valid)).toEqual([]);

    // Valid UV motion targets (preset & texture) resolve cleanly by explicit ID and auto-target,
    // while removing a referenced UV motion reports config-motion-flow-missing.
    const uvLinked: SceneSnapshot = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: [
            {
              id: "uv-preset",
              kind: "uv-motion",
              source: "preset",
              preset: "arrows",
              axis: "u",
              direction: "forward",
              speed: 1,
              repeatAlong: 4,
              repeatAcross: 1,
              color: "#38bdf8",
              opacity: 0.85
            },
            {
              id: "uv-tex",
              kind: "uv-motion",
              source: "texture",
              preset: "water",
              textureSlot: "map",
              axis: "u",
              direction: "forward",
              speed: 1,
              repeatAlong: 1,
              repeatAcross: 1,
              color: "#38bdf8",
              opacity: 0.85
            },
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-speed",
              flowMotionId: "uv-preset",
              inputMin: -100,
              inputMax: 100,
              outputMin: -3,
              outputMax: 3
            },
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-speed",
              flowMotionId: "uv-tex",
              inputMin: 0,
              inputMax: 100,
              outputMin: 0,
              outputMax: 4
            },
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-color",
              flowMotionId: "uv-preset",
              colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
            },
            {
              kind: "data-mapping",
              propertyKey: "flowRate",
              property: "flow-color",
              flowMotionId: "uv-tex",
              colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
            }
          ]
        }
      }
    };
    expect(buildDataConfigProblems(uvLinked)).toEqual([]);

    const removedUvTarget: SceneSnapshot = {
      ...uvLinked,
      nodes: {
        ...uvLinked.nodes,
        "object-a": {
          ...uvLinked.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>,
          motions: (uvLinked.nodes["object-a"] as Extract<SceneSnapshot["nodes"][string], { kind: "object" }>).motions!.filter(
            (entry) => entry.id !== "uv-preset"
          )
        }
      }
    };
    expect(buildDataConfigProblems(removedUvTarget)).toMatchObject([
      {
        code: "config-motion-flow-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", flowMotionId: "uv-preset", motionIndex: 1 }
      },
      {
        code: "config-motion-flow-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", flowMotionId: "uv-preset", motionIndex: 3 }
      }
    ]);
  });

  it("reports config-motion-camera-missing when a camera transition references a missing or unset camera view and clears on restore", () => {
    const base = withObject(createEmptySnapshot("scene-a"));
    const withView = {
      ...base,
      cameras: {
        "view-pump": {
          id: "view-pump",
          name: "Pump close-up",
          projection: { kind: "perspective" as const, fov: 45 },
          position: [4, 2, 6] as [number, number, number],
          target: [0, 1, 0] as [number, number, number],
          near: 0.1,
          far: 200
        }
      }
    };
    const withMissingView = {
      ...base,
      nodes: {
        ...base.nodes,
        "object-a": {
          ...base.nodes["object-a"]!,
          motions: [
            {
              kind: "camera-transition" as const,
              cameraViewId: "view-pump",
              durationSeconds: 1.5,
              easing: "ease-in-out" as const
            },
            {
              kind: "camera-transition" as const,
              durationSeconds: 1,
              easing: "linear" as const
            }
          ]
        }
      }
    };

    expect(buildDataConfigProblems(withMissingView)).toMatchObject([
      {
        code: "config-motion-camera-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", cameraViewId: "view-pump", motionIndex: 0 }
      },
      {
        code: "config-motion-camera-missing",
        target: { kind: "object", objectId: "object-a" },
        metadata: { nodeId: "object-a", cameraViewId: "(none)", motionIndex: 1 }
      }
    ]);

    const resolved = {
      ...withView,
      nodes: {
        ...withView.nodes,
        "object-a": {
          ...withView.nodes["object-a"]!,
          motion: {
            kind: "camera-transition" as const,
            cameraViewId: "view-pump",
            durationSeconds: 1.5,
            easing: "ease-in-out" as const
          }
        }
      }
    };
    expect(buildDataConfigProblems(resolved)).toEqual([]);
  });
});

describe("data restore outcome classification", () => {
  it("treats a configuration error as damaged configuration", () => {
    const snapshot = withBindings(withConnections(withObject(createEmptySnapshot("scene-a")), {
      "connection-a": connection()
    }), {
      "object-a": binding("object-a", "query-missing")
    });

    expect(classifyDataConfigProblems(snapshot, [credential(true)])).toEqual({
      kind: "config-error",
      configProblems: [expect.objectContaining({ code: "config-query-missing" })],
      missingCredentialCount: 0
    });
  });

  it("treats a valid configuration with an unavailable credential as reconnection", () => {
    const snapshot = restorableSnapshot();

    expect(classifyDataConfigProblems(snapshot, [credential(false)])).toEqual({
      kind: "reconnect",
      configProblems: [],
      missingCredentialCount: 1
    });
  });

  it("treats a valid configuration without credential descriptors as reconnection", () => {
    expect(classifyDataConfigProblems(restorableSnapshot(), [])).toMatchObject({
      kind: "reconnect",
      missingCredentialCount: 1
    });
  });

  it("treats a valid configuration with an available credential as clean", () => {
    expect(classifyDataConfigProblems(restorableSnapshot(), [credential(true)])).toEqual({
      kind: "none",
      configProblems: [],
      missingCredentialCount: 0
    });
  });

  it("treats an empty configuration as clean", () => {
    expect(classifyDataConfigProblems(createEmptySnapshot("scene-a"), [])).toEqual({
      kind: "none",
      configProblems: [],
      missingCredentialCount: 0
    });
  });
});

function restorableSnapshot(): SceneSnapshot {
  return withBindings(
    withQueries(withConnections(withObject(createEmptySnapshot("scene-a")), { "connection-a": connection() }), {
      "query-a": query()
    }),
    { "object-a": binding("object-a", "query-a") }
  );
}

function withObject(snapshot: SceneSnapshot): SceneSnapshot {
  return {
    ...snapshot,
    nodes: {
      "object-a": {
        id: "object-a",
        kind: "object",
        name: "Pump",
        objectId: "object-a",
        parentId: null,
        children: [],
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
      }
    },
    rootNodeIds: ["object-a"]
  };
}

function connection(): SceneSnapshot["dataSources"]["connections"][string] {
  return {
    id: "connection-a",
    name: "Plant API",
    baseUrl: "https://api.example.test/v1",
    auth: { kind: "bearer", credentialRef: "plant-token" },
    headers: {},
    timeoutMs: 10_000
  };
}

function credential(available: boolean): DataCredentialDescriptor {
  return { ref: "plant-token", label: "Plant token", available };
}

function query(options: { connectionId?: string } = {}): SceneSnapshot["dataSources"]["queries"][string] {
  return {
    id: "query-a",
    connectionId: options.connectionId ?? "connection-a",
    name: "Pump status",
    method: "GET",
    readOnly: true,
    path: "/pumps",
    headers: {},
    parameters: [],
    successCondition: null,
    mapping: {
      mode: "array",
      root: [],
      identity: { kind: "path", path: [{ kind: "key", key: "deviceCode" }], valueType: "string" },
      displayName: null,
      properties: [],
      observedAt: null,
      sourceQuality: null
    },
    updatePolicy: { refreshIntervalMs: 5_000, maxAgeMs: 15_000 }
  };
}

function binding(objectNodeId: string, queryId: string): SceneSnapshot["dataSources"]["bindings"][string] {
  return {
    objectNodeId,
    queryId,
    parameterOverrides: {},
    deviceId: "pump-01",
    enabled: true,
    details: [],
    color: null
  };
}

function withBindings(
  snapshot: SceneSnapshot,
  bindings: SceneSnapshot["dataSources"]["bindings"]
): SceneSnapshot {
  return { ...snapshot, dataSources: { ...snapshot.dataSources, bindings } };
}

function withQueries(
  snapshot: SceneSnapshot,
  queries: SceneSnapshot["dataSources"]["queries"]
): SceneSnapshot {
  return { ...snapshot, dataSources: { ...snapshot.dataSources, queries } };
}

function withConnections(
  snapshot: SceneSnapshot,
  connections: SceneSnapshot["dataSources"]["connections"]
): SceneSnapshot {
  return { ...snapshot, dataSources: { ...snapshot.dataSources, connections } };
}
