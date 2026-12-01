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
  isNumericOnlyDataOperator,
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
import type { DataCredentialDescriptor, DataPropertyMapping } from "./types";

/**
 * Durable references that cannot resolve are configuration damage, not a
 * transient runtime failure. They survive a project round-trip broken, so an
 * importer must report them instead of silently treating the scene as healthy.
 *
 * Codes are prefixed `config-` so they never collide with the runtime problem
 * codes that reuse similar wording (for example the runtime `query-missing`
 * reported when preview cannot resolve a binding).
 */
const CONFIG_PROBLEM_CODES = {
  "config-query-missing": {
    title: "Data binding points to a missing query",
    detail: "The binding references query {queryId}, which is not part of the saved data configuration.",
    severity: "error"
  },
  "config-target-not-object": {
    title: "Data binding target is not an object",
    detail: "The binding targets node {nodeId}, which must be an object node.",
    severity: "error"
  },
  "config-connection-missing": {
    title: "Data query points to a missing connection",
    detail: "Query {queryId} references connection {connectionId}, which is not part of the saved data configuration.",
    severity: "error"
  },
  "config-motion-binding-missing": {
    title: "Motion references a missing device data binding",
    detail: "Motion on node {nodeId} requires a device data binding on object {sourceNodeId}.",
    severity: "error"
  },
  "config-motion-field-missing": {
    title: "Motion references a missing device field",
    detail: "Motion on node {nodeId} references field {propertyKey}, which is not mapped by query {queryId}.",
    severity: "error"
  },
  "config-motion-field-type-mismatch": {
    title: "Motion references an incompatible device field",
    detail: "Motion on node {nodeId} cannot use field {propertyKey} ({actualType}) as {expectedType}.",
    severity: "error"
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
    sourceObjectNodeId: string;
    queryId: string;
    property: DataPropertyMapping;
  }
  | {
    status: "binding-missing";
    sourceObjectNodeId: string | null;
  }
  | {
    status: "query-missing";
    sourceObjectNodeId: string;
    queryId: string;
  }
  | {
    status: "field-missing";
    sourceObjectNodeId: string;
    queryId: string;
    propertyKey: string;
  }
  | {
    status: "field-type-mismatch";
    sourceObjectNodeId: string;
    queryId: string;
    propertyKey: string;
    expectedType: string;
    actualType: string;
  };

function inspectComparisonRuleCompatibility(
  operator: Parameters<typeof isNumericOnlyDataOperator>[0],
  value: unknown,
  property: DataPropertyMapping
): { expectedType: string; actualType: string } | null {
  if (isNumericOnlyDataOperator(operator) && property.type !== "number") {
    return { expectedType: "number", actualType: property.type };
  }
  if (typeof value !== property.type) {
    return { expectedType: property.type, actualType: typeof value };
  }
  return null;
}

export function inspectNodeMotionDataConfig(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources">,
  nodeId: string,
  motion: NodeMotion
): NodeMotionDataConfigInspection | null {
  const ref = getNodeMotionDataBindingRef(motion);
  if (!ref) return null;
  const sourceObjectNodeId = resolveNodeMotionDataSourceNodeId(snapshot, nodeId, ref.sourceNodeId);
  const binding = sourceObjectNodeId ? snapshot.dataSources.bindings[sourceObjectNodeId] : undefined;
  if (!sourceObjectNodeId || !binding) {
    return { status: "binding-missing", sourceObjectNodeId };
  }
  const query = snapshot.dataSources.queries[binding.queryId];
  if (!query) {
    return { status: "query-missing", sourceObjectNodeId, queryId: binding.queryId };
  }
  const propertyKey = ref.propertyKey.trim();
  const property = propertyKey
    ? query.mapping.properties.find((candidate) => candidate.key === propertyKey)
    : undefined;
  if (!property) {
    return { status: "field-missing", sourceObjectNodeId, queryId: binding.queryId, propertyKey };
  }
  if (ref.kind === "mapping") {
    if (ref.motion.property === "flow-color") {
      const rules = ref.motion.colorRules;
      if (!rules || rules.length === 0) {
        if (property.type !== "string") {
          return {
            status: "field-type-mismatch",
            sourceObjectNodeId,
            queryId: binding.queryId,
            propertyKey,
            expectedType: "string",
            actualType: property.type
          };
        }
        return { status: "ok", sourceObjectNodeId, queryId: binding.queryId, property };
      }
      for (const rule of rules) {
        const mismatch = inspectComparisonRuleCompatibility(rule.operator, rule.value, property);
        if (mismatch) {
          return {
            status: "field-type-mismatch",
            sourceObjectNodeId,
            queryId: binding.queryId,
            propertyKey,
            ...mismatch
          };
        }
      }
      return { status: "ok", sourceObjectNodeId, queryId: binding.queryId, property };
    }
    if (property.type !== "number") {
      return {
        status: "field-type-mismatch",
        sourceObjectNodeId,
        queryId: binding.queryId,
        propertyKey,
        expectedType: "number",
        actualType: property.type
      };
    }
    return { status: "ok", sourceObjectNodeId, queryId: binding.queryId, property };
  }
  const triggerMismatch = inspectComparisonRuleCompatibility(ref.trigger.operator, ref.trigger.value, property);
  if (triggerMismatch) {
    return {
      status: "field-type-mismatch",
      sourceObjectNodeId,
      queryId: binding.queryId,
      propertyKey,
      ...triggerMismatch
    };
  }
  return { status: "ok", sourceObjectNodeId, queryId: binding.queryId, property };
}

/**
 * Derive problems for durable data configuration that cannot resolve on its
 * own. Runtime gaps such as a missing executor, credential, network, or an
 * unloaded model are recoverable and deliberately absent here.
 */
export function buildDataConfigProblems(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources"> & Partial<Pick<SceneSnapshot, "objects" | "assets" | "cameras" | "timelines" | "scene">>
): Problem[] {
  const problems: Problem[] = [];
  const queries = snapshot.dataSources.queries;

  for (const query of Object.values(queries)) {
    if (!snapshot.dataSources.connections[query.connectionId]) {
      problems.push(createConfigProblem("config-connection-missing", {
        kind: "data-query",
        connectionId: query.connectionId,
        queryId: query.id
      }, { queryId: query.id, connectionId: query.connectionId }));
    }
  }

  for (const binding of Object.values(snapshot.dataSources.bindings)) {
    const target: ProblemTarget = {
      kind: "data-object",
      nodeId: binding.objectNodeId,
      queryId: binding.queryId
    };
    if (!queries[binding.queryId]) {
      problems.push(createConfigProblem("config-query-missing", target, {
        nodeId: binding.objectNodeId,
        queryId: binding.queryId
      }));
    }
    if (snapshot.nodes[binding.objectNodeId]?.kind !== "object") {
      problems.push(createConfigProblem("config-target-not-object", target, {
        nodeId: binding.objectNodeId,
        queryId: binding.queryId
      }));
    }
  }

  for (const node of Object.values(snapshot.nodes)) {
    if (!supportsNodeMotion(node)) continue;
    const motions = getNodeMotions(node);
    for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
      const motion = motions[motionIndex]!;
      if (motion.kind === "data-mapping" && motion.property === "path-progress" && !resolveNodeMotionPathTarget(node, motion.pathMotionId)) {
        const target = motionConfigTarget(node, null, null, null);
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
        const target = motionConfigTarget(node, null, null, null);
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
        const target = motionConfigTarget(node, null, null, null);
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
        const target = motionConfigTarget(node, null, null, null);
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
        const target = motionConfigTarget(node, null, null, null);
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
        const target = motionConfigTarget(node, null, null, null);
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
      if (!inspection || inspection.status === "ok" || inspection.status === "query-missing") {
        continue;
      }
      if (inspection.status === "binding-missing") {
        const target = motionConfigTarget(node, null, null, null);
        problems.push(createConfigProblem(
          "config-motion-binding-missing",
          target,
          {
            nodeId: node.id,
            sourceNodeId: inspection.sourceObjectNodeId ?? node.id,
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-binding-missing`
        ));
        continue;
      }
      if (inspection.status === "field-missing") {
        const target = motionConfigTarget(node, inspection.sourceObjectNodeId, inspection.queryId, inspection.propertyKey);
        problems.push(createConfigProblem(
          "config-motion-field-missing",
          target,
          {
            nodeId: node.id,
            sourceNodeId: inspection.sourceObjectNodeId,
            queryId: inspection.queryId,
            propertyKey: inspection.propertyKey || "(empty)",
            motionIndex
          },
          `data:config:motion:${node.id}:${motionIndex}:config-motion-field-missing`
        ));
        continue;
      }
      const target = motionConfigTarget(node, inspection.sourceObjectNodeId, inspection.queryId, inspection.propertyKey);
      problems.push(createConfigProblem(
        "config-motion-field-type-mismatch",
        target,
        {
          nodeId: node.id,
          sourceNodeId: inspection.sourceObjectNodeId,
          queryId: inspection.queryId,
          propertyKey: inspection.propertyKey,
          expectedType: inspection.expectedType,
          actualType: inspection.actualType,
          motionIndex
        },
        `data:config:motion:${node.id}:${motionIndex}:config-motion-field-type-mismatch`
      ));
    }
  }

  for (const timeline of getSceneTimelines(snapshot)) {
    for (const track of timeline.tracks) {
      const targetNode = snapshot.nodes[track.nodeId];
      if (supportsTimelineProperty(targetNode, track.property)) continue;
      const target: ProblemTarget = targetNode
        ? motionConfigTarget(targetNode, null, null, null)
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
        ? motionConfigTarget(targetNode, null, null, null)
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

function motionConfigTarget(
  node: SceneNode,
  sourceObjectNodeId: string | null,
  queryId: string | null,
  propertyKey: string | null
): ProblemTarget {
  if (node.kind === "imported") {
    return {
      kind: "imported-target",
      objectId: node.ownerObjectId,
      nodeId: node.id,
      importKey: node.importKey
    };
  }
  if (node.kind === "object" && sourceObjectNodeId === node.id && queryId && propertyKey !== null) {
    return {
      kind: "data-field",
      nodeId: node.id,
      queryId,
      propertyKey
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
  const objectId = target.kind === "data-object" || target.kind === "data-field"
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
  if (target.kind === "data-query") {
    return `data:config:query:${target.queryId}:${code}`;
  }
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
