import { createDisplayMessageDescriptor } from "../i18n/display-messages";
import type { JsonValue } from "../snapshot/json";
import {
  formatGlbClipRef,
  getNodeMotionDataBindingRef,
  getNodeMotions,
  hasGlbImportManifestInSnapshot,
  isCameraTransitionMotion,
  isExplodeMotion,
  isFlowDataMappingProperty,
  isGlbClipMotion,
  isNodeMotionCameraViewResolved,
  isNodeMotionClipResolvedInSnapshot,
  isNodeMotionExplodePartResolved,
  isNodeMotionFollowTargetResolved,
  isTargetConstraintMotion,
  resolveNodeMotionDataSourceNodeId,
  resolveNodeMotionFlowTarget,
  resolveNodeMotionPathTarget,
  supportsNodeMotion,
  type NodeMotion
} from "../snapshot/node-motion";
import {
  formatTimelineActionMotionRef,
  getSceneTimelines,
  getTimelineActions,
  resolveTimelineCameraActionView,
  resolveTimelineNodeMotionAction,
  supportsTimelineProperty
} from "../snapshot/timeline";
import type { Problem, ProblemTarget } from "../problems/types";
import type { SceneNode, SceneSnapshot } from "../snapshot/types";
import { isBindableDeviceNode } from "./bindings";
import { hasStandardDeviceEndpoints } from "./device-realtime";
import type { DataCredentialDescriptor } from "./types";

/**
 * Durable references that cannot resolve are configuration damage, not a
 * transient runtime failure. They survive a project round-trip broken, so an
 * importer must report them instead of silently treating the scene as healthy.
 */
const CONFIG_PROBLEM_CODES = {
  "config-connection-missing": {
    title: "Device binding points to a missing data source",
    detail: "The binding on node {nodeId} references connection {connectionId}, which is not part of the saved data configuration.",
    severity: "error"
  },
  "config-connection-endpoints-incomplete": {
    title: "Device binding data source is missing standard device endpoints",
    detail: "The binding on node {nodeId} references connection {connectionId}, which must configure both deviceList and deviceRealtime endpoints.",
    severity: "warning"
  },
  "config-target-not-model": {
    title: "Device binding target is not a model node",
    detail: "The binding targets node {nodeId}, which must be an object or imported model node.",
    severity: "error"
  },
  "config-binding-target-unresolved": {
    title: "Device binding targets an unresolved imported node",
    detail: "The binding on imported node {nodeId} could not be matched after GLB replacement and requires repair.",
    severity: "warning"
  },
  "config-motion-binding-missing": {
    title: "Motion references a missing device binding",
    detail: "Motion on node {nodeId} requires a device binding on node {sourceNodeId}.",
    severity: "error"
  },
  "config-motion-source-unresolved": {
    title: "Motion references an unresolved imported node",
    detail: "Motion on node {nodeId} references unresolved imported node {sourceNodeId}, which requires repair after GLB replacement.",
    severity: "warning"
  },
  "config-motion-path-missing": {
    title: "Motion references a missing path",
    detail: "Path progress mapping on node {nodeId} requires a configured path motion ({pathMotionId}).",
    severity: "error"
  },
  "config-motion-target-missing": {
    title: "Motion references a missing target object",
    detail: "Motion on node {nodeId} references target {targetNodeId}, which is currently unavailable.",
    severity: "error"
  },
  "config-motion-clip-missing": {
    title: "Motion references a missing GLB animation clip",
    detail: "Motion on node {nodeId} references GLB animation clip {clipRef}, which is not available in the current asset.",
    severity: "error"
  },
  "config-motion-part-missing": {
    title: "Explode motion references an unavailable part",
    detail: "Explode motion on node {nodeId} references part {partNodeId}, which is currently unavailable.",
    severity: "error"
  },
  "config-motion-flow-missing": {
    title: "Motion references a missing flow motion",
    detail: "Flow mapping on node {nodeId} requires a configured flow indicator or UV motion ({flowMotionId}).",
    severity: "error"
  },
  "config-motion-camera-missing": {
    title: "Motion references a missing camera view",
    detail: "Camera transition on node {nodeId} references camera view {cameraViewId}, which is not part of the saved camera views.",
    severity: "error"
  },
  "config-timeline-target-missing": {
    title: "Timeline track references a missing target object",
    detail: "Timeline {timelineId} track {trackId} references node {nodeId}, which is currently unavailable.",
    severity: "error"
  },
  "config-timeline-action-missing": {
    title: "Timeline action references a missing motion",
    detail: "Timeline {timelineId} action {actionId} references motion {motionRef} on node {nodeId}, which is currently unavailable.",
    severity: "error"
  },
  "config-timeline-camera-missing": {
    title: "Timeline action references a missing camera view",
    detail: "Timeline {timelineId} action {actionId} references camera view {cameraViewId}, which is not part of the saved camera views.",
    severity: "error"
  }
} as const;

export type DataConfigProblemCode = keyof typeof CONFIG_PROBLEM_CODES;

export const DATA_CONFIG_PROBLEM_CODES: readonly DataConfigProblemCode[] = Object.keys(CONFIG_PROBLEM_CODES) as DataConfigProblemCode[];

export function isDataConfigProblemCode(code: string): code is DataConfigProblemCode {
  return code in CONFIG_PROBLEM_CODES;
}

export type DataRestoreOutcomeKind = "none" | "reconnect" | "config-error";

/**
 * How a restored data configuration stands against the current host. `kind`
 * alone decides the user-facing outcome; `configProblems` is only meaningful
 * for `"config-error"` and `missingCredentialCount` only for `"reconnect"`.
 */
export interface DataRestoreOutcome {
  kind: DataRestoreOutcomeKind;
  /** Durable references that cannot resolve; these are not repairable by reconnect. */
  configProblems: readonly Problem[];
  /** Connections whose credential the host does not currently provide. */
  missingCredentialCount: number;
}

export type NodeMotionDataConfigInspection =
  | {
    status: "ok";
    sourceNodeId: string;
    connectionId: string;
    deviceId: string;
  }
  | {
    status: "binding-missing";
    sourceNodeId: string | null;
  }
  | {
    status: "source-unresolved";
    sourceNodeId: string;
    connectionId: string | null;
    deviceId: string | null;
  }
  | {
    status: "connection-missing";
    sourceNodeId: string;
    connectionId: string;
  }
  | {
    status: "connection-endpoints-incomplete";
    sourceNodeId: string;
    connectionId: string;
  };

export function inspectNodeMotionDataConfig(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources">,
  nodeId: string,
  motion: NodeMotion
): NodeMotionDataConfigInspection | null {
  const ref = getNodeMotionDataBindingRef(motion);
  if (!ref) return null;
  const sourceNodeId = resolveNodeMotionDataSourceNodeId(snapshot, nodeId, ref.sourceNodeId);
  const sourceNode = sourceNodeId ? snapshot.nodes[sourceNodeId] : undefined;
  const binding = sourceNodeId ? snapshot.dataSources.bindings[sourceNodeId] : undefined;
  if (!sourceNodeId || !sourceNode || !isBindableDeviceNode(sourceNode)) {
    return { status: "binding-missing", sourceNodeId };
  }
  if (sourceNode.kind === "imported" && sourceNode.remap?.status === "unresolved" && (binding || ref.sourceNodeId !== undefined)) {
    return {
      status: "source-unresolved",
      sourceNodeId,
      connectionId: binding?.connectionId ?? null,
      deviceId: binding?.deviceId ?? null
    };
  }
  if (!binding) {
    return { status: "binding-missing", sourceNodeId };
  }
  const connection = snapshot.dataSources.connections[binding.connectionId];
  if (!connection) {
    return { status: "connection-missing", sourceNodeId, connectionId: binding.connectionId };
  }
  if (!hasStandardDeviceEndpoints(connection)) {
    return { status: "connection-endpoints-incomplete", sourceNodeId, connectionId: binding.connectionId };
  }
  return {
    status: "ok",
    sourceNodeId,
    connectionId: binding.connectionId,
    deviceId: binding.deviceId
  };
}

/**
 * Derive problems for durable data configuration that cannot resolve on its
 * own. Runtime gaps such as a missing executor, credential, network, or an
 * offline device field are recoverable and deliberately absent here.
 */
export function buildDataConfigProblems(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources"> & Partial<Pick<SceneSnapshot, "objects" | "assets" | "cameras" | "timelines" | "scene">>
): Problem[] {
  const problems: Problem[] = [];

  for (const binding of Object.values(snapshot.dataSources.bindings)) {
    const node = snapshot.nodes[binding.nodeId];
    const target: ProblemTarget = {
      kind: "data-object",
      nodeId: binding.nodeId,
      connectionId: binding.connectionId
    };
    const connection = snapshot.dataSources.connections[binding.connectionId];
    if (!connection) {
      problems.push(createConfigProblem("config-connection-missing", target, {
        nodeId: binding.nodeId,
        connectionId: binding.connectionId
      }));
    } else if (!hasStandardDeviceEndpoints(connection)) {
      problems.push(createConfigProblem("config-connection-endpoints-incomplete", target, {
        nodeId: binding.nodeId,
        connectionId: binding.connectionId
      }));
    }
    if (!isBindableDeviceNode(node)) {
      problems.push(createConfigProblem("config-target-not-model", target, {
        nodeId: binding.nodeId,
        connectionId: binding.connectionId
      }));
    } else if (node.kind === "imported" && node.remap?.status === "unresolved") {
      problems.push(createConfigProblem(
        "config-binding-target-unresolved",
        {
          kind: "imported-target",
          objectId: node.ownerObjectId,
          nodeId: node.id,
          importKey: node.importKey
        },
        {
          nodeId: node.id,
          ownerObjectId: node.ownerObjectId,
          connectionId: binding.connectionId,
          deviceId: binding.deviceId
        },
        `data:config:binding:${node.id}:config-binding-target-unresolved`
      ));
    }
  }

  for (const node of Object.values(snapshot.nodes)) {
    if (!supportsNodeMotion(node)) continue;
    const motions = getNodeMotions(node);
    for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
      const motion = motions[motionIndex]!;
      if (motion.kind === "data-mapping" && motion.property === "path-progress" && !resolveNodeMotionPathTarget(node, motion.pathMotionId)) {
        const target = motionConfigTarget(node);
        problems.push(createConfigProblem(
          "config-motion-path-missing",
          target,
          {
            nodeId: node.id,
            pathMotionId: motion.pathMotionId ?? "default",
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-path-missing`
        ));
      }
      if (
        motion.kind === "data-mapping" &&
        isFlowDataMappingProperty(motion.property) &&
        !resolveNodeMotionFlowTarget(node, motion.flowMotionId, motion.property)
      ) {
        const target = motionConfigTarget(node);
        problems.push(createConfigProblem(
          "config-motion-flow-missing",
          target,
          {
            nodeId: node.id,
            flowMotionId: motion.flowMotionId ?? "default",
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-flow-missing`
        ));
      }
      if (isTargetConstraintMotion(motion) && !isNodeMotionFollowTargetResolved(snapshot, node.id, motion.targetNodeId)) {
        const target = motionConfigTarget(node);
        problems.push(createConfigProblem(
          "config-motion-target-missing",
          target,
          {
            nodeId: node.id,
            targetNodeId: motion.targetNodeId ?? "(none)",
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-target-missing`
        ));
      }
      if (isGlbClipMotion(motion) && hasGlbImportManifestInSnapshot(snapshot, node.id) && !isNodeMotionClipResolvedInSnapshot(snapshot, node.id, motion)) {
        const target = motionConfigTarget(node);
        const assetId = node.kind === "object" ? snapshot.objects?.[node.objectId]?.asset.id : undefined;
        problems.push(createConfigProblem(
          "config-motion-clip-missing",
          target,
          {
            nodeId: node.id,
            clipRef: formatGlbClipRef(motion),
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-clip-missing`,
          assetId
        ));
      }
      if (isExplodeMotion(motion)) {
        const target = motionConfigTarget(node);
        if (motion.parts.length === 0) {
          problems.push(createConfigProblem(
            "config-motion-part-missing",
            target,
            {
              nodeId: node.id,
              partNodeId: "(none)",
              motionIndex
            },
            `data:config:motion:${node.id}:${motionIndex}:config-motion-part-missing:empty`
          ));
        } else {
          for (let partIndex = 0; partIndex < motion.parts.length; partIndex += 1) {
            const part = motion.parts[partIndex]!;
            if (isNodeMotionExplodePartResolved(snapshot, part.nodeId)) continue;
            problems.push(createConfigProblem(
              "config-motion-part-missing",
              target,
              {
                nodeId: node.id,
                partNodeId: part.nodeId,
                partIndex,
                motionIndex
              },
              `data:config:motion:${node.id}:${motionIndex}:config-motion-part-missing:${partIndex}`
            ));
          }
        }
      }
      if (isCameraTransitionMotion(motion) && !isNodeMotionCameraViewResolved(snapshot, motion.cameraViewId)) {
        const target = motionConfigTarget(node);
        problems.push(createConfigProblem(
          "config-motion-camera-missing",
          target,
          {
            nodeId: node.id,
            cameraViewId: motion.cameraViewId ?? "(none)",
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-camera-missing`
        ));
      }
      const inspection = inspectNodeMotionDataConfig(snapshot, node.id, motion);
      if (!inspection) {
        continue;
      }
      if (inspection.status === "binding-missing") {
        const target = motionConfigTarget(node);
        problems.push(createConfigProblem(
          "config-motion-binding-missing",
          target,
          {
            nodeId: node.id,
            sourceNodeId: inspection.sourceNodeId ?? node.id,
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-binding-missing`
        ));
      } else if (inspection.status === "source-unresolved") {
        const target = motionConfigTarget(node);
        problems.push(createConfigProblem(
          "config-motion-source-unresolved",
          target,
          {
            nodeId: node.id,
            sourceNodeId: inspection.sourceNodeId,
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-source-unresolved`
        ));
      }
    }
  }

  for (const timeline of getSceneTimelines(snapshot)) {
    for (const track of timeline.tracks) {
      const targetNode = snapshot.nodes[track.nodeId];
      if (supportsTimelineProperty(targetNode, track.property)) continue;
      const target: ProblemTarget = targetNode
        ? motionConfigTarget(targetNode)
        : { kind: "scene", sceneId: snapshot.scene?.id ?? timeline.id };
      problems.push(createConfigProblem(
        "config-timeline-target-missing",
        target,
        {
          timelineId: timeline.id,
          trackId: track.id,
          nodeId: track.nodeId,
          property: track.property
        },
        `data:config:timeline:${timeline.id}:${track.id}:config-timeline-target-missing`
      ));
    }
    for (const action of getTimelineActions(timeline)) {
      if (action.kind === "camera-transition") {
        if (resolveTimelineCameraActionView(snapshot, action)) continue;
        problems.push(createConfigProblem(
          "config-timeline-camera-missing",
          { kind: "scene", sceneId: snapshot.scene?.id ?? timeline.id },
          {
            timelineId: timeline.id,
            actionId: action.id,
            cameraViewId: action.cameraViewId
          },
          `data:config:timeline:${timeline.id}:action:${action.id}:config-timeline-camera-missing`
        ));
        continue;
      }
      if (resolveTimelineNodeMotionAction(snapshot, action)) continue;
      const targetNode = snapshot.nodes[action.nodeId];
      const target: ProblemTarget = targetNode
        ? motionConfigTarget(targetNode)
        : { kind: "scene", sceneId: snapshot.scene?.id ?? timeline.id };
      problems.push(createConfigProblem(
        "config-timeline-action-missing",
        target,
        {
          timelineId: timeline.id,
          actionId: action.id,
          nodeId: action.nodeId,
          motionRef: formatTimelineActionMotionRef(action)
        },
        `data:config:timeline:${timeline.id}:action:${action.id}:config-timeline-action-missing`
      ));
    }
  }

  return problems.sort((left, right) => left.id.localeCompare(right.id));
}

function motionConfigTarget(node: SceneNode): ProblemTarget {
  if (node.kind === "imported") {
    return {
      kind: "imported-target",
      objectId: node.ownerObjectId,
      nodeId: node.id,
      importKey: node.importKey
    };
  }
  if (node.kind === "object") {
    return { kind: "object", objectId: node.objectId };
  }
  return { kind: "scene", sceneId: node.id };
}

/**
 * Decide how a restored configuration stands against the current host. A
 * configuration error is damage the user must edit; a missing credential is
 * only a reconnect that keeps the configuration editable.
 */
export function classifyDataConfigProblems(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources"> & Partial<Pick<SceneSnapshot, "objects" | "assets" | "cameras" | "timelines" | "scene">>,
  credentials: readonly DataCredentialDescriptor[]
): DataRestoreOutcome {
  const configProblems = buildDataConfigProblems(snapshot);
  const available = new Set(credentials.filter((credential) => credential.available).map((credential) => credential.ref));
  const missingCredentialCount = Object.values(snapshot.dataSources.connections)
    .filter((connection) => connection.auth.kind !== "none" && !available.has(connection.auth.credentialRef))
    .length;

  return {
    kind: configProblems.length > 0
      ? "config-error"
      : missingCredentialCount > 0 ? "reconnect" : "none",
    configProblems,
    missingCredentialCount
  };
}

function createConfigProblem(
  code: DataConfigProblemCode,
  target: ProblemTarget,
  values: Record<string, JsonValue>,
  explicitId?: string,
  assetId?: string
): Problem {
  const definition = CONFIG_PROBLEM_CODES[code];
  const message = formatDetail(definition.detail, values);
  const objectId = target.kind === "data-object"
    ? target.nodeId
    : target.kind === "object" || target.kind === "imported-target"
      ? target.objectId
      : undefined;
  return Object.freeze({
    id: explicitId ?? configProblemId(target, code),
    severity: definition.severity,
    code,
    source: "data" as const,
    target,
    message,
    objectId,
    ...(assetId ? { assetId } : {}),
    recoverability: "user-action" as const,
    display: Object.freeze({
      title: definition.title,
      titleDescriptor: createDisplayMessageDescriptor({
        namespace: "problem",
        path: "dataConfigProblem.title",
        field: "title",
        fallback: definition.title,
        values
      }),
      detail: message,
      detailDescriptor: createDisplayMessageDescriptor({
        namespace: "problem",
        path: `dataConfigProblem.${camelCode(code)}`,
        field: "detail",
        fallback: message,
        values
      })
    }),
    metadata: Object.freeze({ dataKind: "config", status: code, ...values })
  });
}

function configProblemId(target: ProblemTarget, code: DataConfigProblemCode): string {
  if (target.kind === "data-object") {
    return `data:config:object:${target.nodeId}:${code}`;
  }
  return `data:config:scene:${code}`;
}

function formatDetail(template: string, values: Record<string, JsonValue>): string {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match
  );
}

function camelCode(code: string): string {
  return code
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((segment, index) => index === 0
      ? segment.charAt(0).toLowerCase() + segment.slice(1)
      : segment.charAt(0).toUpperCase() + segment.slice(1))
    .join("");
}

export function collectNodeMotionDataConnectionIds(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources">,
  nodeId?: string
): string[] {
  const connectionIds = new Set<string>();
  const addForSourceNode = (sourceNodeId: string | null) => {
    if (!sourceNodeId) return;
    const sourceNode = snapshot.nodes[sourceNodeId];
    if (!isBindableDeviceNode(sourceNode)) return;
    if (sourceNode.kind === "imported" && sourceNode.remap?.status === "unresolved") return;
    const binding = snapshot.dataSources.bindings[sourceNodeId];
    if (!binding) return;
    const connection = snapshot.dataSources.connections[binding.connectionId];
    if (!connection?.deviceEndpoints?.deviceRealtime) return;
    connectionIds.add(binding.connectionId);
  };

  if (nodeId !== undefined) {
    const node = snapshot.nodes[nodeId];
    addForSourceNode(resolveNodeMotionDataSourceNodeId(snapshot, nodeId));
    if (supportsNodeMotion(node)) {
      for (const motion of getNodeMotions(node)) {
        const ref = getNodeMotionDataBindingRef(motion);
        if (!ref) continue;
        addForSourceNode(resolveNodeMotionDataSourceNodeId(snapshot, nodeId, ref.sourceNodeId));
      }
    }
    return [...connectionIds].sort((left, right) => left.localeCompare(right));
  }

  for (const node of Object.values(snapshot.nodes)) {
    if (!supportsNodeMotion(node)) continue;
    for (const motion of getNodeMotions(node)) {
      const ref = getNodeMotionDataBindingRef(motion);
      if (!ref) continue;
      addForSourceNode(resolveNodeMotionDataSourceNodeId(snapshot, node.id, ref.sourceNodeId));
    }
  }
  return [...connectionIds].sort((left, right) => left.localeCompare(right));
}
