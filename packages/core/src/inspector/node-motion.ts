import { isBindableDeviceNode } from "../data-sources/bindings";
import {
  collectNodeMotionDataConnectionIds,
  inspectNodeMotionDataConfig,
  type NodeMotionDataConfigInspection
} from "../data-sources/config-problems";
import type { DataDeviceRealtimeDeviceStatus } from "../data-sources/device-realtime";
import { DATA_DEVICE_RUNNING_STATUS_KEY, type DataDeviceRealtimeItem } from "../data-sources/device-response";
import { listNodeDeviceBindings } from "../data-sources/references";
import type { EditorDataService } from "../data-sources/service";
import type { DataParameterType, DataParameterValue } from "../data-sources/types";
import type { MessageDescriptor } from "../i18n/messages";
import { createDisplayMessageDescriptor } from "../i18n/display-messages";
import type { EditorRuntime, NodeMotionExplodePartStatus, NodeMotionPreviewState } from "../runtime/editor-runtime";
import { collectNodeSubtreeIds } from "../snapshot/hierarchy";
import {
  createDefaultMaterialTransitionMotion,
  createDefaultNodeMotion,
  createDefaultParticleMotion,
  createDefaultUvMotion,
  DEFAULT_NODE_MOTION_DATA_TRIGGER,
  formatGlbClipRef,
  getCompatibleLookAtForwardAxes,
  getGlbAnimationClipsFromSnapshot,
  getNodeAvailableMaterialSlots,
  getNodeMotionDataBindingRef,
  getNodeMotions,
  hasGlbImportManifestInSnapshot,
  isCompatibleLookAtForwardAxis,
  isExplodeDirection,
  isFlowDataMappingProperty,
  isNodeMotionAxis,
  isNodeMotionCameraViewResolved,
  isNodeMotionClipRepetitions,
  isNodeMotionClipResolvedInSnapshot,
  isNodeMotionClipSpeed,
  isNodeMotionDataMappingProperty,
  isNodeMotionDataOperator,
  isNodeMotionDamping,
  isNodeMotionDegrees,
  isNodeMotionDelay,
  isNodeMotionDistance,
  isNodeMotionDuration,
  isNodeMotionEasing,
  isNodeMotionEmissiveIntensity,
  isNodeMotionEndBehavior,
  isNodeMotionExplodeAction,
  isNodeMotionExplodeDistance,
  isNodeMotionExplodePartResolved,
  isNodeMotionExplodeStagger,
  isNodeMotionFlowDirection,
  isNodeMotionFlowShape,
  isNodeMotionFlowSpeed,
  isNodeMotionFollowAxes,
  isNodeMotionFollowTargetResolved,
  isNodeMotionKind,
  isNodeMotionLookAtAxis,
  isNodeMotionMaterialProperty,
  isNodeMotionOneWayDistance,
  isNodeMotionOpacity,
  isNodeMotionParticleAction,
  isNodeMotionParticleCount,
  isNodeMotionParticleEmissionRange,
  isNodeMotionParticleLifetime,
  isNodeMotionParticlePreset,
  isNodeMotionParticleSpeed,
  isNodeMotionPathForwardAxis,
  isNodeMotionPathProgress,
  isNodeMotionPathSpeed,
  isNodeMotionPathTimingMode,
  isNodeMotionPlaybackMode,
  isNodeMotionScaleFactor,
  isNodeMotionScaleOrigin,
  isNodeMotionScanBandLength,
  isNodeMotionScanDirection,
  isNodeMotionScanSpeed,
  isNodeMotionSpeed,
  isNodeMotionTriggerKind,
  isNodeMotionFlowTarget,
  isNodeMotionUvAction,
  isNodeMotionUvAxis,
  isNodeMotionUvDirection,
  isNodeMotionUvMaterialSlotResolvedInSnapshot,
  isNodeMotionUvPreset,
  isNodeMotionUvRepeat,
  isNodeMotionUvSource,
  isNodeMotionUvSpeed,
  isNodeMotionUvTextureSlot,
  isNumericOnlyDataOperator,
  isParticleDirection,
  isTargetConstraintMotion,
  isTriggerableNodeMotion,
  isValidNodeMotionDataPropertyKey,
  NODE_MOTION_AXES,
  NODE_MOTION_DATA_MAPPING_PROPERTIES,
  NODE_MOTION_DATA_OPERATORS,
  NODE_MOTION_EASINGS,
  NODE_MOTION_END_BEHAVIORS,
  NODE_MOTION_EXPLODE_ACTIONS,
  NODE_MOTION_FLOW_DIRECTIONS,
  NODE_MOTION_FLOW_SHAPES,
  NODE_MOTION_FOLLOW_AXES,
  NODE_MOTION_KINDS,
  NODE_MOTION_LOOK_AT_AXES,
  NODE_MOTION_MATERIAL_PROPERTIES,
  NODE_MOTION_PARTICLE_ACTIONS,
  NODE_MOTION_PARTICLE_MAX_COUNT,
  NODE_MOTION_PARTICLE_PRESETS,
  NODE_MOTION_PATH_FORWARD_AXES,
  NODE_MOTION_PATH_TIMING_MODES,
  NODE_MOTION_PLAYBACK_MODES,
  NODE_MOTION_SCALE_ORIGINS,
  NODE_MOTION_SCAN_DIRECTIONS,
  NODE_MOTION_TRIGGER_KINDS,
  NODE_MOTION_UV_ACTIONS,
  NODE_MOTION_UV_AXES,
  NODE_MOTION_UV_DIRECTIONS,
  NODE_MOTION_UV_PRESETS,
  NODE_MOTION_UV_SOURCES,
  NODE_MOTION_UV_TEXTURE_SLOTS,
  resolveGlbAnimationClip,
  resolveNodeMotionDataSourceNodeId,
  resolveNodeMotionExplodeAction,
  resolveNodeMotionFlowTarget,
  resolveNodeMotionParticleAction,
  resolveNodeMotionPathTarget,
  resolveNodeMotionPlayback,
  resolveNodeMotionTrigger,
  resolveNodeMotionUvAction,
  resolveNodeMotionUvTextureSlot,
  supportsNodeMotion,
  supportsNodeMotionFlowColorTarget,
  supportsNodeMotionKind,
  supportsNodeMotionPlayback,
  supportsNodeMotionTriggerTarget,
  type BoundedNodeMotion,
  type CameraTransitionMotion,
  type DataMappingMotion,
  type ExplodeDirection,
  type ExplodeMotion,
  type ExplodeMotionPart,
  type FlowColorDataMappingMotion,
  type FlowIndicatorMotion,
  type FollowMotion,
  type GlbAnimationClipInfo,
  type GlbClipMotion,
  type LookAtMotion,
  type NodeMotion,
  type NodeMotionColorRule,
  type NodeMotionDataConditionTrigger,
  type NodeMotionDataMappingProperty,
  type NodeMotionDataOperator,
  type NodeMotionEasing,
  type NodeMotionEndBehavior,
  type NodeMotionExplodeAction,
  type NodeMotionFlowDirection,
  type NodeMotionFlowMappingProperty,
  type NodeMotionFlowShape,
  type NodeMotionFlowTargetMotion,
  type NodeMotionFollowAxes,
  type NodeMotionKind,
  type NodeMotionLookAtAxis,
  type NodeMotionMaterialProperty,
  type NodeMotionMaterialSlotOption,
  type NodeMotionParticleAction,
  type NodeMotionParticlePreset,
  type NodeMotionPathForwardAxis,
  type NodeMotionPathTimingMode,
  type NodeMotionPlayback,
  type NodeMotionPlaybackMode,
  type NodeMotionScaleOrigin,
  type NodeMotionScanDirection,
  type NodeMotionTriggerKind,
  type NodeMotionUvAction,
  type NodeMotionUvAxis,
  type NodeMotionUvDirection,
  type NodeMotionUvPreset,
  type NodeMotionUvSource,
  type NodeMotionUvTextureSlot,
  type NumericDataMappingMotion,
  type ParticleDirection,
  type PathMotion,
  type PathWaypoint,
  type UvMotion
} from "../snapshot/node-motion";
import { isColorString, isFiniteNumber } from "../snapshot/primitives";
import type { SceneSnapshot } from "../snapshot/types";
import { checkboxField, colorField, numberField, selectField, textField } from "./fields";

export { collectNodeMotionDataConnectionIds };

export interface NodeMotionBoundPropertyEnumEntry {
  readonly value: DataParameterValue;
  readonly desc: string;
}

export interface NodeMotionBoundProperty {
  readonly key: string;
  readonly label: string;
  readonly labelDescriptor?: MessageDescriptor;
  readonly source: "runningStatus" | "data";
  readonly type: DataParameterType;
  readonly unit: string | null;
  readonly enumEntries: readonly NodeMotionBoundPropertyEnumEntry[];
}

export type NodeMotionDataHintKey =
  | "inspector.motion.data-fields-loading"
  | "inspector.motion.data-fields-unavailable"
  | "inspector.motion.data-fields-offline"
  | "inspector.motion.data-device-missing"
  | "inspector.motion.data-field-omitted";

export interface NodeMotionDataInspectorState {
  readonly sourceNodeId: string | null;
  readonly connectionId: string | null;
  readonly deviceId: string | null;
  readonly numericOnly: boolean;
  readonly configStatus: NodeMotionDataConfigInspection["status"];
  readonly realtimeStatus: DataDeviceRealtimeDeviceStatus | "unbound";
  readonly refreshing: boolean;
  readonly availableProperties: readonly NodeMotionBoundProperty[];
  readonly selectedProperty: NodeMotionBoundProperty | null;
  readonly savedPropertyKey: string;
  readonly savedPropertyUnavailable: boolean;
  readonly enumHints: readonly NodeMotionBoundPropertyEnumEntry[];
  readonly canRefresh: boolean;
  readonly hintKey: NodeMotionDataHintKey | null;
}

export type NodeMotionFieldId =
  | "motion.kind"
  | "motion.axis"
  | "motion.parentAxis"
  | "motion.speed"
  | "motion.degrees"
  | "motion.distance"
  | "motion.duration"
  | "motion.easing"
  | "motion.materialProperty"
  | "motion.color"
  | "motion.emissiveIntensity"
  | "motion.opacity"
  | "motion.fromScale"
  | "motion.toScale"
  | "motion.scaleOrigin"
  | "motion.pathTimingMode"
  | "motion.pathSpeed"
  | "motion.startProgress"
  | "motion.endProgress"
  | "motion.orientToPath"
  | "motion.forwardAxis"
  | "motion.pathMotion"
  | "motion.targetNode"
  | "motion.followAxes"
  | "motion.offsetX"
  | "motion.offsetY"
  | "motion.offsetZ"
  | "motion.lookAtAxis"
  | "motion.damping"
  | "motion.clip"
  | "motion.clipSpeed"
  | "motion.repetitions"
  | "motion.explodeAction"
  | "motion.stagger"
  | "motion.scanDirection"
  | "motion.bandLength"
  | "motion.scanSpeed"
  | "motion.flowShape"
  | "motion.flowDirection"
  | "motion.flowSpeed"
  | "motion.flowMotion"
  | "motion.uvSource"
  | "motion.uvMaterialSlot"
  | "motion.uvPreset"
  | "motion.uvTextureSlot"
  | "motion.uvAxis"
  | "motion.uvDirection"
  | "motion.uvSpeed"
  | "motion.uvRepeatAlong"
  | "motion.uvRepeatAcross"
  | "motion.uvColor"
  | "motion.uvOpacity"
  | "motion.uvAction"
  | "motion.particlePreset"
  | "motion.particleAction"
  | "motion.emissionRange"
  | "motion.particleCount"
  | "motion.particleLifetime"
  | "motion.particleSpeed"
  | "motion.directionX"
  | "motion.directionY"
  | "motion.directionZ"
  | "motion.cameraView"
  | "motion.playbackMode"
  | "motion.delay"
  | "motion.endBehavior"
  | "motion.trigger"
  | "motion.triggerTarget"
  | "motion.dataSourceNode"
  | "motion.dataProperty"
  | "motion.dataOperator"
  | "motion.dataValue"
  | "motion.dataMax"
  | "motion.dataMappingProperty"
  | "motion.inputMin"
  | "motion.inputMax"
  | "motion.outputMin"
  | "motion.outputMax"
  | "motion.clamp";

export interface BuildNodeMotionFieldsOptions {
  snapshot?: SceneSnapshot;
  nodeId?: string;
  runtime?: EditorRuntime | null;
  glbClips?: readonly GlbAnimationClipInfo[];
  dataService?: EditorDataService | null;
}

export const NODE_MOTION_CATEGORIES = [
  "transform",
  "path-constraint",
  "visual-fx",
  "asset-view",
  "data-driven"
] as const;

export type NodeMotionCategory = (typeof NODE_MOTION_CATEGORIES)[number];

export const NODE_MOTION_CATEGORY_LABEL_KEYS = {
  transform: "inspector.motion.category.transform",
  "path-constraint": "inspector.motion.category.path-constraint",
  "visual-fx": "inspector.motion.category.visual-fx",
  "asset-view": "inspector.motion.category.asset-view",
  "data-driven": "inspector.motion.category.data-driven"
} as const satisfies Record<NodeMotionCategory, string>;

export const NODE_MOTION_KIND_ACTIONS = [
  {
    kind: "continuous-spin",
    category: "transform",
    titleKey: "inspector.motion.spin",
    addKey: "inspector.motion.add",
    descriptionKey: "inspector.motion.desc.continuous-spin",
    keywordsKey: "inspector.motion.keywords.continuous-spin"
  },
  {
    kind: "fixed-rotation",
    category: "transform",
    titleKey: "inspector.motion.fixedRotation",
    addKey: "inspector.motion.addFixedRotation",
    descriptionKey: "inspector.motion.desc.fixed-rotation",
    keywordsKey: "inspector.motion.keywords.fixed-rotation"
  },
  {
    kind: "ping-pong-translation",
    category: "transform",
    titleKey: "inspector.motion.pingPong",
    addKey: "inspector.motion.addPingPong",
    descriptionKey: "inspector.motion.desc.ping-pong-translation",
    keywordsKey: "inspector.motion.keywords.ping-pong-translation"
  },
  {
    kind: "one-way-translation",
    category: "transform",
    titleKey: "inspector.motion.oneWayTranslation",
    addKey: "inspector.motion.addOneWayTranslation",
    descriptionKey: "inspector.motion.desc.one-way-translation",
    keywordsKey: "inspector.motion.keywords.one-way-translation"
  },
  {
    kind: "scale",
    category: "transform",
    titleKey: "inspector.motion.scale",
    addKey: "inspector.motion.addScale",
    descriptionKey: "inspector.motion.desc.scale",
    keywordsKey: "inspector.motion.keywords.scale"
  },
  {
    kind: "path",
    category: "path-constraint",
    titleKey: "inspector.motion.path",
    addKey: "inspector.motion.addPath",
    descriptionKey: "inspector.motion.desc.path",
    keywordsKey: "inspector.motion.keywords.path"
  },
  {
    kind: "follow",
    category: "path-constraint",
    titleKey: "inspector.motion.follow",
    addKey: "inspector.motion.addFollow",
    descriptionKey: "inspector.motion.desc.follow",
    keywordsKey: "inspector.motion.keywords.follow"
  },
  {
    kind: "look-at",
    category: "path-constraint",
    titleKey: "inspector.motion.lookAt",
    addKey: "inspector.motion.addLookAt",
    descriptionKey: "inspector.motion.desc.look-at",
    keywordsKey: "inspector.motion.keywords.look-at"
  },
  {
    kind: "material-transition",
    category: "visual-fx",
    titleKey: "inspector.motion.materialTransition",
    addKey: "inspector.motion.addMaterialTransition",
    descriptionKey: "inspector.motion.desc.material-transition",
    keywordsKey: "inspector.motion.keywords.material-transition"
  },
  {
    kind: "scan-light",
    category: "visual-fx",
    titleKey: "inspector.motion.scanLight",
    addKey: "inspector.motion.addScanLight",
    descriptionKey: "inspector.motion.desc.scan-light",
    keywordsKey: "inspector.motion.keywords.scan-light"
  },
  {
    kind: "flow-indicator",
    category: "visual-fx",
    titleKey: "inspector.motion.flowIndicator",
    addKey: "inspector.motion.addFlowIndicator",
    descriptionKey: "inspector.motion.desc.flow-indicator",
    keywordsKey: "inspector.motion.keywords.flow-indicator"
  },
  {
    kind: "uv-motion",
    category: "visual-fx",
    titleKey: "inspector.motion.uvMotion",
    addKey: "inspector.motion.addUvMotion",
    descriptionKey: "inspector.motion.desc.uv-motion",
    keywordsKey: "inspector.motion.keywords.uv-motion"
  },
  {
    kind: "particle",
    category: "visual-fx",
    titleKey: "inspector.motion.particle",
    addKey: "inspector.motion.addParticle",
    descriptionKey: "inspector.motion.desc.particle",
    keywordsKey: "inspector.motion.keywords.particle"
  },
  {
    kind: "glb-clip",
    category: "asset-view",
    titleKey: "inspector.motion.glbClip",
    addKey: "inspector.motion.addGlbClip",
    descriptionKey: "inspector.motion.desc.glb-clip",
    keywordsKey: "inspector.motion.keywords.glb-clip"
  },
  {
    kind: "explode",
    category: "asset-view",
    titleKey: "inspector.motion.explode",
    addKey: "inspector.motion.addExplode",
    descriptionKey: "inspector.motion.desc.explode",
    keywordsKey: "inspector.motion.keywords.explode"
  },
  {
    kind: "camera-transition",
    category: "asset-view",
    titleKey: "inspector.motion.cameraTransition",
    addKey: "inspector.motion.addCameraTransition",
    descriptionKey: "inspector.motion.desc.camera-transition",
    keywordsKey: "inspector.motion.keywords.camera-transition"
  },
  {
    kind: "data-mapping",
    category: "data-driven",
    titleKey: "inspector.motion.dataMapping",
    addKey: "inspector.motion.addDataMapping",
    descriptionKey: "inspector.motion.desc.data-mapping",
    keywordsKey: "inspector.motion.keywords.data-mapping"
  }
] as const;

export type NodeMotionKindAction = (typeof NODE_MOTION_KIND_ACTIONS)[number];

export interface NodeMotionKindGroup {
  readonly category: NodeMotionCategory;
  readonly labelKey: (typeof NODE_MOTION_CATEGORY_LABEL_KEYS)[NodeMotionCategory];
  readonly actions: readonly NodeMotionKindAction[];
}

const DEFAULT_EXPLODE_PART_DIRECTIONS: readonly ExplodeDirection[] = [
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0]
];

export interface ExplodePartCandidate {
  value: string;
  label: string;
  descendant: boolean;
}

export function isExplodePartStatusBroken(status: NodeMotionExplodePartStatus): boolean {
  return status !== "ready" && status !== "loading";
}

export function getExplodePartStatusForInspector(
  snapshot: SceneSnapshot,
  partNodeId: string,
  runtime?: EditorRuntime | null
): NodeMotionExplodePartStatus {
  if (!isNodeMotionExplodePartResolved(snapshot, partNodeId)) {
    return snapshot.nodes[partNodeId] ? "unresolved" : "missing";
  }
  if (runtime?.getExplodePartStatus) {
    return runtime.getExplodePartStatus(partNodeId);
  }
  return "ready";
}

export function getExplodePartCandidates(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  runtime?: EditorRuntime | null
): ExplodePartCandidate[] {
  if (!snapshot) return [];
  const descendantIds = nodeId && snapshot.nodes[nodeId]
    ? collectNodeSubtreeIds(snapshot, nodeId).filter((id) => id !== nodeId)
    : [];
  const descendantSet = new Set(descendantIds);
  const orderedIds = [
    ...descendantIds,
    ...Object.keys(snapshot.nodes).filter((id) => id !== nodeId && !descendantSet.has(id))
  ];
  const candidates: ExplodePartCandidate[] = [];
  for (const candidateId of orderedIds) {
    if (!isNodeMotionExplodePartResolved(snapshot, candidateId)) continue;
    const status = runtime?.getExplodePartStatus?.(candidateId);
    if (status && isExplodePartStatusBroken(status)) continue;
    candidates.push({
      value: candidateId,
      label: formatNodePath(snapshot, candidateId),
      descendant: descendantSet.has(candidateId)
    });
  }
  return candidates;
}

export function buildExplodePartOptions(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  motion: ExplodeMotion,
  partIndex: number,
  runtime?: EditorRuntime | null
): { value: string; label: string }[] {
  const currentId = motion.parts[partIndex]?.nodeId ?? "";
  const usedByOther = new Set(
    motion.parts
      .filter((_, index) => index !== partIndex)
      .map((part) => part.nodeId)
  );
  const candidates = getExplodePartCandidates(snapshot, nodeId, runtime)
    .filter((candidate) => candidate.value === currentId || !usedByOther.has(candidate.value));
  const options = candidates.map(({ value, label }) => ({ value, label }));
  if (currentId && !options.some((option) => option.value === currentId)) {
    const label = snapshot && snapshot.nodes[currentId]
      ? formatNodePath(snapshot, currentId)
      : currentId;
    options.unshift({ value: currentId, label });
  }
  return options;
}

export function getAvailableGlbAnimationClips(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  runtime?: EditorRuntime | null,
  explicitClips?: readonly GlbAnimationClipInfo[]
): readonly GlbAnimationClipInfo[] {
  if (explicitClips !== undefined) return explicitClips;
  if (runtime?.getGlbAnimationClips && nodeId) {
    return runtime.getGlbAnimationClips(nodeId);
  }
  if (snapshot && nodeId) {
    return getGlbAnimationClipsFromSnapshot(snapshot, nodeId);
  }
  return [];
}

export function createNodeMotionForNode(
  kind: NodeMotionKind,
  snapshot?: SceneSnapshot,
  nodeId?: string,
  options?: { runtime?: EditorRuntime | null; glbClips?: readonly GlbAnimationClipInfo[]; dataService?: EditorDataService | null }
): NodeMotion {
  const base = createDefaultNodeMotion(kind);
  if (kind === "glb-clip") {
    const clips = getAvailableGlbAnimationClips(snapshot, nodeId, options?.runtime, options?.glbClips);
    const first = clips[0];
    if (first) {
      return {
        ...(base as GlbClipMotion),
        ...(first.name ? { clipName: first.name } : {}),
        clipIndex: first.index
      };
    }
    return base;
  }
  if (kind === "explode" && snapshot && nodeId) {
    const descendantCandidates = getExplodePartCandidates(snapshot, nodeId, options?.runtime)
      .filter((candidate) => candidate.descendant);
    const selectedIds = new Set<string>();
    const topLevelDescendants: ExplodePartCandidate[] = [];
    for (const candidate of descendantCandidates) {
      let ancestorId = snapshot.nodes[candidate.value]?.parentId ?? null;
      let hasSelectedAncestor = false;
      while (ancestorId && ancestorId !== nodeId) {
        if (selectedIds.has(ancestorId)) {
          hasSelectedAncestor = true;
          break;
        }
        ancestorId = snapshot.nodes[ancestorId]?.parentId ?? null;
      }
      if (!hasSelectedAncestor) {
        selectedIds.add(candidate.value);
        topLevelDescendants.push(candidate);
      }
    }
    const parts: ExplodeMotionPart[] = topLevelDescendants.map((candidate, index) => {
      const dir = DEFAULT_EXPLODE_PART_DIRECTIONS[index % DEFAULT_EXPLODE_PART_DIRECTIONS.length]!;
      return {
        nodeId: candidate.value,
        direction: [dir[0], dir[1], dir[2]],
        distance: 1
      };
    });
    return {
      ...(base as ExplodeMotion),
      parts
    };
  }
  if (isTargetConstraintMotion(base) && snapshot && nodeId) {
    const defaultTarget = Object.values(snapshot.nodes).find((candidate) =>
      isNodeMotionFollowTargetResolved(snapshot, nodeId, candidate.id)
    );
    if (defaultTarget) {
      return { ...base, targetNodeId: defaultTarget.id };
    }
    return base;
  }
  if (kind === "camera-transition" && snapshot) {
    const defaultId = snapshot.presentation.defaultCameraId;
    const pickedId = defaultId && snapshot.cameras[defaultId]
      ? defaultId
      : Object.keys(snapshot.cameras)[0];
    return pickedId
      ? { ...(base as CameraTransitionMotion), cameraViewId: pickedId }
      : base;
  }
  if (kind === "flow-indicator" && snapshot && nodeId) {
    const node = snapshot.nodes[nodeId];
    const id = createUniqueFlowMotionId(getNodeMotions(node));
    return { ...(base as FlowIndicatorMotion), id };
  }
  if (kind === "uv-motion" && snapshot && nodeId) {
    const node = snapshot.nodes[nodeId];
    const id = createUniqueUvMotionId(getNodeMotions(node));
    return { ...(base as UvMotion), id };
  }
  if (kind === "path" && snapshot && nodeId) {
    const node = snapshot.nodes[nodeId];
    const id = createUniquePathMotionId(getNodeMotions(node));
    const origin = node && "transform" in node && node.transform ? node.transform.position : null;
    if (origin) {
      return {
        ...(base as PathMotion),
        id,
        waypoints: [
          [origin[0], origin[1], origin[2]],
          [origin[0] + 4, origin[1], origin[2]],
          [origin[0] + 4, origin[1], origin[2] + 4]
        ]
      };
    }
    return { ...(base as PathMotion), id };
  }
  if (kind !== "data-mapping" || !snapshot || !nodeId) {
    return base;
  }
  const picked = pickDefaultDataSourceAndProperty(snapshot, nodeId, true, options?.dataService);
  return {
    ...(base as DataMappingMotion),
    ...(picked.sourceNodeId !== undefined ? { sourceNodeId: picked.sourceNodeId } : {}),
    propertyKey: picked.property?.key ?? ""
  };
}

export function getNodeMotionKindAction(kind: NodeMotionKind): NodeMotionKindAction {
  return NODE_MOTION_KIND_ACTIONS.find((action) => action.kind === kind) ?? NODE_MOTION_KIND_ACTIONS[0];
}

export function getNodeMotionTitleKey(kind: NodeMotionKind) {
  return getNodeMotionKindAction(kind).titleKey;
}

export function getNodeMotionCategoryLabelKey(category: NodeMotionCategory) {
  return NODE_MOTION_CATEGORY_LABEL_KEYS[category];
}

export function getSelectedNodeForMotion(snapshot: SceneSnapshot) {
  if (snapshot.selection.nodeIds.length !== 1 || !snapshot.selection.nodeId) return null;
  const node = snapshot.nodes[snapshot.selection.nodeId];
  return supportsNodeMotion(node) ? node : null;
}

export function getAvailableNodeMotionKindActions(snapshot: SceneSnapshot, nodeId: string): NodeMotionKindAction[] {
  const node = snapshot.nodes[nodeId];
  return NODE_MOTION_KIND_ACTIONS.filter((action) => supportsNodeMotionKind(node, action.kind));
}

export function getAvailableNodeMotionCategories(
  actions: readonly NodeMotionKindAction[]
): NodeMotionCategory[] {
  const present = new Set<NodeMotionCategory>(actions.map((action) => action.category));
  return NODE_MOTION_CATEGORIES.filter((category) => present.has(category));
}

export function filterNodeMotionKindActions(
  actions: readonly NodeMotionKindAction[],
  options: {
    category?: NodeMotionCategory | "all";
    query?: string;
    translate?: (key: string) => string;
  }
): NodeMotionKindAction[] {
  const activeCategory = options.category ?? "all";
  const normalizedQuery = (options.query ?? "").trim().toLowerCase();
  const tokens = normalizedQuery.length > 0 ? normalizedQuery.split(/\s+/).filter(Boolean) : [];
  const t = options.translate;
  return actions.filter((action) => {
    if (activeCategory !== "all" && action.category !== activeCategory) return false;
    if (tokens.length === 0) return true;
    const haystack = [
      action.kind,
      t ? t(action.titleKey) : "",
      t ? t(action.addKey) : "",
      t ? t(action.descriptionKey) : "",
      t ? t(action.keywordsKey) : "",
      t ? t(NODE_MOTION_CATEGORY_LABEL_KEYS[action.category]) : ""
    ].join(" ").toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

export function groupNodeMotionKindActions(
  actions: readonly NodeMotionKindAction[]
): NodeMotionKindGroup[] {
  const groups: NodeMotionKindGroup[] = [];
  for (const category of NODE_MOTION_CATEGORIES) {
    const items = actions.filter((action) => action.category === category);
    if (items.length > 0) {
      groups.push({
        category,
        labelKey: NODE_MOTION_CATEGORY_LABEL_KEYS[category],
        actions: items
      });
    }
  }
  return groups;
}

export interface ResolvedNodeMotionPreviewState {
  playing: boolean;
  allPlaying: boolean;
  items: { itemState: NodeMotionPreviewState; itemPlaying: boolean }[];
}

export function resolveNodeMotionPreviewStates(
  runtime: EditorRuntime | null,
  nodeId: string,
  motions: readonly NodeMotion[],
  hostState: NodeMotionPreviewState
): ResolvedNodeMotionPreviewState {
  const playing = hostState === "playing";
  const activePreview = playing ? runtime?.getActiveNodeMotionPreview?.() ?? null : null;
  const isNodePreview = playing && (activePreview === null || activePreview.nodeId === nodeId);
  const allPlaying = isNodePreview && (activePreview === null ? motions.length >= 2 : activePreview.motionIndex === null);
  const items = motions.map((_motion, index) => {
    const itemState = runtime?.getNodeMotionPreviewState?.(nodeId, index) ?? hostState;
    const itemPlaying = isNodePreview && (
      activePreview === null
        ? motions.length === 1
        : activePreview.motionIndex === index || (activePreview.motionIndex === null && motions.length === 1)
    );
    return { itemState, itemPlaying };
  });
  return { playing, allPlaying, items };
}

export function buildNodeMotionFields(
  motion: NodeMotion,
  state: NodeMotionPreviewState,
  options?: BuildNodeMotionFieldsOptions
) {
  const locked = state === "playing";
  const axisOptions = NODE_MOTION_AXES.map((axis) => ({ value: axis, label: axis.toUpperCase() }));
  const node = options?.snapshot && options.nodeId ? options.snapshot.nodes[options.nodeId] : undefined;
  const allowedKinds = node
    ? NODE_MOTION_KINDS.filter((kind) => kind === motion.kind || supportsNodeMotionKind(node, kind))
    : NODE_MOTION_KINDS;
  const kindField = {
    ...selectField("motion.kind", "Motion type", motion.kind, allowedKinds.map(motionKindOption), locked),
    id: "motion.kind" as const
  };
  if (motion.kind === "data-mapping") {
    if (motion.property === "flow-color") {
      return [
        kindField,
        ...buildDataSourceAndPropertyFields(motion.sourceNodeId, motion.propertyKey, locked, options, false),
        {
          ...selectField(
            "motion.dataMappingProperty",
            "Target property",
            motion.property,
            NODE_MOTION_DATA_MAPPING_PROPERTIES.map(motionDataMappingPropertyOption),
            locked
          ),
          id: "motion.dataMappingProperty" as const
        },
        {
          ...selectField(
            "motion.flowMotion",
            "Target flow motion",
            motion.flowMotionId ?? "",
            buildFlowMotionOptions(options?.snapshot, options?.nodeId, motion.flowMotionId, "flow-color"),
            locked
          ),
          id: "motion.flowMotion" as const
        }
      ];
    }
    const targetAxisOrPathFields = motion.property === "path-progress"
      ? [{
        ...selectField(
          "motion.pathMotion",
          "Target path",
          motion.pathMotionId ?? "",
          buildPathMotionOptions(options?.snapshot, options?.nodeId, motion.pathMotionId),
          locked
        ),
        id: "motion.pathMotion" as const
      }]
      : motion.property === "flow-speed"
        ? [{
          ...selectField(
            "motion.flowMotion",
            "Target flow motion",
            motion.flowMotionId ?? "",
            buildFlowMotionOptions(options?.snapshot, options?.nodeId, motion.flowMotionId, "flow-speed"),
            locked
          ),
          id: "motion.flowMotion" as const
        }]
        : [
          motion.property === "position"
            ? { ...selectField("motion.parentAxis", "Parent axis", motion.axis ?? "x", axisOptions, locked), id: "motion.parentAxis" as const }
            : { ...selectField("motion.axis", "Local axis", motion.axis ?? "y", axisOptions, locked), id: "motion.axis" as const }
        ];
    return [
      kindField,
      ...buildDataSourceAndPropertyFields(motion.sourceNodeId, motion.propertyKey, locked, options, true),
      {
        ...selectField(
          "motion.dataMappingProperty",
          "Target property",
          motion.property,
          NODE_MOTION_DATA_MAPPING_PROPERTIES.map(motionDataMappingPropertyOption),
          locked
        ),
        id: "motion.dataMappingProperty" as const
      },
      ...targetAxisOrPathFields,
      { ...numberField("motion.inputMin", "Input min", motion.inputMin, { disabled: locked, step: 1 }), id: "motion.inputMin" as const },
      { ...numberField("motion.inputMax", "Input max", motion.inputMax, { disabled: locked, step: 1 }), id: "motion.inputMax" as const },
      { ...numberField("motion.outputMin", "Output min", motion.outputMin, { disabled: locked, step: 1 }), id: "motion.outputMin" as const },
      { ...numberField("motion.outputMax", "Output max", motion.outputMax, { disabled: locked, step: 1 }), id: "motion.outputMax" as const },
      { ...checkboxField("motion.clamp", "Clamp to range", motion.clamp !== false, locked), id: "motion.clamp" as const }
    ];
  }
  const triggerFields = buildTriggerFields(motion, locked, options);
  if (motion.kind === "scan-light") {
    return [
      kindField,
      { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
      {
        ...selectField(
          "motion.scanDirection",
          "Scan direction",
          motion.direction,
          NODE_MOTION_SCAN_DIRECTIONS.map(motionScanDirectionOption),
          locked
        ),
        id: "motion.scanDirection" as const
      },
      { ...colorField("motion.color", "Target color", motion.color, locked), id: "motion.color" as const },
      {
        ...numberField("motion.bandLength", "Band length (%)", roundPercent(motion.bandLength * 100), {
          disabled: locked,
          min: 1,
          max: 100,
          step: 1
        }),
        id: "motion.bandLength" as const
      },
      {
        ...numberField("motion.scanSpeed", "Scan speed (cycles/s)", motion.speed, {
          disabled: locked,
          min: 0.1,
          step: 0.1
        }),
        id: "motion.scanSpeed" as const
      },
      ...triggerFields
    ];
  }
  if (motion.kind === "flow-indicator") {
    return [
      kindField,
      {
        ...selectField(
          "motion.flowShape",
          "Flow shape",
          motion.shape,
          NODE_MOTION_FLOW_SHAPES.map(motionFlowShapeOption),
          locked
        ),
        id: "motion.flowShape" as const
      },
      { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
      {
        ...selectField(
          "motion.flowDirection",
          "Flow direction",
          motion.direction,
          NODE_MOTION_FLOW_DIRECTIONS.map(motionFlowDirectionOption),
          locked
        ),
        id: "motion.flowDirection" as const
      },
      { ...colorField("motion.color", "Target color", motion.color, locked), id: "motion.color" as const },
      {
        ...numberField("motion.flowSpeed", "Flow speed (cycles/s)", motion.speed, {
          disabled: locked,
          min: 0,
          step: 0.1
        }),
        id: "motion.flowSpeed" as const
      },
      ...triggerFields
    ];
  }
  if (motion.kind === "particle") {
    return [
      kindField,
      {
        ...selectField(
          "motion.particlePreset",
          "Particle type",
          motion.preset,
          NODE_MOTION_PARTICLE_PRESETS.map(motionParticlePresetOption),
          locked
        ),
        id: "motion.particlePreset" as const
      },
      {
        ...selectField(
          "motion.particleAction",
          "Emission action",
          resolveNodeMotionParticleAction(motion),
          NODE_MOTION_PARTICLE_ACTIONS.map(motionParticleActionOption),
          locked
        ),
        id: "motion.particleAction" as const
      },
      {
        ...numberField("motion.emissionRange", "Emission range (units)", motion.emissionRange, {
          disabled: locked,
          min: 0,
          step: 0.1
        }),
        id: "motion.emissionRange" as const
      },
      {
        ...numberField("motion.particleCount", "Particle count", motion.count, {
          disabled: locked,
          min: 1,
          max: NODE_MOTION_PARTICLE_MAX_COUNT,
          step: 1
        }),
        id: "motion.particleCount" as const
      },
      {
        ...numberField("motion.particleLifetime", "Lifetime (s)", motion.lifetimeSeconds, {
          disabled: locked,
          min: 0.1,
          step: 0.1
        }),
        id: "motion.particleLifetime" as const
      },
      {
        ...numberField("motion.particleSpeed", "Speed (units/s)", motion.speed, {
          disabled: locked,
          min: 0,
          step: 0.1
        }),
        id: "motion.particleSpeed" as const
      },
      {
        ...numberField("motion.directionX", "Direction X", motion.direction[0], {
          disabled: locked,
          step: 0.1
        }),
        id: "motion.directionX" as const
      },
      {
        ...numberField("motion.directionY", "Direction Y", motion.direction[1], {
          disabled: locked,
          step: 0.1
        }),
        id: "motion.directionY" as const
      },
      {
        ...numberField("motion.directionZ", "Direction Z", motion.direction[2], {
          disabled: locked,
          step: 0.1
        }),
        id: "motion.directionZ" as const
      },
      { ...colorField("motion.color", "Particle color", motion.color, locked), id: "motion.color" as const },
      ...triggerFields
    ];
  }
  if (motion.kind === "camera-transition") {
    return [
      kindField,
      {
        ...selectField(
          "motion.cameraView",
          "Target camera view",
          motion.cameraViewId ?? "",
          buildCameraViewOptions(options?.snapshot, motion.cameraViewId ?? ""),
          locked
        ),
        id: "motion.cameraView" as const
      },
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      {
        ...numberField("motion.delay", "Start delay (s)", motion.delaySeconds ?? 0, {
          disabled: locked,
          min: 0,
          step: 0.1
        }),
        id: "motion.delay" as const
      },
      ...triggerFields
    ];
  }
  if (motion.kind === "ping-pong-translation") {
    return [
      kindField,
      { ...selectField("motion.parentAxis", "Parent axis", motion.axis, axisOptions, locked), id: "motion.parentAxis" as const },
      { ...numberField("motion.distance", "Distance (units)", motion.distance, { disabled: locked, step: 0.1 }), id: "motion.distance" as const },
      { ...numberField("motion.duration", "One-way duration (s)", motion.durationSeconds, { disabled: locked, min: 0.1, step: 0.1 }), id: "motion.duration" as const },
      ...triggerFields
    ];
  }
  if (motion.kind === "fixed-rotation") {
    return [
      kindField,
      { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
      { ...numberField("motion.degrees", "Target angle (°)", motion.degrees, { disabled: locked, step: 1 }), id: "motion.degrees" as const },
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "one-way-translation") {
    return [
      kindField,
      { ...selectField("motion.parentAxis", "Parent axis", motion.axis, axisOptions, locked), id: "motion.parentAxis" as const },
      { ...numberField("motion.distance", "Distance (units)", motion.distance, { disabled: locked, step: 0.1 }), id: "motion.distance" as const },
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "material-transition") {
    const propertyField = {
      ...selectField(
        "motion.materialProperty",
        "Material property",
        motion.property,
        NODE_MOTION_MATERIAL_PROPERTIES.map(motionMaterialPropertyOption),
        locked
      ),
      id: "motion.materialProperty" as const
    };
    const propertyFields = motion.property === "color"
      ? [{ ...colorField("motion.color", "Target color", motion.color ?? "#ef4444", locked), id: "motion.color" as const }]
      : motion.property === "highlight"
        ? [
          { ...colorField("motion.color", "Highlight color", motion.color ?? "#f59e0b", locked), id: "motion.color" as const },
          {
            ...numberField("motion.emissiveIntensity", "Highlight intensity", motion.emissiveIntensity ?? 1, { disabled: locked, min: 0, step: 0.1 }),
            id: "motion.emissiveIntensity" as const
          }
        ]
        : [
          {
            ...numberField("motion.opacity", "Target opacity", motion.opacity ?? 0.35, { disabled: locked, min: 0, max: 1, step: 0.05 }),
            id: "motion.opacity" as const
          }
        ];
    return [
      kindField,
      propertyField,
      ...propertyFields,
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "path") {
    return [
      kindField,
      {
        ...selectField(
          "motion.pathTimingMode",
          "Timing mode",
          motion.timingMode,
          NODE_MOTION_PATH_TIMING_MODES.map(motionPathTimingModeOption),
          locked
        ),
        id: "motion.pathTimingMode" as const
      },
      motion.timingMode === "speed"
        ? { ...numberField("motion.pathSpeed", "Speed (units/s)", motion.speed, { disabled: locked, min: 0.1, step: 0.1 }), id: "motion.pathSpeed" as const }
        : buildBoundedDurationField(motion.durationSeconds, locked),
      { ...numberField("motion.startProgress", "Start progress (%)", roundPercent(motion.startProgress * 100), { disabled: locked, min: 0, max: 100, step: 1 }), id: "motion.startProgress" as const },
      { ...numberField("motion.endProgress", "End progress (%)", roundPercent(motion.endProgress * 100), { disabled: locked, min: 0, max: 100, step: 1 }), id: "motion.endProgress" as const },
      { ...checkboxField("motion.orientToPath", "Orient along path", motion.orientToPath, locked), id: "motion.orientToPath" as const },
      ...(motion.orientToPath
        ? [{
          ...selectField(
            "motion.forwardAxis",
            "Forward axis",
            motion.forwardAxis ?? "+z",
            NODE_MOTION_PATH_FORWARD_AXES.map(motionPathForwardAxisOption),
            locked
          ),
          id: "motion.forwardAxis" as const
        }]
        : []),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "scale") {
    return [
      kindField,
      { ...numberField("motion.fromScale", "Start scale", motion.fromScale, { disabled: locked, min: 0, step: 0.1 }), id: "motion.fromScale" as const },
      { ...numberField("motion.toScale", "Target scale", motion.toScale, { disabled: locked, min: 0, step: 0.1 }), id: "motion.toScale" as const },
      { ...selectField("motion.scaleOrigin", "Scale origin", motion.origin, NODE_MOTION_SCALE_ORIGINS.map(motionScaleOriginOption), locked), id: "motion.scaleOrigin" as const },
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "glb-clip") {
    const clips = getAvailableGlbAnimationClips(options?.snapshot, options?.nodeId, options?.runtime, options?.glbClips);
    const resolvedClip = resolveGlbAnimationClip(clips, motion);
    const playback = resolveNodeMotionPlayback(motion);
    const clipValue = resolvedClip
      ? resolvedClip.id
      : (motion.clipName !== undefined || motion.clipIndex !== undefined)
        ? `missing:${formatGlbClipRef(motion)}`
        : "";
    const clipOptions = buildGlbClipOptions(clips, motion, resolvedClip, clipValue);
    return [
      kindField,
      {
        ...selectField("motion.clip", "Animation clip", clipValue, clipOptions, locked),
        id: "motion.clip" as const
      },
      {
        ...numberField("motion.clipSpeed", "Playback speed", motion.speed, { disabled: locked, min: 0.1, step: 0.1 }),
        id: "motion.clipSpeed" as const
      },
      {
        ...selectField("motion.playbackMode", "Playback", playback.mode, NODE_MOTION_PLAYBACK_MODES.map(motionPlaybackModeOption), locked),
        id: "motion.playbackMode" as const
      },
      ...(playback.mode === "loop" || playback.mode === "ping-pong"
        ? [{
          ...numberField("motion.repetitions", "Loop count (0 = infinite)", motion.repetitions ?? 0, { disabled: locked, min: 0, step: 1 }),
          id: "motion.repetitions" as const
        }]
        : []),
      {
        ...numberField("motion.delay", "Start delay (s)", playback.delaySeconds, { disabled: locked, min: 0, step: 0.1 }),
        id: "motion.delay" as const
      },
      ...(playback.mode === "once" || motion.repetitions !== undefined
        ? [{
          ...selectField("motion.endBehavior", "End behavior", playback.endBehavior, NODE_MOTION_END_BEHAVIORS.map(motionEndBehaviorOption), locked),
          id: "motion.endBehavior" as const
        }]
        : []),
      ...triggerFields
    ];
  }
  if (motion.kind === "explode") {
    return [
      kindField,
      {
        ...selectField(
          "motion.explodeAction",
          "Action",
          resolveNodeMotionExplodeAction(motion),
          NODE_MOTION_EXPLODE_ACTIONS.map(motionExplodeActionOption),
          locked
        ),
        id: "motion.explodeAction" as const
      },
      buildBoundedDurationField(motion.durationSeconds, locked),
      {
        ...numberField("motion.stagger", "Part stagger (s)", motion.staggerSeconds, { disabled: locked, min: 0, step: 0.05 }),
        id: "motion.stagger" as const
      },
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (isTargetConstraintMotion(motion)) {
    const targetField = {
      ...selectField(
        "motion.targetNode",
        "Target object",
        motion.targetNodeId ?? "",
        buildFollowTargetOptions(options?.snapshot, options?.nodeId, motion.targetNodeId ?? ""),
        locked
      ),
      id: "motion.targetNode" as const
    };
    const dampingField = {
      ...numberField("motion.damping", "Damping (s)", motion.damping, { disabled: locked, min: 0, step: 0.05 }),
      id: "motion.damping" as const
    };
    if (motion.kind === "follow") {
      return [
        kindField,
        targetField,
        {
          ...selectField("motion.followAxes", "Follow axes", motion.axes, NODE_MOTION_FOLLOW_AXES.map(motionFollowAxesOption), locked),
          id: "motion.followAxes" as const
        },
        ...(motion.axes.includes("x")
          ? [{ ...numberField("motion.offsetX", "Offset X", motion.offset[0], { disabled: locked, step: 0.1 }), id: "motion.offsetX" as const }]
          : []),
        ...(motion.axes.includes("y")
          ? [{ ...numberField("motion.offsetY", "Offset Y", motion.offset[1], { disabled: locked, step: 0.1 }), id: "motion.offsetY" as const }]
          : []),
        ...(motion.axes.includes("z")
          ? [{ ...numberField("motion.offsetZ", "Offset Z", motion.offset[2], { disabled: locked, step: 0.1 }), id: "motion.offsetZ" as const }]
          : []),
        dampingField,
        ...triggerFields
      ];
    }
    const compatibleForwardAxes = getCompatibleLookAtForwardAxes(motion.axis);
    const currentForwardAxis = motion.forwardAxis ?? "+z";
    const forwardAxisOptions = compatibleForwardAxes.includes(currentForwardAxis)
      ? compatibleForwardAxes
      : [...compatibleForwardAxes, currentForwardAxis];
    return [
      kindField,
      targetField,
      {
        ...selectField("motion.lookAtAxis", "Rotation axis", motion.axis, NODE_MOTION_LOOK_AT_AXES.map(motionLookAtAxisOption), locked),
        id: "motion.lookAtAxis" as const
      },
      {
        ...selectField(
          "motion.forwardAxis",
          "Forward axis",
          currentForwardAxis,
          forwardAxisOptions.map(motionPathForwardAxisOption),
          locked
        ),
        labelDescriptor: createDisplayMessageDescriptor({
          namespace: "inspector",
          path: "field.motion.lookAtForwardAxis",
          field: "label",
          fallback: "Forward axis",
          values: { fieldId: "motion.lookAtForwardAxis" }
        }),
        id: "motion.forwardAxis" as const
      },
      dampingField,
      ...triggerFields
    ];
  }
  if (motion.kind === "uv-motion") {
    const isPreset = motion.source === "preset";
    const availableSlots = options?.snapshot && options.nodeId
      ? getNodeAvailableMaterialSlots(options.snapshot, options.nodeId)
      : [];
    const currentSlotKey = motion.materialSlotKey ?? "";
    const showMaterialSlot = availableSlots.length > 0 || currentSlotKey !== "";
    return [
      kindField,
      {
        ...selectField(
          "motion.uvSource",
          "Pattern source",
          motion.source,
          NODE_MOTION_UV_SOURCES.map(motionUvSourceOption),
          locked
        ),
        id: "motion.uvSource" as const
      },
      ...(showMaterialSlot
        ? [{
          ...selectField(
            "motion.uvMaterialSlot",
            "Target scope",
            currentSlotKey,
            buildUvMaterialSlotOptions(options?.snapshot, availableSlots, currentSlotKey),
            locked
          ),
          id: "motion.uvMaterialSlot" as const
        }]
        : []),
      ...(isPreset
        ? [{
          ...selectField(
            "motion.uvPreset",
            "Pattern preset",
            motion.preset,
            NODE_MOTION_UV_PRESETS.map(motionUvPresetOption),
            locked
          ),
          id: "motion.uvPreset" as const
        }]
        : [{
          ...selectField(
            "motion.uvTextureSlot",
            "Texture slot",
            resolveNodeMotionUvTextureSlot(motion),
            NODE_MOTION_UV_TEXTURE_SLOTS.map(motionUvTextureSlotOption),
            locked
          ),
          id: "motion.uvTextureSlot" as const
        }]),
      {
        ...selectField(
          "motion.uvAxis",
          "Flow axis",
          motion.axis,
          NODE_MOTION_UV_AXES.map(motionUvAxisOption),
          locked
        ),
        id: "motion.uvAxis" as const
      },
      {
        ...selectField(
          "motion.uvDirection",
          "Flow direction",
          motion.direction,
          NODE_MOTION_UV_DIRECTIONS.map(motionUvDirectionOption),
          locked
        ),
        id: "motion.uvDirection" as const
      },
      {
        ...numberField("motion.uvSpeed", "Flow speed (cycles/s)", motion.speed, {
          disabled: locked,
          min: 0,
          step: 0.1
        }),
        id: "motion.uvSpeed" as const
      },
      {
        ...numberField("motion.uvRepeatAlong", "Repeat along flow", motion.repeatAlong, {
          disabled: locked,
          min: 0.1,
          step: 0.5
        }),
        id: "motion.uvRepeatAlong" as const
      },
      {
        ...numberField("motion.uvRepeatAcross", "Repeat across flow", motion.repeatAcross, {
          disabled: locked,
          min: 0.1,
          step: 0.5
        }),
        id: "motion.uvRepeatAcross" as const
      },
      ...(isPreset
        ? [
          { ...colorField("motion.uvColor", "Pattern color", motion.color, locked), id: "motion.uvColor" as const },
          {
            ...numberField("motion.uvOpacity", "Opacity", motion.opacity, {
              disabled: locked,
              min: 0,
              max: 1,
              step: 0.05
            }),
            id: "motion.uvOpacity" as const
          }
        ]
        : []),
      {
        ...selectField(
          "motion.uvAction",
          "Playback action",
          resolveNodeMotionUvAction(motion),
          NODE_MOTION_UV_ACTIONS.map(motionUvActionOption),
          locked
        ),
        id: "motion.uvAction" as const
      },
      ...triggerFields
    ];
  }
  return [
    kindField,
    { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
    { ...numberField("motion.speed", "Speed (°/s)", motion.degreesPerSecond, { disabled: locked, step: 1 }), id: "motion.speed" as const },
    ...triggerFields
  ];
}

export function updateNodeMotionField(
  motion: NodeMotion,
  field: NodeMotionFieldId,
  input: string,
  options?: BuildNodeMotionFieldsOptions
): NodeMotion | null {
  if (field === "motion.kind") {
    if (!isNodeMotionKind(input)) return null;
    if (input === motion.kind) return motion;
    const next = createNodeMotionForNode(input, options?.snapshot, options?.nodeId, options);
    return motion.id !== undefined ? { ...next, id: motion.id } : next;
  }
  if (motion.kind === "data-mapping") {
    return updateDataMappingField(motion, field, input, options);
  }
  if (field === "motion.trigger") {
    if (!isNodeMotionTriggerKind(input)) return null;
    const current = resolveNodeMotionTrigger(motion);
    if (input === "scene-load") {
      return current.kind === "scene-load" && motion.trigger?.kind === "scene-load"
        ? motion
        : { ...motion, trigger: { kind: "scene-load" } };
    }
    if (input === "data-condition") {
      if (current.kind === "data-condition" && motion.trigger?.kind === "data-condition") return motion;
      const trigger = createDefaultDataConditionTrigger(options?.snapshot, options?.nodeId, options?.dataService);
      return { ...motion, trigger };
    }
    return current.kind === "click"
      ? motion
      : { ...motion, trigger: { kind: "click" } };
  }
  if (field === "motion.triggerTarget") {
    const current = resolveNodeMotionTrigger(motion);
    if (current.kind !== "click") return null;
    if (input === "" || (options?.nodeId && input === options.nodeId)) {
      if (current.targetNodeId === undefined) return motion;
      return { ...motion, trigger: { kind: "click" } };
    }
    if (input.trim().length === 0) return null;
    return current.targetNodeId === input
      ? motion
      : { ...motion, trigger: { kind: "click", targetNodeId: input } };
  }
  if (
    field === "motion.dataSourceNode" ||
    field === "motion.dataProperty" ||
    field === "motion.dataOperator" ||
    field === "motion.dataValue" ||
    field === "motion.dataMax"
  ) {
    const current = resolveNodeMotionTrigger(motion);
    if (current.kind !== "data-condition") return null;
    const nextTrigger = updateDataConditionTriggerField(current, field, input, options);
    return nextTrigger ? { ...motion, trigger: nextTrigger } : null;
  }
  if (supportsNodeMotionPlayback(motion)) {
    if (field === "motion.easing") {
      return isNodeMotionEasing(input) ? { ...motion, easing: input } : null;
    }
    if (field === "motion.playbackMode") {
      return isNodeMotionPlaybackMode(input) ? patchNodeMotionPlayback(motion, { mode: input }) : null;
    }
    if (field === "motion.endBehavior") {
      return isNodeMotionEndBehavior(input) ? patchNodeMotionPlayback(motion, { endBehavior: input }) : null;
    }
    if (field === "motion.delay") {
      if (input.trim() === "") return null;
      const delaySeconds = Number(input);
      return isNodeMotionDelay(delaySeconds) ? patchNodeMotionPlayback(motion, { delaySeconds }) : null;
    }
  }
  if (motion.kind === "scan-light") {
    if (field === "motion.axis") {
      return isNodeMotionAxis(input) ? { ...motion, axis: input } : null;
    }
    if (field === "motion.scanDirection") {
      return isNodeMotionScanDirection(input) ? { ...motion, direction: input } : null;
    }
    if (field === "motion.color") {
      const color = input.trim().toLowerCase();
      return isColorString(color) ? { ...motion, color } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.bandLength") {
      const normalized = value / 100;
      return isNodeMotionScanBandLength(normalized) ? { ...motion, bandLength: normalized } : null;
    }
    if (field === "motion.scanSpeed") {
      return isNodeMotionScanSpeed(value) ? { ...motion, speed: value } : null;
    }
    return null;
  }
  if (motion.kind === "flow-indicator") {
    if (field === "motion.flowShape") {
      return isNodeMotionFlowShape(input) ? { ...motion, shape: input } : null;
    }
    if (field === "motion.axis") {
      return isNodeMotionAxis(input) ? { ...motion, axis: input } : null;
    }
    if (field === "motion.flowDirection") {
      return isNodeMotionFlowDirection(input) ? { ...motion, direction: input } : null;
    }
    if (field === "motion.color") {
      const color = input.trim().toLowerCase();
      return isColorString(color) ? { ...motion, color } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.flowSpeed") {
      return isNodeMotionFlowSpeed(value) ? { ...motion, speed: value } : null;
    }
    return null;
  }
  if (motion.kind === "particle") {
    if (field === "motion.particlePreset") {
      if (!isNodeMotionParticlePreset(input)) return null;
      if (input === motion.preset) return motion;
      const prevDefaults = createDefaultParticleMotion(motion.preset);
      const nextDefaults = createDefaultParticleMotion(input);
      const matchesPrevDir =
        motion.direction[0] === prevDefaults.direction[0] &&
        motion.direction[1] === prevDefaults.direction[1] &&
        motion.direction[2] === prevDefaults.direction[2];
      return {
        ...motion,
        preset: input,
        color: motion.color === prevDefaults.color ? nextDefaults.color : motion.color,
        direction: matchesPrevDir
          ? [nextDefaults.direction[0], nextDefaults.direction[1], nextDefaults.direction[2]]
          : [motion.direction[0], motion.direction[1], motion.direction[2]]
      };
    }
    if (field === "motion.particleAction") {
      if (!isNodeMotionParticleAction(input)) return null;
      if (input === "toggle") {
        const { action: _removed, ...rest } = motion;
        return rest;
      }
      return { ...motion, action: input };
    }
    if (field === "motion.color") {
      const color = input.trim().toLowerCase();
      return isColorString(color) ? { ...motion, color } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.emissionRange") {
      return isNodeMotionParticleEmissionRange(value) ? { ...motion, emissionRange: value } : null;
    }
    if (field === "motion.particleCount") {
      return isNodeMotionParticleCount(value) ? { ...motion, count: value } : null;
    }
    if (field === "motion.particleLifetime") {
      return isNodeMotionParticleLifetime(value) ? { ...motion, lifetimeSeconds: value } : null;
    }
    if (field === "motion.particleSpeed") {
      return isNodeMotionParticleSpeed(value) ? { ...motion, speed: value } : null;
    }
    if (field === "motion.directionX" || field === "motion.directionY" || field === "motion.directionZ") {
      if (!isFiniteNumber(value)) return null;
      const axisIndex = field === "motion.directionX" ? 0 : field === "motion.directionY" ? 1 : 2;
      const nextDirection: ParticleDirection = [
        axisIndex === 0 ? value : motion.direction[0],
        axisIndex === 1 ? value : motion.direction[1],
        axisIndex === 2 ? value : motion.direction[2]
      ];
      return isParticleDirection(nextDirection) ? { ...motion, direction: nextDirection } : null;
    }
    return null;
  }
  if (motion.kind === "camera-transition") {
    if (field === "motion.cameraView") {
      const trimmed = input.trim();
      if (trimmed === "") {
        if (motion.cameraViewId === undefined) return motion;
        const next: CameraTransitionMotion = { ...motion };
        delete next.cameraViewId;
        return next;
      }
      return motion.cameraViewId === trimmed ? motion : { ...motion, cameraViewId: trimmed };
    }
    if (field === "motion.easing") {
      return isNodeMotionEasing(input) ? { ...motion, easing: input } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.duration") {
      return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    }
    if (field === "motion.delay") {
      if (!isNodeMotionDelay(value)) return null;
      if (value === 0) {
        if (motion.delaySeconds === undefined) return motion;
        const next: CameraTransitionMotion = { ...motion };
        delete next.delaySeconds;
        return next;
      }
      return motion.delaySeconds === value ? motion : { ...motion, delaySeconds: value };
    }
    return null;
  }
  if (motion.kind === "material-transition") {
    if (field === "motion.materialProperty") {
      if (!isNodeMotionMaterialProperty(input)) return null;
      if (input === motion.property) return motion;
      const defaults = createDefaultMaterialTransitionMotion(input);
      return {
        ...defaults,
        ...(motion.id !== undefined ? { id: motion.id } : {}),
        durationSeconds: motion.durationSeconds,
        easing: motion.easing,
        ...(motion.playback ? { playback: { ...motion.playback } } : {}),
        ...(motion.trigger ? { trigger: { ...motion.trigger } } : {})
      };
    }
    if (field === "motion.color") {
      if (motion.property !== "color" && motion.property !== "highlight") return null;
      const color = input.trim().toLowerCase();
      return isColorString(color) ? { ...motion, color } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.emissiveIntensity") {
      return motion.property === "highlight" && isNodeMotionEmissiveIntensity(value)
        ? { ...motion, emissiveIntensity: value }
        : null;
    }
    if (field === "motion.opacity") {
      return motion.property === "opacity" && isNodeMotionOpacity(value)
        ? { ...motion, opacity: value }
        : null;
    }
    if (field === "motion.duration") {
      return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    }
    return null;
  }
  if (motion.kind === "path") {
    if (field === "motion.pathTimingMode") {
      return isNodeMotionPathTimingMode(input) ? { ...motion, timingMode: input } : null;
    }
    if (field === "motion.orientToPath") {
      return { ...motion, orientToPath: input === "true" };
    }
    if (field === "motion.forwardAxis") {
      return isNodeMotionPathForwardAxis(input) ? { ...motion, forwardAxis: input } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.duration") {
      return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    }
    if (field === "motion.pathSpeed") {
      return isNodeMotionPathSpeed(value) ? { ...motion, speed: value } : null;
    }
    if (field === "motion.startProgress") {
      const normalized = value / 100;
      return isNodeMotionPathProgress(normalized) ? { ...motion, startProgress: normalized } : null;
    }
    if (field === "motion.endProgress") {
      const normalized = value / 100;
      return isNodeMotionPathProgress(normalized) ? { ...motion, endProgress: normalized } : null;
    }
    return null;
  }
  if (motion.kind === "scale") {
    if (field === "motion.scaleOrigin") {
      return isNodeMotionScaleOrigin(input) ? { ...motion, origin: input } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.fromScale") {
      return isNodeMotionScaleFactor(value) ? { ...motion, fromScale: value } : null;
    }
    if (field === "motion.toScale") {
      return isNodeMotionScaleFactor(value) ? { ...motion, toScale: value } : null;
    }
    if (field === "motion.duration") {
      return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    }
    return null;
  }
  if (motion.kind === "glb-clip") {
    if (field === "motion.clip") {
      if (input === "") {
        const next: GlbClipMotion = { ...motion };
        delete next.clipName;
        delete next.clipIndex;
        return next;
      }
      const clips = getAvailableGlbAnimationClips(options?.snapshot, options?.nodeId, options?.runtime, options?.glbClips);
      const matched = clips.find((clip) => clip.id === input);
      if (matched) {
        const next: GlbClipMotion = { ...motion, clipIndex: matched.index };
        if (matched.name) next.clipName = matched.name;
        else delete next.clipName;
        return next;
      }
      const indexMatch = /^animations\/(\d+)$/.exec(input);
      if (indexMatch) {
        const next: GlbClipMotion = { ...motion, clipIndex: Number(indexMatch[1]) };
        delete next.clipName;
        return next;
      }
      return null;
    }
    if (field === "motion.playbackMode") {
      if (!isNodeMotionPlaybackMode(input)) return null;
      const next = patchNodeMotionPlayback(motion, { mode: input });
      if (input === "once") {
        const stripped: GlbClipMotion = { ...next };
        delete stripped.repetitions;
        return stripped;
      }
      return next;
    }
    if (field === "motion.endBehavior") {
      return isNodeMotionEndBehavior(input) ? patchNodeMotionPlayback(motion, { endBehavior: input }) : null;
    }
    if (field === "motion.delay") {
      if (input.trim() === "") return null;
      const delaySeconds = Number(input);
      return isNodeMotionDelay(delaySeconds) ? patchNodeMotionPlayback(motion, { delaySeconds }) : null;
    }
    if (field === "motion.clipSpeed") {
      if (input.trim() === "") return null;
      const speed = Number(input);
      return isNodeMotionClipSpeed(speed) ? { ...motion, speed } : null;
    }
    if (field === "motion.repetitions") {
      const playback = resolveNodeMotionPlayback(motion);
      if (playback.mode === "once" || input.trim() === "") return null;
      const count = Number(input);
      if (count === 0) {
        if (motion.repetitions === undefined) return motion;
        const next: GlbClipMotion = { ...motion };
        delete next.repetitions;
        return next;
      }
      return isNodeMotionClipRepetitions(count) ? { ...motion, repetitions: count } : null;
    }
    return null;
  }
  if (motion.kind === "explode") {
    if (field === "motion.explodeAction") {
      return isNodeMotionExplodeAction(input) ? { ...motion, action: input } : null;
    }
    if (field === "motion.easing") {
      return isNodeMotionEasing(input) ? { ...motion, easing: input } : null;
    }
    if (field === "motion.playbackMode") {
      return isNodeMotionPlaybackMode(input) ? patchNodeMotionPlayback(motion, { mode: input }) : null;
    }
    if (field === "motion.endBehavior") {
      return isNodeMotionEndBehavior(input) ? patchNodeMotionPlayback(motion, { endBehavior: input }) : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.delay") {
      return isNodeMotionDelay(value) ? patchNodeMotionPlayback(motion, { delaySeconds: value }) : null;
    }
    if (field === "motion.duration") {
      return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    }
    if (field === "motion.stagger") {
      return isNodeMotionExplodeStagger(value) ? { ...motion, staggerSeconds: value } : null;
    }
    return null;
  }
  if (isTargetConstraintMotion(motion)) {
    if (field === "motion.targetNode") {
      const trimmed = input.trim();
      if (trimmed === "") {
        if (motion.targetNodeId === undefined) return motion;
        const next: FollowMotion | LookAtMotion = { ...motion };
        delete next.targetNodeId;
        return next;
      }
      if (options?.nodeId && trimmed === options.nodeId) return null;
      return motion.targetNodeId === trimmed ? motion : { ...motion, targetNodeId: trimmed };
    }
    if (field === "motion.damping") {
      if (input.trim() === "") return null;
      const value = Number(input);
      return isNodeMotionDamping(value) ? { ...motion, damping: value } : null;
    }
    if (motion.kind === "follow") {
      if (field === "motion.followAxes") {
        return isNodeMotionFollowAxes(input) ? { ...motion, axes: input } : null;
      }
      if (input.trim() === "") return null;
      const value = Number(input);
      if (field === "motion.offsetX" || field === "motion.offsetY" || field === "motion.offsetZ") {
        if (!isFiniteNumber(value)) return null;
        const offset: [number, number, number] = [motion.offset[0], motion.offset[1], motion.offset[2]];
        offset[field === "motion.offsetX" ? 0 : field === "motion.offsetY" ? 1 : 2] = value;
        return { ...motion, offset };
      }
      return null;
    }
    if (field === "motion.lookAtAxis") {
      if (!isNodeMotionLookAtAxis(input)) return null;
      const currentForwardAxis = motion.forwardAxis ?? "+z";
      const nextForwardAxis = isCompatibleLookAtForwardAxis(input, currentForwardAxis)
        ? motion.forwardAxis
        : getCompatibleLookAtForwardAxes(input)[0];
      return {
        ...motion,
        axis: input,
        ...(nextForwardAxis !== undefined ? { forwardAxis: nextForwardAxis } : {})
      };
    }
    if (field === "motion.forwardAxis") {
      return isNodeMotionPathForwardAxis(input) && isCompatibleLookAtForwardAxis(motion.axis, input)
        ? { ...motion, forwardAxis: input }
        : null;
    }
    return null;
  }
  if (motion.kind === "uv-motion") {
    if (field === "motion.uvSource") {
      if (!isNodeMotionUvSource(input)) return null;
      if (input === motion.source) return motion;
      const prevDefaults = createDefaultUvMotion(motion.source);
      const nextDefaults = createDefaultUvMotion(input);
      const nextRepeatAlong = motion.repeatAlong === prevDefaults.repeatAlong
        ? nextDefaults.repeatAlong
        : motion.repeatAlong;
      const nextRepeatAcross = motion.repeatAcross === prevDefaults.repeatAcross
        ? nextDefaults.repeatAcross
        : motion.repeatAcross;
      if (input === "texture") {
        return {
          ...motion,
          source: "texture",
          textureSlot: resolveNodeMotionUvTextureSlot(motion),
          repeatAlong: nextRepeatAlong,
          repeatAcross: nextRepeatAcross
        };
      }
      const next: UvMotion = {
        ...motion,
        source: "preset",
        repeatAlong: nextRepeatAlong,
        repeatAcross: nextRepeatAcross
      };
      delete next.textureSlot;
      return next;
    }
    if (field === "motion.uvMaterialSlot") {
      const trimmed = input.trim();
      if (trimmed === "") {
        if (motion.materialSlotKey === undefined) return motion;
        const next: UvMotion = { ...motion };
        delete next.materialSlotKey;
        return next;
      }
      return motion.materialSlotKey === trimmed ? motion : { ...motion, materialSlotKey: trimmed };
    }
    if (field === "motion.uvPreset") {
      return motion.source === "preset" && isNodeMotionUvPreset(input)
        ? { ...motion, preset: input }
        : null;
    }
    if (field === "motion.uvTextureSlot") {
      return motion.source === "texture" && isNodeMotionUvTextureSlot(input)
        ? { ...motion, textureSlot: input }
        : null;
    }
    if (field === "motion.uvAxis") {
      return isNodeMotionUvAxis(input) ? { ...motion, axis: input } : null;
    }
    if (field === "motion.uvDirection") {
      return isNodeMotionUvDirection(input) ? { ...motion, direction: input } : null;
    }
    if (field === "motion.uvAction") {
      return isNodeMotionUvAction(input) ? { ...motion, action: input } : null;
    }
    if (field === "motion.uvColor") {
      if (motion.source !== "preset") return null;
      const color = input.trim().toLowerCase();
      return isColorString(color) ? { ...motion, color } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.uvSpeed") {
      return isNodeMotionUvSpeed(value) ? { ...motion, speed: value } : null;
    }
    if (field === "motion.uvRepeatAlong") {
      return isNodeMotionUvRepeat(value) ? { ...motion, repeatAlong: value } : null;
    }
    if (field === "motion.uvRepeatAcross") {
      return isNodeMotionUvRepeat(value) ? { ...motion, repeatAcross: value } : null;
    }
    if (field === "motion.uvOpacity") {
      return motion.source === "preset" && isNodeMotionOpacity(value)
        ? { ...motion, opacity: value }
        : null;
    }
    return null;
  }
  if (field === "motion.axis" || field === "motion.parentAxis") {
    return isNodeMotionAxis(input) ? { ...motion, axis: input } : null;
  }
  if (input.trim() === "") return null;
  const value = Number(input);
  if (motion.kind === "continuous-spin") {
    return field === "motion.speed" && isNodeMotionSpeed(value) ? { ...motion, degreesPerSecond: value } : null;
  }
  if (motion.kind === "fixed-rotation") {
    if (field === "motion.degrees") return isNodeMotionDegrees(value) ? { ...motion, degrees: value } : null;
    if (field === "motion.duration") return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    return null;
  }
  if (motion.kind === "one-way-translation") {
    if (field === "motion.distance") return isNodeMotionOneWayDistance(value) ? { ...motion, distance: value } : null;
    if (field === "motion.duration") return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    return null;
  }
  if (field === "motion.distance") {
    return isNodeMotionDistance(value) ? { ...motion, distance: value } : null;
  }
  if (field === "motion.duration") {
    return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
  }
  return null;
}

export function updatePathMotionWaypoint(
  motion: PathMotion,
  waypointIndex: number,
  axisIndex: 0 | 1 | 2,
  input: string
): PathMotion | null {
  if (waypointIndex < 0 || waypointIndex >= motion.waypoints.length || input.trim() === "") {
    return null;
  }
  const value = Number(input);
  if (!isFiniteNumber(value)) return null;
  const waypoints: PathWaypoint[] = motion.waypoints.map(([x, y, z], index) => {
    if (index !== waypointIndex) return [x, y, z];
    const updated: PathWaypoint = [x, y, z];
    updated[axisIndex] = value;
    return updated;
  });
  return { ...motion, waypoints };
}

export function addPathMotionWaypoint(motion: PathMotion, point?: PathWaypoint): PathMotion {
  const waypoints: PathWaypoint[] = motion.waypoints.map(([x, y, z]) => [x, y, z]);
  if (point) {
    waypoints.push([point[0], point[1], point[2]]);
    return { ...motion, waypoints };
  }
  const last = waypoints[waypoints.length - 1] ?? [0, 0, 0];
  const prev = waypoints[waypoints.length - 2];
  const dx = prev ? last[0] - prev[0] : 2;
  const dy = prev ? last[1] - prev[1] : 0;
  const dz = prev ? last[2] - prev[2] : 0;
  const len = Math.hypot(dx, dy, dz);
  const step: PathWaypoint = len > 1e-6
    ? [last[0] + (dx / len) * 2, last[1] + (dy / len) * 2, last[2] + (dz / len) * 2]
    : [last[0] + 2, last[1], last[2]];
  waypoints.push([
    Math.round(step[0] * 1000) / 1000,
    Math.round(step[1] * 1000) / 1000,
    Math.round(step[2] * 1000) / 1000
  ]);
  return { ...motion, waypoints };
}

export function removePathMotionWaypoint(motion: PathMotion, waypointIndex: number): PathMotion | null {
  if (motion.waypoints.length <= 2 || waypointIndex < 0 || waypointIndex >= motion.waypoints.length) {
    return null;
  }
  return {
    ...motion,
    waypoints: motion.waypoints
      .filter((_, index) => index !== waypointIndex)
      .map(([x, y, z]) => [x, y, z] as PathWaypoint)
  };
}

function cloneExplodeMotionParts(parts: readonly ExplodeMotionPart[]): ExplodeMotionPart[] {
  return parts.map((part) => ({
    nodeId: part.nodeId,
    direction: [part.direction[0], part.direction[1], part.direction[2]],
    distance: part.distance
  }));
}

export function addExplodeMotionPart(
  motion: ExplodeMotion,
  snapshot: SceneSnapshot,
  nodeId: string,
  runtime?: EditorRuntime | null
): ExplodeMotion | null {
  const used = new Set(motion.parts.map((part) => part.nodeId));
  const nextCandidate = getExplodePartCandidates(snapshot, nodeId, runtime)
    .find((candidate) => !used.has(candidate.value));
  if (!nextCandidate) return null;
  const dir = DEFAULT_EXPLODE_PART_DIRECTIONS[motion.parts.length % DEFAULT_EXPLODE_PART_DIRECTIONS.length]!;
  return {
    ...motion,
    parts: [
      ...cloneExplodeMotionParts(motion.parts),
      {
        nodeId: nextCandidate.value,
        direction: [dir[0], dir[1], dir[2]],
        distance: 1
      }
    ]
  };
}

export function updateExplodeMotionPartNode(
  motion: ExplodeMotion,
  partIndex: number,
  nextNodeId: string
): ExplodeMotion | null {
  if (partIndex < 0 || partIndex >= motion.parts.length) return null;
  const trimmed = nextNodeId.trim();
  if (trimmed.length === 0) return null;
  if (motion.parts.some((part, index) => index !== partIndex && part.nodeId === trimmed)) {
    return null;
  }
  const parts = cloneExplodeMotionParts(motion.parts);
  parts[partIndex]!.nodeId = trimmed;
  return { ...motion, parts };
}

export function updateExplodeMotionPartDirection(
  motion: ExplodeMotion,
  partIndex: number,
  axisIndex: 0 | 1 | 2,
  input: string
): ExplodeMotion | null {
  if (partIndex < 0 || partIndex >= motion.parts.length || input.trim() === "") return null;
  const value = Number(input);
  if (!isFiniteNumber(value)) return null;
  const parts = cloneExplodeMotionParts(motion.parts);
  parts[partIndex]!.direction[axisIndex] = value;
  if (!isExplodeDirection(parts[partIndex]!.direction)) return null;
  return { ...motion, parts };
}

export function updateExplodeMotionPartDistance(
  motion: ExplodeMotion,
  partIndex: number,
  input: string
): ExplodeMotion | null {
  if (partIndex < 0 || partIndex >= motion.parts.length || input.trim() === "") return null;
  const value = Number(input);
  if (!isNodeMotionExplodeDistance(value)) return null;
  const parts = cloneExplodeMotionParts(motion.parts);
  parts[partIndex]!.distance = value;
  return { ...motion, parts };
}

export function removeExplodeMotionPart(
  motion: ExplodeMotion,
  partIndex: number
): ExplodeMotion | null {
  if (partIndex < 0 || partIndex >= motion.parts.length) return null;
  return {
    ...motion,
    parts: cloneExplodeMotionParts(motion.parts.filter((_, index) => index !== partIndex))
  };
}

function cloneFlowColorRules(rules: readonly NodeMotionColorRule[] | undefined): NodeMotionColorRule[] {
  return (rules ?? []).map((rule) => ({
    operator: rule.operator,
    value: rule.value,
    ...(rule.max !== undefined ? { max: rule.max } : {}),
    color: rule.color
  }));
}

export function getFlowColorRuleOperators(
  snapshot?: SceneSnapshot,
  nodeId?: string,
  motion?: FlowColorDataMappingMotion,
  options?: { dataService?: EditorDataService | null }
): readonly NodeMotionDataOperator[] {
  const property = motion ? resolveBoundProperty(snapshot, nodeId, motion.sourceNodeId, motion.propertyKey, options?.dataService) : null;
  return property && property.type !== "number" ? (["eq", "ne"] as const) : NODE_MOTION_DATA_OPERATORS;
}

export function getFlowColorRuleValueKind(
  rule: NodeMotionColorRule,
  snapshot?: SceneSnapshot,
  nodeId?: string,
  motion?: FlowColorDataMappingMotion,
  options?: { dataService?: EditorDataService | null }
): "number" | "boolean" | "string" {
  const property = motion ? resolveBoundProperty(snapshot, nodeId, motion.sourceNodeId, motion.propertyKey, options?.dataService) : null;
  if (property?.type === "boolean" || (property === null && typeof rule.value === "boolean")) {
    return "boolean";
  }
  if (isNumericOnlyDataOperator(rule.operator) || property?.type === "number" || (property === null && typeof rule.value === "number")) {
    return "number";
  }
  return "string";
}

export function getFlowColorRuleValueOptions(
  rule: NodeMotionColorRule,
  snapshot?: SceneSnapshot,
  nodeId?: string,
  motion?: FlowColorDataMappingMotion,
  options?: { dataService?: EditorDataService | null }
): { value: string; label: string }[] | null {
  const property = motion ? resolveBoundProperty(snapshot, nodeId, motion.sourceNodeId, motion.propertyKey, options?.dataService) : null;
  if (!property || property.enumEntries.length === 0) return null;
  if (rule.operator !== "eq" && rule.operator !== "ne") return null;
  return buildEnumValueOptions(property.enumEntries, String(rule.value));
}

export function addFlowColorMappingRule(
  motion: FlowColorDataMappingMotion,
  snapshot?: SceneSnapshot,
  nodeId?: string,
  options?: { dataService?: EditorDataService | null }
): FlowColorDataMappingMotion {
  const property = resolveBoundProperty(snapshot, nodeId, motion.sourceNodeId, motion.propertyKey, options?.dataService);
  const firstEnum = property?.enumEntries[0];
  const defaultRule: NodeMotionColorRule = firstEnum !== undefined
    ? { operator: "eq", value: firstEnum.value, color: "#ef4444" }
    : property?.type === "boolean"
      ? { operator: "eq", value: true, color: "#ef4444" }
      : property?.type === "string"
        ? { operator: "eq", value: "", color: "#ef4444" }
        : { operator: "gte", value: 50, color: "#ef4444" };
  return {
    ...motion,
    colorRules: [...cloneFlowColorRules(motion.colorRules), defaultRule]
  };
}

export function updateFlowColorMappingRuleField(
  motion: FlowColorDataMappingMotion,
  ruleIndex: number,
  field: "operator" | "value" | "max" | "color",
  input: string,
  options?: { snapshot?: SceneSnapshot; nodeId?: string; dataService?: EditorDataService | null }
): FlowColorDataMappingMotion | null {
  const rules = cloneFlowColorRules(motion.colorRules);
  const current = rules[ruleIndex];
  if (!current) return null;
  if (field === "color") {
    const color = input.trim().toLowerCase();
    if (!isColorString(color)) return null;
    rules[ruleIndex] = { ...current, color };
    return { ...motion, colorRules: rules };
  }
  if (field === "operator") {
    if (!isNodeMotionDataOperator(input)) return null;
    if (input === "between") {
      const lower = typeof current.value === "number" && Number.isFinite(current.value) ? current.value : 0;
      const upper = current.max !== undefined && current.max >= lower ? current.max : lower + 10;
      rules[ruleIndex] = { operator: "between", value: lower, max: upper, color: current.color };
      return { ...motion, colorRules: rules };
    }
    const nextRule: NodeMotionColorRule = {
      operator: input,
      value: isNumericOnlyDataOperator(input) && (typeof current.value !== "number" || !Number.isFinite(current.value))
        ? 0
        : current.value,
      color: current.color
    };
    rules[ruleIndex] = nextRule;
    return { ...motion, colorRules: rules };
  }
  if (field === "max") {
    if (current.operator !== "between" || input.trim() === "") return null;
    const max = Number(input);
    const lower = typeof current.value === "number" ? current.value : Number.NaN;
    if (!isFiniteNumber(max) || !isFiniteNumber(lower) || max < lower) return null;
    rules[ruleIndex] = { ...current, max };
    return { ...motion, colorRules: rules };
  }
  const valueKind = getFlowColorRuleValueKind(current, options?.snapshot, options?.nodeId, motion, options);
  let parsed: DataParameterValue;
  if (valueKind === "boolean") {
    if (input === "true") parsed = true;
    else if (input === "false") parsed = false;
    else return null;
  } else if (valueKind === "number") {
    if (input.trim() === "") return null;
    const num = Number(input);
    if (!isFiniteNumber(num)) return null;
    parsed = num;
  } else {
    parsed = input;
  }
  if (current.operator === "between") {
    if (typeof parsed !== "number" || current.max === undefined || parsed > current.max) return null;
  }
  rules[ruleIndex] = { ...current, value: parsed };
  return { ...motion, colorRules: rules };
}

export function removeFlowColorMappingRule(
  motion: FlowColorDataMappingMotion,
  ruleIndex: number
): FlowColorDataMappingMotion | null {
  const rules = motion.colorRules ?? [];
  if (ruleIndex < 0 || ruleIndex >= rules.length) return null;
  const remaining = cloneFlowColorRules(rules.filter((_, index) => index !== ruleIndex));
  if (remaining.length === 0) {
    const next: FlowColorDataMappingMotion = { ...motion };
    delete next.colorRules;
    return next;
  }
  return { ...motion, colorRules: remaining };
}

export function isNodeMotionExplodePartsMissing(
  snapshot: SceneSnapshot,
  motion: NodeMotion | undefined,
  runtime?: EditorRuntime | null
): boolean {
  if (!motion || motion.kind !== "explode") {
    return false;
  }
  if (motion.parts.length === 0) {
    return true;
  }
  return motion.parts.some((part) => isExplodePartStatusBroken(getExplodePartStatusForInspector(snapshot, part.nodeId, runtime)));
}

export function isNodeMotionPathMissing(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion | undefined
): boolean {
  if (!motion || motion.kind !== "data-mapping" || motion.property !== "path-progress") {
    return false;
  }
  return !resolveNodeMotionPathTarget(snapshot.nodes[nodeId], motion.pathMotionId);
}

export function isNodeMotionFlowMissing(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion | undefined
): boolean {
  if (!motion || motion.kind !== "data-mapping" || !isFlowDataMappingProperty(motion.property)) {
    return false;
  }
  return !resolveNodeMotionFlowTarget(snapshot.nodes[nodeId], motion.flowMotionId, motion.property);
}

export function isNodeMotionFlowColorTargetTextureOnly(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion | undefined
): boolean {
  if (!motion || motion.kind !== "data-mapping" || motion.property !== "flow-color") {
    return false;
  }
  const target = resolveNodeMotionFlowTarget(snapshot.nodes[nodeId], motion.flowMotionId, "flow-color");
  return Boolean(target && !supportsNodeMotionFlowColorTarget(target.motion));
}

export function isNodeMotionTargetMissing(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion | undefined
): boolean {
  if (!motion || !isTargetConstraintMotion(motion)) {
    return false;
  }
  return !isNodeMotionFollowTargetResolved(snapshot, nodeId, motion.targetNodeId);
}

export function isNodeMotionCameraViewMissing(
  snapshot: SceneSnapshot,
  motion: NodeMotion | undefined
): boolean {
  if (!motion || motion.kind !== "camera-transition") {
    return false;
  }
  return !isNodeMotionCameraViewResolved(snapshot, motion.cameraViewId);
}

export function isNodeMotionUvMaterialSlotMissing(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion | undefined
): boolean {
  if (!motion || motion.kind !== "uv-motion" || !motion.materialSlotKey) {
    return false;
  }
  return !isNodeMotionUvMaterialSlotResolvedInSnapshot(snapshot, nodeId, motion);
}

export function isNodeMotionClipMissing(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion | undefined,
  runtime?: EditorRuntime | null
): boolean {
  if (!motion || motion.kind !== "glb-clip") {
    return false;
  }
  const runtimeState = runtime?.getNodeMotionPreviewState?.(nodeId);
  if (runtimeState && runtimeState !== "unavailable" && runtimeState !== "loading" && runtimeState !== "asset-unavailable") {
    const runtimeClips = runtime?.getGlbAnimationClips?.(nodeId) ?? [];
    return resolveGlbAnimationClip(runtimeClips, motion) === null;
  }
  if (hasGlbImportManifestInSnapshot(snapshot, nodeId)) {
    return !isNodeMotionClipResolvedInSnapshot(snapshot, nodeId, motion);
  }
  return false;
}

export function getNodeMotionFieldProblemKey(field: NodeMotionFieldId, motion?: NodeMotion) {
  if (field === "motion.distance") {
    return motion?.kind === "one-way-translation"
      ? ("inspector.motion.invalidOneWayDistance" as const)
      : ("inspector.motion.invalidDistance" as const);
  }
  if (field === "motion.degrees") return "inspector.motion.invalidDegrees" as const;
  if (field === "motion.duration") return "inspector.motion.invalidDuration" as const;
  if (field === "motion.delay") return "inspector.motion.invalidDelay" as const;
  if (field === "motion.color" || field === "motion.uvColor") return "inspector.motion.invalidColor" as const;
  if (field === "motion.emissiveIntensity") return "inspector.motion.invalidEmissiveIntensity" as const;
  if (field === "motion.opacity" || field === "motion.uvOpacity") return "inspector.motion.invalidOpacity" as const;
  if (field === "motion.fromScale" || field === "motion.toScale") return "inspector.motion.invalidScale" as const;
  if (field === "motion.pathSpeed") return "inspector.motion.invalidPathSpeed" as const;
  if (field === "motion.startProgress" || field === "motion.endProgress") return "inspector.motion.invalidProgress" as const;
  if (field === "motion.offsetX" || field === "motion.offsetY" || field === "motion.offsetZ") return "inspector.motion.invalidOffset" as const;
  if (field === "motion.damping") return "inspector.motion.invalidDamping" as const;
  if (field === "motion.targetNode") return "inspector.motion.invalidTargetNode" as const;
  if (field === "motion.clipSpeed") return "inspector.motion.invalidClipSpeed" as const;
  if (field === "motion.repetitions") return "inspector.motion.invalidRepetitions" as const;
  if (field === "motion.stagger") return "inspector.motion.invalidStagger" as const;
  if (field === "motion.bandLength") return "inspector.motion.invalidBandLength" as const;
  if (field === "motion.scanSpeed") return "inspector.motion.invalidScanSpeed" as const;
  if (field === "motion.flowSpeed") return "inspector.motion.invalidFlowSpeed" as const;
  if (field === "motion.uvSpeed") return "inspector.motion.invalidUvSpeed" as const;
  if (field === "motion.uvRepeatAlong" || field === "motion.uvRepeatAcross") return "inspector.motion.invalidUvRepeat" as const;
  if (field === "motion.emissionRange") return "inspector.motion.invalidEmissionRange" as const;
  if (field === "motion.particleCount") return "inspector.motion.invalidParticleCount" as const;
  if (field === "motion.particleLifetime") return "inspector.motion.invalidParticleLifetime" as const;
  if (field === "motion.particleSpeed") return "inspector.motion.invalidParticleSpeed" as const;
  if (field === "motion.directionX" || field === "motion.directionY" || field === "motion.directionZ") {
    return "inspector.motion.invalidParticleDirection" as const;
  }
  if (field === "motion.inputMin" || field === "motion.inputMax") return "inspector.motion.invalidDataRange" as const;
  if (field === "motion.outputMin" || field === "motion.outputMax") return "inspector.motion.invalidDataOutput" as const;
  if (field === "motion.dataValue") return "inspector.motion.invalidDataValue" as const;
  if (field === "motion.dataMax") return "inspector.motion.invalidDataMax" as const;
  if (field === "motion.dataProperty") return "inspector.motion.invalidDataProperty" as const;
  return "inspector.motion.invalidSpeed" as const;
}

export function getNodeMotionDataProblemKey(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion | undefined
) {
  if (!motion) return null;
  const inspection = inspectNodeMotionDataConfig(snapshot, nodeId, motion);
  if (!inspection || inspection.status === "ok") return null;
  if (inspection.status === "binding-missing") return "inspector.motion.data-binding-missing" as const;
  if (inspection.status === "source-unresolved") return "inspector.motion.data-source-unresolved" as const;
  if (inspection.status === "connection-endpoints-incomplete") return "inspector.motion.data-endpoints-incomplete" as const;
  return "inspector.motion.data-connection-missing" as const;
}

export function getNodeMotionPreviewStatusKey(
  playing: boolean,
  itemState: NodeMotionPreviewState,
  inlineWarnings: {
    pathMissing: boolean;
    targetMissing: boolean;
    clipMissing: boolean;
    partsMissing?: boolean;
    flowMissing?: boolean;
    flowColorTextureOnly?: boolean;
    cameraMissing?: boolean;
    uvMaterialSlotMissing?: boolean;
  }
): `inspector.motion.${Exclude<NodeMotionPreviewState, "ready" | "playing">}` | null {
  if (playing || itemState === "ready" || itemState === "playing") return null;
  if (itemState === "path-missing" && inlineWarnings.pathMissing) return null;
  if (itemState === "flow-missing" && inlineWarnings.flowMissing) return null;
  if (itemState === "flow-color-texture-unsupported" && inlineWarnings.flowColorTextureOnly) return null;
  if (itemState === "target-missing" && inlineWarnings.targetMissing) return null;
  if (itemState === "clip-missing" && inlineWarnings.clipMissing) return null;
  if (itemState === "part-missing" && inlineWarnings.partsMissing) return null;
  if (itemState === "camera-missing" && inlineWarnings.cameraMissing) return null;
  if (itemState === "material-slot-unresolved" && inlineWarnings.uvMaterialSlotMissing) return null;
  return `inspector.motion.${itemState}`;
}

function patchNodeMotionPlayback<T extends BoundedNodeMotion | GlbClipMotion | ExplodeMotion>(
  motion: T,
  patch: Partial<NodeMotionPlayback>
): T {
  const current = resolveNodeMotionPlayback(motion);
  const next: NodeMotionPlayback = { ...current, ...patch };
  if (
    motion.playback &&
    current.mode === next.mode &&
    current.delaySeconds === next.delaySeconds &&
    current.endBehavior === next.endBehavior
  ) {
    return motion;
  }
  return { ...motion, playback: next };
}

function buildUvMaterialSlotOptions(
  snapshot: SceneSnapshot | undefined,
  availableSlots: readonly NodeMotionMaterialSlotOption[],
  currentSlotKey: string
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "All meshes",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.uvMaterialSlot.all",
        field: "label",
        fallback: "All meshes"
      })
    }
  ];
  const labelCounts = new Map<string, number>();
  for (const entry of availableSlots) {
    labelCounts.set(entry.label, (labelCounts.get(entry.label) ?? 0) + 1);
  }
  const firstPass = availableSlots.map((entry) => {
    if ((labelCounts.get(entry.label) ?? 0) <= 1) {
      return { entry, label: entry.label };
    }
    const node = snapshot?.nodes[entry.nodeId];
    const parent = node?.parentId ? snapshot?.nodes[node.parentId] : undefined;
    const disambiguator = parent && parent.kind === "imported" ? parent.name : entry.nodeId;
    return { entry, label: `${entry.label} (${disambiguator})` };
  });
  const firstPassCounts = new Map<string, number>();
  for (const item of firstPass) {
    firstPassCounts.set(item.label, (firstPassCounts.get(item.label) ?? 0) + 1);
  }
  for (const { entry, label } of firstPass) {
    if ((firstPassCounts.get(label) ?? 0) > 1) {
      const suffix = entry.slot.source.primitiveIndex !== undefined
        ? `#${entry.slot.source.primitiveIndex + 1}`
        : entry.slotKey;
      options.push({ value: entry.slotKey, label: `${label} ${suffix}` });
    } else {
      options.push({ value: entry.slotKey, label });
    }
  }
  if (currentSlotKey !== "" && !availableSlots.some((entry) => entry.slotKey === currentSlotKey)) {
    options.push({
      value: currentSlotKey,
      label: `Unresolved slot (${currentSlotKey})`,
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.uvMaterialSlot.unresolved",
        field: "label",
        fallback: "Unresolved slot ({slot})",
        values: { slot: currentSlotKey }
      })
    });
  }
  return options;
}

function buildGlbClipOptions(
  clips: readonly GlbAnimationClipInfo[],
  motion: GlbClipMotion,
  resolvedClip: GlbAnimationClipInfo | null,
  clipValue: string
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [];
  if (clips.length === 0 || clipValue === "") {
    options.push({
      value: "",
      label: "Select animation clip",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.clip.none",
        field: "label",
        fallback: "Select animation clip"
      })
    });
  }
  const nameCounts = new Map<string, number>();
  for (const clip of clips) {
    if (clip.name) {
      nameCounts.set(clip.name, (nameCounts.get(clip.name) ?? 0) + 1);
    }
  }
  for (const clip of clips) {
    const label = clip.name
      ? ((nameCounts.get(clip.name) ?? 0) > 1 ? `${clip.name} (#${clip.index + 1})` : clip.name)
      : `Clip #${clip.index + 1}`;
    options.push({ value: clip.id, label });
  }
  if (!resolvedClip && clipValue.startsWith("missing:")) {
    options.push({
      value: clipValue,
      label: formatGlbClipRef(motion)
    });
  }
  return options;
}

export function isNodeMotionTriggerTargetMissing(snapshot: SceneSnapshot, motion: NodeMotion | undefined): boolean {
  if (!motion || !isTriggerableNodeMotion(motion)) return false;
  if (!motion.trigger || motion.trigger.kind !== "click" || !motion.trigger.targetNodeId) return false;
  return !supportsNodeMotionTriggerTarget(snapshot.nodes[motion.trigger.targetNodeId]);
}

function buildBoundedDurationField(durationSeconds: number, locked: boolean) {
  return {
    ...numberField("motion.duration", "Duration (s)", durationSeconds, { disabled: locked, min: 0.1, step: 0.1 }),
    labelDescriptor: createDisplayMessageDescriptor({
      namespace: "inspector",
      path: "field.motion.fixedDuration",
      field: "label",
      fallback: "Duration (s)",
      values: { fieldId: "motion.fixedDuration" }
    }),
    id: "motion.duration" as const
  };
}

function buildPlaybackFields(motion: BoundedNodeMotion | ExplodeMotion, locked: boolean) {
  const playback = resolveNodeMotionPlayback(motion);
  return [
    {
      ...selectField("motion.playbackMode", "Playback", playback.mode, NODE_MOTION_PLAYBACK_MODES.map(motionPlaybackModeOption), locked),
      id: "motion.playbackMode" as const
    },
    {
      ...numberField("motion.delay", "Start delay (s)", playback.delaySeconds, { disabled: locked, min: 0, step: 0.1 }),
      id: "motion.delay" as const
    },
    ...(playback.mode === "once"
      ? [{
        ...selectField("motion.endBehavior", "End behavior", playback.endBehavior, NODE_MOTION_END_BEHAVIORS.map(motionEndBehaviorOption), locked),
        id: "motion.endBehavior" as const
      }]
      : [])
  ];
}

function buildTriggerFields(motion: NodeMotion, locked: boolean, options?: BuildNodeMotionFieldsOptions) {
  const trigger = resolveNodeMotionTrigger(motion);
  const triggerField = {
    ...selectField("motion.trigger", "Trigger", trigger.kind, NODE_MOTION_TRIGGER_KINDS.map(motionTriggerOption), locked),
    id: "motion.trigger" as const
  };
  if (trigger.kind === "scene-load") {
    return [triggerField];
  }
  if (trigger.kind === "data-condition") {
    const property = resolveBoundProperty(options?.snapshot, options?.nodeId, trigger.sourceNodeId, trigger.propertyKey, options?.dataService);
    const allowedOperators = property && property.type !== "number"
      ? (["eq", "ne"] as const)
      : NODE_MOTION_DATA_OPERATORS;
    const operators = allowedOperators.includes(trigger.operator as never)
      ? allowedOperators
      : [...allowedOperators, trigger.operator];
    const valueKind = resolveDataConditionValueKind(trigger, property);
    const enumOptions = property && property.enumEntries.length > 0 && (trigger.operator === "eq" || trigger.operator === "ne")
      ? buildEnumValueOptions(property.enumEntries, String(trigger.value))
      : null;
    const valueField = enumOptions
      ? {
        ...selectField("motion.dataValue", "Threshold", String(trigger.value), enumOptions, locked),
        id: "motion.dataValue" as const
      }
      : valueKind === "boolean"
        ? {
          ...selectField("motion.dataValue", "Threshold", String(Boolean(trigger.value)), [
            motionDescriptorOption("boolean", "true", "True", "value"),
            motionDescriptorOption("boolean", "false", "False", "value")
          ], locked),
          id: "motion.dataValue" as const
        }
        : valueKind === "number"
          ? {
            ...numberField("motion.dataValue", "Threshold", typeof trigger.value === "number" ? trigger.value : 0, { disabled: locked, step: 1 }),
            id: "motion.dataValue" as const
          }
          : {
            ...textField("motion.dataValue", "Threshold", String(trigger.value), locked),
            id: "motion.dataValue" as const
          };
    return [
      triggerField,
      ...buildDataSourceAndPropertyFields(trigger.sourceNodeId, trigger.propertyKey, locked, options, false),
      {
        ...selectField("motion.dataOperator", "Condition", trigger.operator, operators.map(motionDataOperatorOption), locked),
        id: "motion.dataOperator" as const
      },
      valueField,
      ...(trigger.operator === "between"
        ? [{
          ...numberField("motion.dataMax", "Upper bound", trigger.max ?? (typeof trigger.value === "number" ? trigger.value : 0), { disabled: locked, step: 1 }),
          id: "motion.dataMax" as const
        }]
        : [])
    ];
  }
  const currentTargetId = trigger.targetNodeId && trigger.targetNodeId !== options?.nodeId ? trigger.targetNodeId : "";
  const targetOptions = buildTriggerTargetOptions(options?.snapshot, options?.nodeId, currentTargetId);
  return [
    triggerField,
    {
      ...selectField("motion.triggerTarget", "Trigger object", currentTargetId, targetOptions, locked),
      id: "motion.triggerTarget" as const
    }
  ];
}

function buildDataSourceAndPropertyFields(
  sourceNodeId: string | undefined,
  propertyKey: string,
  locked: boolean,
  options: BuildNodeMotionFieldsOptions | undefined,
  numericOnly: boolean
) {
  const defaultSourceId = options?.snapshot && options.nodeId
    ? resolveNodeMotionDataSourceNodeId(options.snapshot, options.nodeId)
    : null;
  const currentSourceValue = sourceNodeId && sourceNodeId !== defaultSourceId ? sourceNodeId : "";
  const sourceOptions = buildDataSourceNodeOptions(options?.snapshot, defaultSourceId, currentSourceValue);
  const filteredProperties = getNodeMotionBoundProperties(
    options?.snapshot,
    options?.nodeId,
    sourceNodeId,
    { dataService: options?.dataService, numericOnly }
  );
  const propertyField = filteredProperties.length > 0
    ? {
      ...selectField(
        "motion.dataProperty",
        "Device field",
        propertyKey,
        buildDataPropertyOptions(filteredProperties, propertyKey),
        locked
      ),
      id: "motion.dataProperty" as const
    }
    : {
      ...textField("motion.dataProperty", "Device field", propertyKey, locked),
      id: "motion.dataProperty" as const
    };
  return [
    {
      ...selectField("motion.dataSourceNode", "Data source object", currentSourceValue, sourceOptions, locked),
      id: "motion.dataSourceNode" as const
    },
    propertyField
  ];
}

export interface NodeMotionDataSourceCandidate {
  readonly nodeId: string;
  readonly label: string;
  readonly nodeKind: "object" | "imported";
  readonly connectionId: string;
  readonly deviceId: string;
}

export function getNodeMotionDataSourceCandidates(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources"> | undefined
): NodeMotionDataSourceCandidate[] {
  if (!snapshot) return [];
  const candidates: NodeMotionDataSourceCandidate[] = [];
  for (const binding of listNodeDeviceBindings(snapshot)) {
    const node = snapshot.nodes[binding.nodeId];
    if (!isBindableDeviceNode(node)) continue;
    if (node.kind === "imported" && node.remap?.status === "unresolved") continue;
    candidates.push({
      nodeId: binding.nodeId,
      label: formatNodePath(snapshot, binding.nodeId),
      nodeKind: node.kind,
      connectionId: binding.connectionId,
      deviceId: binding.deviceId
    });
  }
  return candidates;
}

function buildDataSourceNodeOptions(
  snapshot: SceneSnapshot | undefined,
  defaultSourceId: string | null,
  currentSourceValue: string
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "Current object",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.triggerTarget.self",
        field: "label",
        fallback: "Current object"
      })
    }
  ];
  if (snapshot) {
    for (const candidate of getNodeMotionDataSourceCandidates(snapshot)) {
      if (candidate.nodeId === defaultSourceId) continue;
      options.push({ value: candidate.nodeId, label: candidate.label });
    }
  }
  if (currentSourceValue && !options.some((option) => option.value === currentSourceValue)) {
    const label = snapshot?.nodes[currentSourceValue]
      ? formatNodePath(snapshot, currentSourceValue)
      : currentSourceValue;
    options.push({ value: currentSourceValue, label });
  }
  return options;
}

function buildEnumValueOptions(
  enumEntries: readonly NodeMotionBoundPropertyEnumEntry[],
  currentValue: string
): { value: string; label: string }[] {
  const options = enumEntries.map((entry) => ({
    value: String(entry.value),
    label: `${entry.desc} (${String(entry.value)})`
  }));
  if (currentValue !== "" && !options.some((option) => option.value === currentValue)) {
    options.unshift({ value: currentValue, label: currentValue });
  }
  return options;
}

function buildDataPropertyOptions(properties: readonly NodeMotionBoundProperty[], currentKey: string) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: MessageDescriptor;
  }[] = properties.map((property) => ({
    value: property.key,
    label: property.unit ? `${property.label} (${property.unit})` : property.label,
    ...(property.labelDescriptor ? { labelDescriptor: property.labelDescriptor } : {})
  }));
  if (currentKey && !options.some((option) => option.value === currentKey)) {
    options.unshift({ value: currentKey, label: currentKey });
  }
  return options;
}

function discoverDeviceRealtimeProperties(
  device: DataDeviceRealtimeItem
): readonly NodeMotionBoundProperty[] {
  const properties: NodeMotionBoundProperty[] = [
    {
      key: DATA_DEVICE_RUNNING_STATUS_KEY,
      label: "Running status",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.dataProperty.runningStatus",
        field: "label",
        fallback: "Running status"
      }),
      source: "runningStatus",
      type: "number",
      unit: null,
      enumEntries: device.runningStatusEnum.map((entry) => ({ value: entry.value, desc: entry.desc }))
    }
  ];
  for (const field of device.data) {
    if (field.key === DATA_DEVICE_RUNNING_STATUS_KEY) continue;
    properties.push({
      key: field.key,
      label: field.desc,
      source: "data",
      type: field.valueType,
      unit: field.unit ?? null,
      enumEntries: field.valueEnum
        ? field.valueEnum.map((entry) => ({ value: entry.value, desc: entry.desc }))
        : []
    });
  }
  return properties;
}

function filterBoundProperties(
  properties: readonly NodeMotionBoundProperty[],
  numericOnly: boolean
): readonly NodeMotionBoundProperty[] {
  if (!numericOnly) return properties;
  return properties.filter((property) => property.source === "data" && property.type === "number");
}

export function getNodeMotionBoundProperties(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources"> | undefined,
  nodeId: string | undefined,
  sourceNodeId?: string,
  options?: { dataService?: EditorDataService | null; numericOnly?: boolean }
): readonly NodeMotionBoundProperty[] {
  if (!snapshot || !nodeId || !options?.dataService) return [];
  const resolvedSourceId = resolveNodeMotionDataSourceNodeId(snapshot, nodeId, sourceNodeId);
  const binding = resolvedSourceId ? snapshot.dataSources.bindings[resolvedSourceId] : undefined;
  if (!binding) return [];
  const deviceState = options.dataService.getDeviceRealtime(binding.connectionId, binding.deviceId);
  if (deviceState.status !== "ready" || !deviceState.device) return [];
  return filterBoundProperties(
    discoverDeviceRealtimeProperties(deviceState.device),
    Boolean(options.numericOnly)
  );
}

export function resolveNodeMotionDataInspectorState(
  snapshot: Pick<SceneSnapshot, "nodes" | "dataSources">,
  nodeId: string,
  motion: NodeMotion | undefined,
  options?: { dataService?: EditorDataService | null }
): NodeMotionDataInspectorState | null {
  if (!motion) return null;
  const ref = getNodeMotionDataBindingRef(motion);
  if (!ref) return null;
  const numericOnly = ref.kind === "mapping" && ref.motion.property !== "flow-color";
  const inspection = inspectNodeMotionDataConfig(snapshot, nodeId, motion);
  if (!inspection) return null;

  const sourceNodeId = inspection.sourceNodeId;
  const binding = sourceNodeId ? snapshot.dataSources.bindings[sourceNodeId] ?? null : null;
  const connectionId = binding?.connectionId ?? null;
  const deviceId = binding?.deviceId ?? null;
  const connection = connectionId ? snapshot.dataSources.connections[connectionId] ?? null : null;
  const canRefresh = Boolean(connectionId && connection?.deviceEndpoints?.deviceRealtime);
  const deviceState = connectionId && deviceId && options?.dataService
    ? options.dataService.getDeviceRealtime(connectionId, deviceId)
    : null;
  const realtimeStatus: DataDeviceRealtimeDeviceStatus | "unbound" = !connectionId || !deviceId
    ? "unbound"
    : (deviceState?.status ?? "idle");
  const refreshing = Boolean(deviceState?.refreshing);
  const availableProperties = deviceState?.status === "ready" && deviceState.device
    ? filterBoundProperties(discoverDeviceRealtimeProperties(deviceState.device), numericOnly)
    : [];
  const savedPropertyKey = ref.propertyKey;
  const selectedProperty = savedPropertyKey
    ? (availableProperties.find((candidate) => candidate.key === savedPropertyKey) ?? null)
    : null;
  const savedPropertyUnavailable = savedPropertyKey.length > 0 && selectedProperty === null;
  const enumHints = selectedProperty?.enumEntries ?? [];

  let hintKey: NodeMotionDataHintKey | null = null;
  if (inspection.status === "ok") {
    if (realtimeStatus === "loading") {
      hintKey = "inspector.motion.data-fields-loading";
    } else if (realtimeStatus === "idle") {
      hintKey = "inspector.motion.data-fields-unavailable";
    } else if (realtimeStatus === "error" || realtimeStatus === "paused") {
      hintKey = "inspector.motion.data-fields-offline";
    } else if (realtimeStatus === "missing-device") {
      hintKey = "inspector.motion.data-device-missing";
    } else if (savedPropertyUnavailable) {
      hintKey = "inspector.motion.data-field-omitted";
    }
  }

  return {
    sourceNodeId,
    connectionId,
    deviceId,
    numericOnly,
    configStatus: inspection.status,
    realtimeStatus,
    refreshing,
    availableProperties,
    selectedProperty,
    savedPropertyKey,
    savedPropertyUnavailable,
    enumHints,
    canRefresh,
    hintKey
  };
}

function resolveBoundProperty(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  sourceNodeId: string | undefined,
  propertyKey: string,
  dataService?: EditorDataService | null
): NodeMotionBoundProperty | null {
  if (!propertyKey) return null;
  return getNodeMotionBoundProperties(snapshot, nodeId, sourceNodeId, { dataService, numericOnly: false })
    .find((candidate) => candidate.key === propertyKey) ?? null;
}

function pickDefaultDataSourceAndProperty(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  numericOnly: boolean,
  dataService?: EditorDataService | null
): { sourceNodeId?: string; property: NodeMotionBoundProperty | null } {
  if (!snapshot || !nodeId) return { property: null };
  const defaultProperties = getNodeMotionBoundProperties(snapshot, nodeId, undefined, { dataService, numericOnly });
  if (defaultProperties.length > 0) {
    const preferred = numericOnly
      ? defaultProperties[0]!
      : (defaultProperties.find((candidate) => candidate.source === "data") ?? defaultProperties[0]!);
    return { property: preferred };
  }
  const defaultSourceId = resolveNodeMotionDataSourceNodeId(snapshot, nodeId);
  for (const candidate of getNodeMotionDataSourceCandidates(snapshot)) {
    if (candidate.nodeId === defaultSourceId) continue;
    const properties = getNodeMotionBoundProperties(snapshot, nodeId, candidate.nodeId, { dataService, numericOnly });
    if (properties.length > 0) {
      const preferred = numericOnly
        ? properties[0]!
        : (properties.find((entry) => entry.source === "data") ?? properties[0]!);
      return { sourceNodeId: candidate.nodeId, property: preferred };
    }
  }
  return { property: null };
}

function createDefaultDataConditionTrigger(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  dataService?: EditorDataService | null
): NodeMotionDataConditionTrigger {
  const picked = pickDefaultDataSourceAndProperty(snapshot, nodeId, false, dataService);
  if (!picked.property) {
    return { ...DEFAULT_NODE_MOTION_DATA_TRIGGER };
  }
  const source = picked.sourceNodeId !== undefined ? { sourceNodeId: picked.sourceNodeId } : {};
  const firstEnum = picked.property.enumEntries[0];
  if (firstEnum !== undefined) {
    return { kind: "data-condition", ...source, propertyKey: picked.property.key, operator: "eq", value: firstEnum.value };
  }
  if (picked.property.type === "number") {
    return { kind: "data-condition", ...source, propertyKey: picked.property.key, operator: "gt", value: 0 };
  }
  if (picked.property.type === "boolean") {
    return { kind: "data-condition", ...source, propertyKey: picked.property.key, operator: "eq", value: true };
  }
  return { kind: "data-condition", ...source, propertyKey: picked.property.key, operator: "eq", value: "" };
}

function resolveUpdatedDataSourceNodeId(
  input: string,
  options?: { nodeId?: string; snapshot?: SceneSnapshot }
): { ok: true; sourceNodeId: string | undefined } | { ok: false } {
  const defaultSourceId = options?.snapshot && options.nodeId
    ? resolveNodeMotionDataSourceNodeId(options.snapshot, options.nodeId)
    : null;
  if (input === "" || input === defaultSourceId) {
    return { ok: true, sourceNodeId: undefined };
  }
  const trimmed = input.trim();
  return trimmed.length > 0 ? { ok: true, sourceNodeId: trimmed } : { ok: false };
}

function normalizeFlowColorRulesForProperty(
  rules: readonly NodeMotionColorRule[] | undefined,
  property: NodeMotionBoundProperty | null
): NodeMotionColorRule[] | undefined {
  if (!property || !rules || rules.length === 0) return rules ? cloneFlowColorRules(rules) : undefined;
  const firstEnum = property.enumEntries[0];
  return rules.map((rule) => {
    if (property.type === "number") {
      const numericValue = typeof rule.value === "number" && Number.isFinite(rule.value)
        ? rule.value
        : (typeof firstEnum?.value === "number" ? firstEnum.value : 0);
      return rule.operator === "between"
        ? { operator: "between", value: numericValue, max: Math.max(numericValue, rule.max ?? numericValue + 10), color: rule.color }
        : { operator: rule.operator, value: numericValue, color: rule.color };
    }
    const operator: NodeMotionDataOperator = rule.operator === "ne" ? "ne" : "eq";
    const value: DataParameterValue = property.type === "boolean"
      ? (typeof rule.value === "boolean" ? rule.value : (typeof firstEnum?.value === "boolean" ? firstEnum.value : true))
      : (typeof rule.value === "string" ? rule.value : (typeof firstEnum?.value === "string" ? firstEnum.value : ""));
    return { operator, value, color: rule.color };
  });
}

function updateDataMappingField(
  motion: DataMappingMotion,
  field: NodeMotionFieldId,
  input: string,
  options?: BuildNodeMotionFieldsOptions
): DataMappingMotion | null {
  if (field === "motion.dataSourceNode") {
    const resolved = resolveUpdatedDataSourceNodeId(input, options);
    if (!resolved.ok) return null;
    const nextProperties = getNodeMotionBoundProperties(
      options?.snapshot,
      options?.nodeId,
      resolved.sourceNodeId,
      { dataService: options?.dataService, numericOnly: motion.property !== "flow-color" }
    );
    const matchedProp = nextProperties.find((property) => property.key === motion.propertyKey) ?? nextProperties[0] ?? null;
    const nextPropertyKey = matchedProp?.key ?? motion.propertyKey;
    if (motion.property === "flow-color") {
      const normalizedRules = normalizeFlowColorRulesForProperty(motion.colorRules, matchedProp);
      const next: FlowColorDataMappingMotion = {
        ...motion,
        propertyKey: nextPropertyKey,
        ...(normalizedRules !== undefined ? { colorRules: normalizedRules } : {})
      };
      if (resolved.sourceNodeId === undefined) delete next.sourceNodeId;
      else next.sourceNodeId = resolved.sourceNodeId;
      return next;
    }
    const next: NumericDataMappingMotion = { ...motion, propertyKey: nextPropertyKey };
    if (resolved.sourceNodeId === undefined) delete next.sourceNodeId;
    else next.sourceNodeId = resolved.sourceNodeId;
    return next;
  }
  if (field === "motion.dataProperty") {
    const trimmed = input.trim();
    if (!isValidNodeMotionDataPropertyKey(trimmed)) return null;
    if (motion.property === "flow-color") {
      const property = resolveBoundProperty(options?.snapshot, options?.nodeId, motion.sourceNodeId, trimmed, options?.dataService);
      const normalizedRules = normalizeFlowColorRulesForProperty(motion.colorRules, property);
      return {
        ...motion,
        propertyKey: trimmed,
        ...(normalizedRules !== undefined ? { colorRules: normalizedRules } : {})
      };
    }
    return { ...motion, propertyKey: trimmed };
  }
  if (field === "motion.dataMappingProperty") {
    if (!isNodeMotionDataMappingProperty(input)) return null;
    if (input === motion.property) return motion;
    if (input === "flow-color") {
      const boundProp = resolveBoundProperty(options?.snapshot, options?.nodeId, motion.sourceNodeId, motion.propertyKey, options?.dataService);
      const firstEnum = boundProp?.enumEntries[0];
      const seededRules: NodeMotionColorRule[] | undefined = firstEnum !== undefined
        ? [{ operator: "eq", value: firstEnum.value, color: "#ef4444" }]
        : boundProp?.type === "boolean"
          ? [{ operator: "eq", value: true, color: "#ef4444" }]
          : boundProp?.type === "string"
            ? undefined
            : [{ operator: "gte", value: 50, color: "#ef4444" }];
      const next: FlowColorDataMappingMotion = {
        ...(motion.id !== undefined ? { id: motion.id } : {}),
        kind: "data-mapping",
        ...(motion.sourceNodeId !== undefined ? { sourceNodeId: motion.sourceNodeId } : {}),
        propertyKey: motion.propertyKey,
        property: "flow-color",
        ...(motion.flowMotionId !== undefined ? { flowMotionId: motion.flowMotionId } : {}),
        ...(seededRules ? { colorRules: seededRules } : {})
      };
      return next;
    }
    const baseNumeric = motion.property === "flow-color"
      ? { inputMin: 0, inputMax: 100, outputMin: 0, outputMax: input === "flow-speed" ? 4 : input === "path-progress" ? 100 : 90, clamp: true }
      : { inputMin: motion.inputMin, inputMax: motion.inputMax, outputMin: motion.outputMin, outputMax: motion.outputMax, clamp: motion.clamp };
    if (input === "flow-speed") {
      const next: NumericDataMappingMotion = {
        ...(motion.id !== undefined ? { id: motion.id } : {}),
        kind: "data-mapping",
        ...(motion.sourceNodeId !== undefined ? { sourceNodeId: motion.sourceNodeId } : {}),
        propertyKey: motion.propertyKey,
        property: "flow-speed",
        ...(motion.flowMotionId !== undefined ? { flowMotionId: motion.flowMotionId } : {}),
        ...baseNumeric,
        ...(baseNumeric.outputMin === 0 && (baseNumeric.outputMax === 90 || baseNumeric.outputMax === 100) ? { outputMax: 4 } : {})
      };
      return next;
    }
    if (input === "path-progress") {
      const next: NumericDataMappingMotion = {
        ...(motion.id !== undefined ? { id: motion.id } : {}),
        kind: "data-mapping",
        ...(motion.sourceNodeId !== undefined ? { sourceNodeId: motion.sourceNodeId } : {}),
        propertyKey: motion.propertyKey,
        property: "path-progress",
        ...(motion.property !== "flow-color" && motion.pathMotionId !== undefined ? { pathMotionId: motion.pathMotionId } : {}),
        ...baseNumeric,
        ...(baseNumeric.outputMin === 0 && baseNumeric.outputMax === 90 ? { outputMax: 100 } : {})
      };
      return next;
    }
    const next: NumericDataMappingMotion = {
      ...(motion.id !== undefined ? { id: motion.id } : {}),
      kind: "data-mapping",
      ...(motion.sourceNodeId !== undefined ? { sourceNodeId: motion.sourceNodeId } : {}),
      propertyKey: motion.propertyKey,
      property: input,
      axis: (motion.property !== "flow-color" ? motion.axis : undefined) ?? (input === "position" ? "x" : "y"),
      ...baseNumeric
    };
    return next;
  }
  if (field === "motion.flowMotion") {
    if (!isFlowDataMappingProperty(motion.property)) return null;
    const trimmed = input.trim();
    if (trimmed === "") {
      if (motion.flowMotionId === undefined) return motion;
      const next: DataMappingMotion = { ...motion };
      delete next.flowMotionId;
      return next;
    }
    return { ...motion, flowMotionId: trimmed };
  }
  if (motion.property === "flow-color") {
    return null;
  }
  if (field === "motion.pathMotion") {
    if (motion.property !== "path-progress") return null;
    const trimmed = input.trim();
    if (trimmed === "") {
      if (motion.pathMotionId === undefined) return motion;
      const next: NumericDataMappingMotion = { ...motion };
      delete next.pathMotionId;
      return next;
    }
    return { ...motion, pathMotionId: trimmed };
  }
  if (field === "motion.axis" || field === "motion.parentAxis") {
    return motion.property !== "path-progress" && motion.property !== "flow-speed" && isNodeMotionAxis(input)
      ? { ...motion, axis: input }
      : null;
  }
  if (field === "motion.clamp") {
    return { ...motion, clamp: input === "true" };
  }
  if (input.trim() === "") return null;
  const value = Number(input);
  if (!isFiniteNumber(value)) return null;
  if (field === "motion.inputMin") {
    return value !== motion.inputMax ? { ...motion, inputMin: value } : null;
  }
  if (field === "motion.inputMax") {
    return value !== motion.inputMin ? { ...motion, inputMax: value } : null;
  }
  if (field === "motion.outputMin") {
    return { ...motion, outputMin: value };
  }
  if (field === "motion.outputMax") {
    return { ...motion, outputMax: value };
  }
  return null;
}

function updateDataConditionTriggerField(
  trigger: NodeMotionDataConditionTrigger,
  field: "motion.dataSourceNode" | "motion.dataProperty" | "motion.dataOperator" | "motion.dataValue" | "motion.dataMax",
  input: string,
  options?: BuildNodeMotionFieldsOptions
): NodeMotionDataConditionTrigger | null {
  if (field === "motion.dataSourceNode") {
    const resolved = resolveUpdatedDataSourceNodeId(input, options);
    if (!resolved.ok) return null;
    const properties = getNodeMotionBoundProperties(options?.snapshot, options?.nodeId, resolved.sourceNodeId, {
      dataService: options?.dataService,
      numericOnly: false
    });
    const matching = properties.find((property) => property.key === trigger.propertyKey)
      ?? properties.find((property) => property.source === "data")
      ?? properties[0]
      ?? null;
    const next: NodeMotionDataConditionTrigger = normalizeTriggerForProperty(
      { ...trigger, propertyKey: matching?.key ?? trigger.propertyKey },
      matching
    );
    if (resolved.sourceNodeId === undefined) delete next.sourceNodeId;
    else next.sourceNodeId = resolved.sourceNodeId;
    return next;
  }
  if (field === "motion.dataProperty") {
    const trimmed = input.trim();
    if (!isValidNodeMotionDataPropertyKey(trimmed)) return null;
    const property = resolveBoundProperty(options?.snapshot, options?.nodeId, trigger.sourceNodeId, trimmed, options?.dataService);
    return normalizeTriggerForProperty({ ...trigger, propertyKey: trimmed }, property);
  }
  if (field === "motion.dataOperator") {
    if (!isNodeMotionDataOperator(input)) return null;
    if (input === "between") {
      const lower = typeof trigger.value === "number" && Number.isFinite(trigger.value) ? trigger.value : 0;
      const upper = trigger.max !== undefined && trigger.max >= lower ? trigger.max : lower + 10;
      return { ...trigger, operator: "between", value: lower, max: upper };
    }
    const next: NodeMotionDataConditionTrigger = { ...trigger, operator: input };
    delete next.max;
    if (isNumericOnlyDataOperator(input) && (typeof next.value !== "number" || !Number.isFinite(next.value))) {
      next.value = 0;
    }
    return next;
  }
  if (field === "motion.dataMax") {
    if (trigger.operator !== "between" || input.trim() === "") return null;
    const max = Number(input);
    const lower = typeof trigger.value === "number" ? trigger.value : Number.NaN;
    return isFiniteNumber(max) && isFiniteNumber(lower) && max >= lower
      ? { ...trigger, max }
      : null;
  }
  const property = resolveBoundProperty(options?.snapshot, options?.nodeId, trigger.sourceNodeId, trigger.propertyKey, options?.dataService);
  const parsed = parseDataConditionValueInput(input, trigger, property);
  if (parsed === null) return null;
  if (trigger.operator === "between") {
    if (typeof parsed !== "number" || trigger.max === undefined || parsed > trigger.max) {
      return null;
    }
  }
  return { ...trigger, value: parsed };
}

function resolveDataConditionValueKind(
  trigger: NodeMotionDataConditionTrigger,
  property: NodeMotionBoundProperty | null
): "boolean" | "number" | "string" {
  if (property?.type === "boolean" || (property === null && typeof trigger.value === "boolean")) {
    return "boolean";
  }
  if (isNumericOnlyDataOperator(trigger.operator) || property?.type === "number" || (property === null && typeof trigger.value === "number")) {
    return "number";
  }
  return "string";
}

function normalizeTriggerForProperty(
  trigger: NodeMotionDataConditionTrigger,
  property: NodeMotionBoundProperty | null
): NodeMotionDataConditionTrigger {
  if (!property) return trigger;
  const firstEnum = property.enumEntries[0];
  if (property.type === "number") {
    const numericValue = typeof trigger.value === "number" && Number.isFinite(trigger.value)
      ? trigger.value
      : (typeof firstEnum?.value === "number" ? firstEnum.value : 0);
    return trigger.operator === "between"
      ? { ...trigger, value: numericValue, max: Math.max(numericValue, trigger.max ?? numericValue + 10) }
      : { ...trigger, value: numericValue };
  }
  const operator = trigger.operator === "ne" ? "ne" : "eq";
  const next: NodeMotionDataConditionTrigger = {
    ...trigger,
    operator,
    value: property.type === "boolean"
      ? (typeof trigger.value === "boolean" ? trigger.value : (typeof firstEnum?.value === "boolean" ? firstEnum.value : true))
      : (typeof trigger.value === "string" ? trigger.value : (typeof firstEnum?.value === "string" ? firstEnum.value : ""))
  };
  delete next.max;
  return next;
}

function parseDataConditionValueInput(
  input: string,
  trigger: NodeMotionDataConditionTrigger,
  property: NodeMotionBoundProperty | null
): DataParameterValue | null {
  const kind = resolveDataConditionValueKind(trigger, property);
  if (kind === "boolean") {
    if (input === "true") return true;
    if (input === "false") return false;
    return null;
  }
  if (kind === "number") {
    if (input.trim() === "") return null;
    const num = Number(input);
    return isFiniteNumber(num) ? num : null;
  }
  return input;
}

function buildTriggerTargetOptions(
  snapshot: SceneSnapshot | undefined,
  selfNodeId: string | undefined,
  currentTargetId: string
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "Current object",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.triggerTarget.self",
        field: "label",
        fallback: "Current object"
      })
    }
  ];
  if (snapshot) {
    for (const node of Object.values(snapshot.nodes)) {
      if (node.id === selfNodeId || !supportsNodeMotionTriggerTarget(node)) continue;
      options.push({ value: node.id, label: formatNodePath(snapshot, node.id) });
    }
  }
  if (currentTargetId && !options.some((option) => option.value === currentTargetId)) {
    options.push({ value: currentTargetId, label: currentTargetId });
  }
  return options;
}

function buildCameraViewOptions(
  snapshot: SceneSnapshot | undefined,
  currentCameraViewId: string
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "Select camera view",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.cameraView.none",
        field: "label",
        fallback: "Select camera view"
      })
    }
  ];
  if (snapshot) {
    for (const view of Object.values(snapshot.cameras)) {
      options.push({ value: view.id, label: view.name });
    }
  }
  if (currentCameraViewId && !options.some((option) => option.value === currentCameraViewId)) {
    options.push({ value: currentCameraViewId, label: currentCameraViewId });
  }
  return options;
}

function buildFollowTargetOptions(
  snapshot: SceneSnapshot | undefined,
  selfNodeId: string | undefined,
  currentTargetId: string
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "Select target object",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.targetNode.none",
        field: "label",
        fallback: "Select target object"
      })
    }
  ];
  if (snapshot) {
    for (const node of Object.values(snapshot.nodes)) {
      if (!isNodeMotionFollowTargetResolved(snapshot, selfNodeId ?? "", node.id)) continue;
      options.push({ value: node.id, label: formatNodePath(snapshot, node.id) });
    }
  }
  if (currentTargetId && !options.some((option) => option.value === currentTargetId)) {
    options.push({ value: currentTargetId, label: currentTargetId });
  }
  return options;
}

function formatNodePath(snapshot: Pick<SceneSnapshot, "nodes">, nodeId: string): string {
  const node = snapshot.nodes[nodeId];
  if (!node) return nodeId;
  const path = [node.name];
  let parentId = node.parentId;
  while (parentId && snapshot.nodes[parentId]) {
    const parent = snapshot.nodes[parentId]!;
    path.unshift(parent.name);
    parentId = parent.parentId;
  }
  return path.join(" / ");
}

function motionDescriptorOption<T extends string>(group: string, value: T, label: string, valueKey: string) {
  return {
    value,
    label,
    labelDescriptor: createDisplayMessageDescriptor({
      namespace: "inspector",
      path: `option.motion.${group}.${value}`,
      field: "label",
      fallback: label,
      values: { [valueKey]: value }
    })
  };
}

function createUniquePrefixedMotionId(prefix: string, motions: readonly NodeMotion[]): string {
  const used = new Set(motions.map((motion) => motion.id).filter((id): id is string => Boolean(id)));
  let index = 1;
  while (used.has(`${prefix}-${index}`)) {
    index += 1;
  }
  return `${prefix}-${index}`;
}

function createUniquePathMotionId(motions: readonly NodeMotion[]): string {
  return createUniquePrefixedMotionId("path", motions);
}

function createUniqueFlowMotionId(motions: readonly NodeMotion[]): string {
  return createUniquePrefixedMotionId("flow", motions);
}

function createUniqueUvMotionId(motions: readonly NodeMotion[]): string {
  return createUniquePrefixedMotionId("uv", motions);
}

function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildFlowMotionOptions(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  currentFlowMotionId: string | undefined,
  property: NodeMotionFlowMappingProperty
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "First flow motion on this object",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.flowMotion.auto",
        field: "label",
        fallback: "First flow motion on this object"
      })
    }
  ];
  const node = snapshot && nodeId ? snapshot.nodes[nodeId] : undefined;
  const flowTargets = getNodeMotions(node).filter(isNodeMotionFlowTarget);
  for (const flowMotion of flowTargets) {
    if (!flowMotion.id) continue;
    if (
      property === "flow-color" &&
      !supportsNodeMotionFlowColorTarget(flowMotion) &&
      flowMotion.id !== currentFlowMotionId
    ) {
      continue;
    }
    const isUv = flowMotion.kind === "uv-motion";
    options.push({
      value: flowMotion.id,
      label: isUv ? `UV motion (${flowMotion.id})` : `Flow indicator (${flowMotion.id})`,
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: isUv ? "option.motion.flowMotion.uvMotion" : "option.motion.flowMotion.flowIndicator",
        field: "label",
        fallback: isUv ? "UV motion ({id})" : "Flow indicator ({id})",
        values: { id: flowMotion.id }
      })
    });
  }
  if (currentFlowMotionId && !options.some((option) => option.value === currentFlowMotionId)) {
    options.push({ value: currentFlowMotionId, label: currentFlowMotionId });
  }
  return options;
}

function buildPathMotionOptions(
  snapshot: SceneSnapshot | undefined,
  nodeId: string | undefined,
  currentPathMotionId: string | undefined
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "First path on this object",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.pathMotion.auto",
        field: "label",
        fallback: "First path on this object"
      })
    }
  ];
  const node = snapshot && nodeId ? snapshot.nodes[nodeId] : undefined;
  const pathMotions = getNodeMotions(node).filter((entry): entry is PathMotion => entry.kind === "path");
  for (const pathMotion of pathMotions) {
    if (pathMotion.id) {
      options.push({ value: pathMotion.id, label: pathMotion.id });
    }
  }
  if (currentPathMotionId && !options.some((option) => option.value === currentPathMotionId)) {
    options.push({ value: currentPathMotionId, label: currentPathMotionId });
  }
  return options;
}

function motionPathTimingModeOption(mode: NodeMotionPathTimingMode) {
  const labels: Record<NodeMotionPathTimingMode, string> = {
    duration: "By duration",
    speed: "By speed"
  };
  return motionDescriptorOption("pathTimingMode", mode, labels[mode], "mode");
}

function motionPathForwardAxisOption(axis: NodeMotionPathForwardAxis) {
  const labels: Record<NodeMotionPathForwardAxis, string> = {
    "+z": "+Z",
    "-z": "-Z",
    "+x": "+X",
    "-x": "-X"
  };
  return motionDescriptorOption("forwardAxis", axis, labels[axis], "axis");
}

function motionFollowAxesOption(axes: NodeMotionFollowAxes) {
  const labels: Record<NodeMotionFollowAxes, string> = {
    xyz: "All axes (X, Y, Z)",
    xz: "Horizontal plane (X, Z)",
    xy: "X-Y plane",
    yz: "Y-Z plane",
    x: "X axis only",
    y: "Y axis only",
    z: "Z axis only"
  };
  return motionDescriptorOption("followAxes", axes, labels[axes], "axes");
}

function motionLookAtAxisOption(axis: NodeMotionLookAtAxis) {
  const labels: Record<NodeMotionLookAtAxis, string> = {
    all: "All axes (3D)",
    y: "Y axis only (horizontal)",
    x: "X axis only (pitch)",
    z: "Z axis only (roll)"
  };
  return motionDescriptorOption("lookAtAxis", axis, labels[axis], "axis");
}

function motionScanDirectionOption(direction: NodeMotionScanDirection) {
  const labels: Record<NodeMotionScanDirection, string> = {
    forward: "Forward (+)",
    reverse: "Reverse (-)"
  };
  return motionDescriptorOption("scanDirection", direction, labels[direction], "direction");
}

function motionFlowShapeOption(shape: NodeMotionFlowShape) {
  const labels: Record<NodeMotionFlowShape, string> = {
    "linear-plane": "Linear plane",
    "linear-cylinder": "Linear cylinder",
    "circular-cylinder": "Circular cylinder"
  };
  return motionDescriptorOption("flowShape", shape, labels[shape], "shape");
}

function motionFlowDirectionOption(direction: NodeMotionFlowDirection) {
  const labels: Record<NodeMotionFlowDirection, string> = {
    forward: "Forward (+)",
    reverse: "Reverse (-)"
  };
  return motionDescriptorOption("flowDirection", direction, labels[direction], "direction");
}

function motionUvSourceOption(source: NodeMotionUvSource) {
  const labels: Record<NodeMotionUvSource, string> = {
    preset: "Built-in pattern preset",
    texture: "Node texture"
  };
  return motionDescriptorOption("uvSource", source, labels[source], "source");
}

function motionUvTextureSlotOption(slot: NodeMotionUvTextureSlot) {
  const labels: Record<NodeMotionUvTextureSlot, string> = {
    map: "Base color map",
    emissiveMap: "Emissive map",
    alphaMap: "Alpha map"
  };
  return motionDescriptorOption("uvTextureSlot", slot, labels[slot], "slot");
}

function motionUvPresetOption(preset: NodeMotionUvPreset) {
  const labels: Record<NodeMotionUvPreset, string> = {
    water: "Water ripples",
    arrows: "Flow arrows",
    stripes: "Glowing stripes"
  };
  return motionDescriptorOption("uvPreset", preset, labels[preset], "preset");
}

function motionUvAxisOption(axis: NodeMotionUvAxis) {
  const labels: Record<NodeMotionUvAxis, string> = {
    u: "U",
    v: "V"
  };
  return motionDescriptorOption("uvAxis", axis, labels[axis], "axis");
}

function motionUvDirectionOption(direction: NodeMotionUvDirection) {
  const labels: Record<NodeMotionUvDirection, string> = {
    forward: "Forward (+)",
    reverse: "Reverse (-)"
  };
  return motionDescriptorOption("uvDirection", direction, labels[direction], "direction");
}

function motionUvActionOption(action: NodeMotionUvAction) {
  const labels: Record<NodeMotionUvAction, string> = {
    start: "Start flow",
    stop: "Stop flow",
    toggle: "Start / stop toggle"
  };
  return motionDescriptorOption("uvAction", action, labels[action], "action");
}

function motionKindOption(kind: NodeMotionKind) {
  const labels: Record<NodeMotionKind, string> = {
    "continuous-spin": "Continuous spin",
    "ping-pong-translation": "Ping-pong translation",
    "fixed-rotation": "Fixed-angle rotation",
    "one-way-translation": "One-way translation",
    "material-transition": "Material transition",
    scale: "Scale",
    path: "Path motion",
    follow: "Follow target",
    "look-at": "Look at target",
    "glb-clip": "GLB animation clip",
    explode: "Explode & reassemble",
    "scan-light": "Surface scan light",
    "flow-indicator": "Flow indicator",
    "uv-motion": "UV motion",
    particle: "Particle emitter",
    "camera-transition": "Camera transition",
    "data-mapping": "Real-time mapping"
  };
  return motionDescriptorOption("kind", kind, labels[kind], "kind");
}

function motionDataMappingPropertyOption(property: NodeMotionDataMappingProperty) {
  const labels: Record<NodeMotionDataMappingProperty, string> = {
    rotation: "Rotation angle (°)",
    position: "Position offset (units)",
    "path-progress": "Path progress (%)",
    "flow-speed": "Flow speed (cycles/s)",
    "flow-color": "Flow color"
  };
  return motionDescriptorOption("dataMappingProperty", property, labels[property], "property");
}

function motionDataOperatorOption(operator: NodeMotionDataOperator) {
  const labels: Record<NodeMotionDataOperator, string> = {
    gt: "Greater than (>)",
    gte: "At least (≥)",
    lt: "Less than (<)",
    lte: "At most (≤)",
    eq: "Equals (=)",
    ne: "Not equals (≠)",
    between: "Between"
  };
  return motionDescriptorOption("dataOperator", operator, labels[operator], "operator");
}

function motionMaterialPropertyOption(property: NodeMotionMaterialProperty) {
  const labels: Record<NodeMotionMaterialProperty, string> = {
    color: "Color",
    highlight: "Highlight",
    opacity: "Opacity"
  };
  return motionDescriptorOption("materialProperty", property, labels[property], "property");
}

function motionScaleOriginOption(origin: NodeMotionScaleOrigin) {
  const labels: Record<NodeMotionScaleOrigin, string> = {
    center: "Center",
    bottom: "Bottom",
    top: "Top",
    pivot: "Object pivot"
  };
  return motionDescriptorOption("scaleOrigin", origin, labels[origin], "origin");
}

function motionEasingOption(easing: NodeMotionEasing) {
  const labels: Record<NodeMotionEasing, string> = {
    linear: "Linear",
    "ease-in": "Ease in",
    "ease-out": "Ease out",
    "ease-in-out": "Ease in-out",
    "ease-out-back": "Ease out back",
    "ease-out-elastic": "Elastic"
  };
  return motionDescriptorOption("easing", easing, labels[easing], "easing");
}

function motionPlaybackModeOption(mode: NodeMotionPlaybackMode) {
  const labels: Record<NodeMotionPlaybackMode, string> = {
    once: "Once",
    loop: "Loop",
    "ping-pong": "Ping-pong"
  };
  return motionDescriptorOption("playbackMode", mode, labels[mode], "mode");
}

function motionEndBehaviorOption(behavior: NodeMotionEndBehavior) {
  const labels: Record<NodeMotionEndBehavior, string> = {
    hold: "Hold at end",
    reset: "Reset to start"
  };
  return motionDescriptorOption("endBehavior", behavior, labels[behavior], "behavior");
}

function motionTriggerOption(kind: NodeMotionTriggerKind) {
  const labels: Record<NodeMotionTriggerKind, string> = {
    click: "Click object",
    "scene-load": "On presentation enter",
    "data-condition": "Device data condition"
  };
  return motionDescriptorOption("trigger", kind, labels[kind], "kind");
}

function motionExplodeActionOption(action: NodeMotionExplodeAction) {
  const labels: Record<NodeMotionExplodeAction, string> = {
    toggle: "Explode / reassemble toggle",
    explode: "Explode only",
    reassemble: "Reassemble only"
  };
  return motionDescriptorOption("explodeAction", action, labels[action], "action");
}

function motionParticlePresetOption(preset: NodeMotionParticlePreset) {
  const labels: Record<NodeMotionParticlePreset, string> = {
    steam: "Steam",
    droplets: "Water droplets",
    smoke: "Smoke"
  };
  return motionDescriptorOption("particlePreset", preset, labels[preset], "preset");
}

function motionParticleActionOption(action: NodeMotionParticleAction) {
  const labels: Record<NodeMotionParticleAction, string> = {
    toggle: "Start / stop toggle",
    start: "Start emission",
    stop: "Stop emission"
  };
  return motionDescriptorOption("particleAction", action, labels[action], "action");
}

export const NODE_MOTION_INSPECTOR_MESSAGES = {
  en: {
    "inspector.motion.tab": "Motion",
    "inspector.motion.addMotion": "Add motion",
    "inspector.motion.pickerTitle": "Add motion",
    "inspector.motion.pickerSwitchTitle": "Change motion type",
    "inspector.motion.pickerSubtitle": "Preview motion effects visually and click to apply.",
    "inspector.motion.pickerSwitchSubtitle": "Preview motion effects visually and click to switch.",
    "inspector.motion.pickerEmptyTitle": "Choose a motion",
    "inspector.motion.pickerSearchPlaceholder": "Search motions (fan, door, water)...",
    "inspector.motion.pickerSearchLabel": "Search motions",
    "inspector.motion.pickerClearSearch": "Clear search",
    "inspector.motion.pickerClose": "Close",
    "inspector.motion.pickerNoResults": "No matching motions found.",
    "inspector.motion.pickerResetFilters": "Show all motions",
    "inspector.motion.pickerCategoryAll": "All",
    "inspector.motion.category.transform": "Transform",
    "inspector.motion.category.path-constraint": "Path & Target",
    "inspector.motion.category.visual-fx": "Visual FX",
    "inspector.motion.category.asset-view": "Model & View",
    "inspector.motion.category.data-driven": "Data-Driven",
    "inspector.motion.playingBadge": "Previewing",
    "inspector.motion.collapse": "Collapse motion settings",
    "inspector.motion.expand": "Expand motion settings",
    "inspector.motion.desc.continuous-spin": "Spins continuously around a local axis (fan, rotor).",
    "inspector.motion.desc.fixed-rotation": "Rotates smoothly to a set angle (door, valve).",
    "inspector.motion.desc.ping-pong-translation": "Slides back and forth along an axis (slider, piston).",
    "inspector.motion.desc.one-way-translation": "Moves smoothly to a target offset (cylinder, drawer).",
    "inspector.motion.desc.scale": "Scales from an anchor with pop or pulse easing.",
    "inspector.motion.desc.path": "Travels along custom waypoints with optional steering.",
    "inspector.motion.desc.follow": "Follows another object with offset and damping.",
    "inspector.motion.desc.look-at": "Turns continuously to aim at a target object.",
    "inspector.motion.desc.material-transition": "Animates color, emissive highlight, or opacity.",
    "inspector.motion.desc.scan-light": "Sweeps a glowing light band across the surface.",
    "inspector.motion.desc.flow-indicator": "Floats directional flow chevrons outside the object.",
    "inspector.motion.desc.uv-motion": "Scrolls water, arrows, or textures on mesh UVs.",
    "inspector.motion.desc.particle": "Emits steam, water droplets, or smoke particles.",
    "inspector.motion.desc.glb-clip": "Plays animation clips embedded in the GLB model.",
    "inspector.motion.desc.explode": "Separates sub-parts outward and reassembles cleanly.",
    "inspector.motion.desc.camera-transition": "Glides the viewport camera to a saved view.",
    "inspector.motion.desc.data-mapping": "Drives angle, position, or flow from live device data.",
    "inspector.motion.keywords.continuous-spin": "spin rotate fan blade motor rotor turbine wheel loop",
    "inspector.motion.keywords.fixed-rotation": "rotate angle door open close hinge valve flap latch",
    "inspector.motion.keywords.ping-pong-translation": "slide move back forth reciprocate piston shuttle conveyor",
    "inspector.motion.keywords.one-way-translation": "slide move shift extend cylinder drawer lift push",
    "inspector.motion.keywords.scale": "scale resize zoom pop bounce elastic pulse grow shrink",
    "inspector.motion.keywords.path": "path route spline waypoint agv patrol track vehicle",
    "inspector.motion.keywords.follow": "follow track chase tether attach damping target",
    "inspector.motion.keywords.look-at": "look aim point orient camera radar sensor turret",
    "inspector.motion.keywords.material-transition": "color alarm glow emissive highlight opacity fade transparent",
    "inspector.motion.keywords.scan-light": "scan light sweep beam laser highlight inspect",
    "inspector.motion.keywords.flow-indicator": "flow arrow chevron conveyor direction pipe stream",
    "inspector.motion.keywords.uv-motion": "uv texture scroll water ripple pipe bend liquid arrow",
    "inspector.motion.keywords.particle": "particle steam smoke droplet water spray mist exhaust",
    "inspector.motion.keywords.glb-clip": "glb gltf clip skeletal rig animation builtin model",
    "inspector.motion.keywords.explode": "explode disassemble assembly parts cutaway reassemble",
    "inspector.motion.keywords.camera-transition": "camera view focus zoom fly transition preset",
    "inspector.motion.keywords.data-mapping": "data realtime telemetry device iot sensor valve gauge bind",
    "inspector.motion.add": "Add continuous spin",
    "inspector.motion.addPingPong": "Add ping-pong translation",
    "inspector.motion.addFixedRotation": "Add fixed-angle rotation",
    "inspector.motion.addOneWayTranslation": "Add one-way translation",
    "inspector.motion.addMaterialTransition": "Add material transition",
    "inspector.motion.addScale": "Add scale",
    "inspector.motion.addPath": "Add path motion",
    "inspector.motion.addFollow": "Add follow target",
    "inspector.motion.addLookAt": "Add look-at target",
    "inspector.motion.addGlbClip": "Add GLB animation clip",
    "inspector.motion.addExplode": "Add explode & reassemble",
    "inspector.motion.addScanLight": "Add scan light",
    "inspector.motion.addFlowIndicator": "Add flow indicator",
    "inspector.motion.addUvMotion": "Add UV motion",
    "inspector.motion.addParticle": "Add particle emitter",
    "inspector.motion.addCameraTransition": "Add camera transition",
    "inspector.motion.addDataMapping": "Add real-time mapping",
    "inspector.motion.spin": "Continuous spin",
    "inspector.motion.pingPong": "Ping-pong translation",
    "inspector.motion.fixedRotation": "Fixed-angle rotation",
    "inspector.motion.oneWayTranslation": "One-way translation",
    "inspector.motion.materialTransition": "Material transition",
    "inspector.motion.scale": "Scale",
    "inspector.motion.path": "Path motion",
    "inspector.motion.follow": "Follow target",
    "inspector.motion.lookAt": "Look at target",
    "inspector.motion.glbClip": "GLB animation clip",
    "inspector.motion.explode": "Explode & reassemble",
    "inspector.motion.scanLight": "Surface scan light",
    "inspector.motion.flowIndicator": "Flow indicator",
    "inspector.motion.uvMotion": "UV motion",
    "inspector.motion.particle": "Particle emitter",
    "inspector.motion.cameraTransition": "Camera transition",
    "inspector.motion.dataMapping": "Real-time mapping",
    "inspector.motion.waypoints": "Waypoints",
    "inspector.motion.addWaypoint": "Add waypoint",
    "inspector.motion.removeWaypoint": "Remove waypoint {index}",
    "inspector.motion.waypointAxis": "Waypoint {index} {axis}",
    "inspector.motion.explodeParts": "Explode parts",
    "inspector.motion.addExplodePart": "Add part",
    "inspector.motion.explodePartNode": "Part {index}",
    "inspector.motion.explodePartDirectionAxis": "Part {index} direction {axis}",
    "inspector.motion.explodePartDistance": "Part {index} distance",
    "inspector.motion.removeExplodePart": "Remove part {index}",
    "inspector.motion.explodePartUnavailable": "Unavailable part",
    "inspector.motion.explodePartNotTransformable": "Cannot transform independently",
    "inspector.motion.flowColorRules": "Color rules",
    "inspector.motion.addFlowColorRule": "Add color rule",
    "inspector.motion.flowColorRuleOperator": "Rule {index} condition",
    "inspector.motion.flowColorRuleValue": "Rule {index} value",
    "inspector.motion.flowColorRuleMax": "Rule {index} upper bound",
    "inspector.motion.flowColorRuleColor": "Rule {index} color",
    "inspector.motion.removeFlowColorRule": "Remove color rule {index}",
    "inspector.motion.flowColorDirectHint": "No rules configured. Reads #rrggbb color strings directly from the selected field.",
    "inspector.motion.remove": "Remove",
    "inspector.motion.preview": "Preview",
    "inspector.motion.previewAll": "Preview all",
    "inspector.motion.stop": "Stop",
    "inspector.motion.playing": "Preview playing. Motion, transform, and material editing are locked.",
    "inspector.motion.unavailable": "Open a viewport to preview motion.",
    "inspector.motion.loading": "Waiting for the viewport to finish loading the scene.",
    "inspector.motion.asset-unavailable": "The model is unavailable for preview.",
    "inspector.motion.target-unresolved": "The GLB target could not be resolved for preview.",
    "inspector.motion.target-not-transformable": "The GLB target cannot be transformed independently.",
    "inspector.motion.material-unsupported": "This object has no compatible mesh material for the selected material transition.",
    "inspector.motion.mesh-unsupported": "This object has no mesh geometry available for this visual effect.",
    "inspector.motion.uv-missing": "This object has no vertex UV coordinates for UV motion. Use Flow indicator instead.",
    "inspector.motion.texture-missing": "This object has no valid texture in the selected texture slot for UV motion. Assign a texture in the Material panel or switch to Built-in pattern preset.",
    "inspector.motion.material-slot-unresolved": "The selected material slot could not be resolved in the current asset. Choose another scope or restore the asset.",
    "inspector.motion.path-missing": "The referenced path motion is missing. Add a path motion on this object or choose another path.",
    "inspector.motion.flow-missing": "The referenced flow motion is missing. Add a flow indicator or UV motion on this object or choose another one.",
    "inspector.motion.flow-color-texture-unsupported": "Flow color mapping only applies to flow indicators and built-in pattern preset UV motions. Color overrides are ignored in Node texture mode to keep material color control clean.",
    "inspector.motion.target-missing": "The referenced target object is currently unavailable. Restore it or choose another target.",
    "inspector.motion.clip-missing": "The referenced GLB animation clip is unavailable in the current model. Restore the asset or choose another clip.",
    "inspector.motion.part-missing": "One or more explode parts are currently unavailable or cannot be transformed independently. Restore or replace them.",
    "inspector.motion.camera-missing": "The referenced camera view is missing. Restore it or choose another saved camera view.",
    "inspector.motion.trigger-target-missing": "The configured trigger object is missing. Choose another object or restore it.",
    "inspector.motion.data-binding-missing": "The referenced device binding is missing. Bind the model node or choose another data source.",
    "inspector.motion.data-connection-missing": "The data source for this device binding is missing. Restore the data source or rebind the node.",
    "inspector.motion.data-endpoints-incomplete": "The bound data source must configure both device list and real-time device endpoints.",
    "inspector.motion.data-source-unresolved": "The referenced imported child node is unresolved after GLB replacement. Repair the asset or choose another data source.",
    "inspector.motion.data-fields-loading": "Loading real-time device fields...",
    "inspector.motion.data-fields-unavailable": "Real-time device fields have not loaded yet. Saved field keys remain editable; refresh to discover available fields.",
    "inspector.motion.data-fields-offline": "Device real-time endpoint is currently unavailable. Saved field keys are preserved and remain editable.",
    "inspector.motion.data-device-missing": "The bound device was not returned in the latest real-time response. Saved field keys remain editable.",
    "inspector.motion.data-field-omitted": "This saved field is not present in the latest device response. Refresh or select another field.",
    "inspector.motion.data-fields-refresh": "Refresh fields",
    "inspector.motion.invalidSpeed": "Enter a finite, nonzero speed. Use a negative value to reverse direction.",
    "inspector.motion.invalidDegrees": "Enter a finite target angle. Use 0 to return to the edit pose or a negative value to rotate in the opposite direction.",
    "inspector.motion.invalidDistance": "Enter a finite, nonzero distance. Use a negative value to move in the opposite direction.",
    "inspector.motion.invalidOneWayDistance": "Enter a finite distance. Use 0 to return to the edit position or a negative value to move in the opposite direction.",
    "inspector.motion.invalidDuration": "Enter a finite duration greater than zero.",
    "inspector.motion.invalidDelay": "Enter a finite delay of zero or greater.",
    "inspector.motion.invalidColor": "Enter a valid #rrggbb color.",
    "inspector.motion.invalidEmissiveIntensity": "Enter a finite highlight intensity of zero or greater.",
    "inspector.motion.invalidOpacity": "Enter a finite opacity between 0 and 1.",
    "inspector.motion.invalidScale": "Enter a finite scale factor of zero or greater.",
    "inspector.motion.invalidPathSpeed": "Enter a finite path speed greater than zero.",
    "inspector.motion.invalidProgress": "Enter a progress percentage between 0 and 100.",
    "inspector.motion.invalidWaypoint": "Enter finite X, Y, Z coordinates for the waypoint.",
    "inspector.motion.invalidOffset": "Enter a finite offset value.",
    "inspector.motion.invalidDamping": "Enter a finite damping of zero or greater.",
    "inspector.motion.invalidTargetNode": "Select a different scene object as the target.",
    "inspector.motion.invalidClipSpeed": "Enter a finite playback speed greater than zero.",
    "inspector.motion.invalidRepetitions": "Enter 0 for infinite looping or a positive integer loop count.",
    "inspector.motion.invalidStagger": "Enter a finite stagger interval of zero or greater.",
    "inspector.motion.invalidPartDirection": "Enter a nonzero 3D direction vector for the part.",
    "inspector.motion.invalidPartDistance": "Enter a finite distance of zero or greater.",
    "inspector.motion.invalidBandLength": "Enter a band length percentage greater than 0 and up to 100.",
    "inspector.motion.invalidScanSpeed": "Enter a finite scan speed greater than zero.",
    "inspector.motion.invalidFlowSpeed": "Enter a finite flow speed of zero or greater.",
    "inspector.motion.invalidUvSpeed": "Enter a finite UV flow speed of zero or greater.",
    "inspector.motion.invalidUvRepeat": "Enter a finite repeat value greater than zero.",
    "inspector.motion.invalidEmissionRange": "Enter a finite emission range of zero or greater.",
    "inspector.motion.invalidParticleCount": "Enter an integer particle count between 1 and 2000.",
    "inspector.motion.invalidParticleLifetime": "Enter a finite particle lifetime greater than zero.",
    "inspector.motion.invalidParticleSpeed": "Enter a finite particle speed of zero or greater.",
    "inspector.motion.invalidParticleDirection": "Enter a nonzero 3D emission direction vector.",
    "inspector.motion.invalidDataRange": "Enter a finite input range where min and max differ.",
    "inspector.motion.invalidDataOutput": "Enter a finite output bound.",
    "inspector.motion.invalidDataValue": "Enter a valid comparison value for the selected field.",
    "inspector.motion.invalidDataMax": "Enter a finite upper bound greater than or equal to the lower bound.",
    "inspector.motion.invalidDataProperty": "Enter a valid device field key.",
    "inspector.motion.editFailed": "Could not apply the motion edit.",
    "inspector.field.motion.kind.label": "Motion type",
    "inspector.field.motion.axis.label": "Local axis",
    "inspector.field.motion.parentAxis.label": "Parent axis",
    "inspector.field.motion.speed.label": "Speed (°/s)",
    "inspector.field.motion.degrees.label": "Target angle (°)",
    "inspector.field.motion.distance.label": "Distance (units)",
    "inspector.field.motion.duration.label": "One-way duration (s)",
    "inspector.field.motion.fixedDuration.label": "Duration (s)",
    "inspector.field.motion.easing.label": "Easing",
    "inspector.field.motion.materialProperty.label": "Material property",
    "inspector.field.motion.color.label": "Target color",
    "inspector.field.motion.emissiveIntensity.label": "Highlight intensity",
    "inspector.field.motion.opacity.label": "Target opacity",
    "inspector.field.motion.fromScale.label": "Start scale",
    "inspector.field.motion.toScale.label": "Target scale",
    "inspector.field.motion.scaleOrigin.label": "Scale origin",
    "inspector.field.motion.pathTimingMode.label": "Timing mode",
    "inspector.field.motion.pathSpeed.label": "Speed (units/s)",
    "inspector.field.motion.startProgress.label": "Start progress (%)",
    "inspector.field.motion.endProgress.label": "End progress (%)",
    "inspector.field.motion.orientToPath.label": "Orient along path",
    "inspector.field.motion.forwardAxis.label": "Forward axis",
    "inspector.field.motion.lookAtForwardAxis.label": "Forward axis",
    "inspector.field.motion.pathMotion.label": "Target path",
    "inspector.field.motion.targetNode.label": "Target object",
    "inspector.field.motion.followAxes.label": "Follow axes",
    "inspector.field.motion.offsetX.label": "Offset X",
    "inspector.field.motion.offsetY.label": "Offset Y",
    "inspector.field.motion.offsetZ.label": "Offset Z",
    "inspector.field.motion.lookAtAxis.label": "Rotation axis",
    "inspector.field.motion.damping.label": "Damping (s)",
    "inspector.field.motion.clip.label": "Animation clip",
    "inspector.field.motion.clipSpeed.label": "Playback speed",
    "inspector.field.motion.repetitions.label": "Loop count (0 = infinite)",
    "inspector.field.motion.explodeAction.label": "Action",
    "inspector.field.motion.stagger.label": "Part stagger (s)",
    "inspector.field.motion.scanDirection.label": "Scan direction",
    "inspector.field.motion.bandLength.label": "Band length (%)",
    "inspector.field.motion.scanSpeed.label": "Scan speed (cycles/s)",
    "inspector.field.motion.flowShape.label": "Flow shape",
    "inspector.field.motion.flowDirection.label": "Flow direction",
    "inspector.field.motion.flowSpeed.label": "Flow speed (cycles/s)",
    "inspector.field.motion.flowMotion.label": "Target flow motion",
    "inspector.field.motion.uvSource.label": "Pattern source",
    "inspector.field.motion.uvMaterialSlot.label": "Target scope",
    "inspector.field.motion.uvPreset.label": "Pattern preset",
    "inspector.field.motion.uvTextureSlot.label": "Texture slot",
    "inspector.field.motion.uvAxis.label": "Flow axis",
    "inspector.field.motion.uvDirection.label": "Flow direction",
    "inspector.field.motion.uvSpeed.label": "Flow speed (cycles/s)",
    "inspector.field.motion.uvRepeatAlong.label": "Repeat along flow",
    "inspector.field.motion.uvRepeatAcross.label": "Repeat across flow",
    "inspector.field.motion.uvColor.label": "Pattern color",
    "inspector.field.motion.uvOpacity.label": "Opacity",
    "inspector.field.motion.uvAction.label": "Playback action",
    "inspector.field.motion.particlePreset.label": "Particle type",
    "inspector.field.motion.particleAction.label": "Emission action",
    "inspector.field.motion.emissionRange.label": "Emission range (units)",
    "inspector.field.motion.particleCount.label": "Particle count",
    "inspector.field.motion.particleLifetime.label": "Lifetime (s)",
    "inspector.field.motion.particleSpeed.label": "Speed (units/s)",
    "inspector.field.motion.directionX.label": "Direction X",
    "inspector.field.motion.directionY.label": "Direction Y",
    "inspector.field.motion.directionZ.label": "Direction Z",
    "inspector.field.motion.cameraView.label": "Target camera view",
    "inspector.field.motion.playbackMode.label": "Playback",
    "inspector.field.motion.delay.label": "Start delay (s)",
    "inspector.field.motion.endBehavior.label": "End behavior",
    "inspector.field.motion.trigger.label": "Trigger",
    "inspector.field.motion.triggerTarget.label": "Trigger object",
    "inspector.field.motion.dataSourceNode.label": "Data source object",
    "inspector.field.motion.dataProperty.label": "Device field",
    "inspector.field.motion.dataOperator.label": "Condition",
    "inspector.field.motion.dataValue.label": "Threshold",
    "inspector.field.motion.dataMax.label": "Upper bound",
    "inspector.field.motion.dataMappingProperty.label": "Target property",
    "inspector.field.motion.inputMin.label": "Input min",
    "inspector.field.motion.inputMax.label": "Input max",
    "inspector.field.motion.outputMin.label": "Output min",
    "inspector.field.motion.outputMax.label": "Output max",
    "inspector.field.motion.clamp.label": "Clamp to range",
    "inspector.option.motion.kind.continuous-spin.label": "Continuous spin",
    "inspector.option.motion.kind.ping-pong-translation.label": "Ping-pong translation",
    "inspector.option.motion.kind.fixed-rotation.label": "Fixed-angle rotation",
    "inspector.option.motion.kind.one-way-translation.label": "One-way translation",
    "inspector.option.motion.kind.material-transition.label": "Material transition",
    "inspector.option.motion.kind.scale.label": "Scale",
    "inspector.option.motion.kind.path.label": "Path motion",
    "inspector.option.motion.kind.follow.label": "Follow target",
    "inspector.option.motion.kind.look-at.label": "Look at target",
    "inspector.option.motion.kind.glb-clip.label": "GLB animation clip",
    "inspector.option.motion.kind.explode.label": "Explode & reassemble",
    "inspector.option.motion.kind.scan-light.label": "Surface scan light",
    "inspector.option.motion.kind.flow-indicator.label": "Flow indicator",
    "inspector.option.motion.kind.uv-motion.label": "UV motion",
    "inspector.option.motion.kind.particle.label": "Particle emitter",
    "inspector.option.motion.kind.camera-transition.label": "Camera transition",
    "inspector.option.motion.kind.data-mapping.label": "Real-time mapping",
    "inspector.option.motion.particlePreset.steam.label": "Steam",
    "inspector.option.motion.particlePreset.droplets.label": "Water droplets",
    "inspector.option.motion.particlePreset.smoke.label": "Smoke",
    "inspector.option.motion.particleAction.toggle.label": "Start / stop toggle",
    "inspector.option.motion.particleAction.start.label": "Start emission",
    "inspector.option.motion.particleAction.stop.label": "Stop emission",
    "inspector.option.motion.scanDirection.forward.label": "Forward (+)",
    "inspector.option.motion.scanDirection.reverse.label": "Reverse (-)",
    "inspector.option.motion.flowShape.linear-plane.label": "Linear plane",
    "inspector.option.motion.flowShape.linear-cylinder.label": "Linear cylinder",
    "inspector.option.motion.flowShape.circular-cylinder.label": "Circular cylinder",
    "inspector.option.motion.flowDirection.forward.label": "Forward (+)",
    "inspector.option.motion.flowDirection.reverse.label": "Reverse (-)",
    "inspector.option.motion.flowMotion.auto.label": "First flow motion on this object",
    "inspector.option.motion.flowMotion.flowIndicator.label": "Flow indicator ({id})",
    "inspector.option.motion.flowMotion.uvMotion.label": "UV motion ({id})",
    "inspector.option.motion.uvSource.preset.label": "Built-in pattern preset",
    "inspector.option.motion.uvSource.texture.label": "Node texture",
    "inspector.option.motion.uvMaterialSlot.all.label": "All meshes",
    "inspector.option.motion.uvMaterialSlot.unresolved.label": "Unresolved slot ({slot})",
    "inspector.option.motion.uvTextureSlot.map.label": "Base color map",
    "inspector.option.motion.uvTextureSlot.emissiveMap.label": "Emissive map",
    "inspector.option.motion.uvTextureSlot.alphaMap.label": "Alpha map",
    "inspector.option.motion.uvPreset.water.label": "Water ripples",
    "inspector.option.motion.uvPreset.arrows.label": "Flow arrows",
    "inspector.option.motion.uvPreset.stripes.label": "Glowing stripes",
    "inspector.option.motion.uvAxis.u.label": "U",
    "inspector.option.motion.uvAxis.v.label": "V",
    "inspector.option.motion.uvDirection.forward.label": "Forward (+)",
    "inspector.option.motion.uvDirection.reverse.label": "Reverse (-)",
    "inspector.option.motion.uvAction.start.label": "Start flow",
    "inspector.option.motion.uvAction.stop.label": "Stop flow",
    "inspector.option.motion.uvAction.toggle.label": "Start / stop toggle",
    "inspector.option.motion.explodeAction.toggle.label": "Explode / reassemble toggle",
    "inspector.option.motion.explodeAction.explode.label": "Explode only",
    "inspector.option.motion.explodeAction.reassemble.label": "Reassemble only",
    "inspector.option.motion.clip.none.label": "Select animation clip",
    "inspector.option.motion.targetNode.none.label": "Select target object",
    "inspector.option.motion.cameraView.none.label": "Select camera view",
    "inspector.option.motion.followAxes.xyz.label": "All axes (X, Y, Z)",
    "inspector.option.motion.followAxes.xz.label": "Horizontal plane (X, Z)",
    "inspector.option.motion.followAxes.xy.label": "X-Y plane",
    "inspector.option.motion.followAxes.yz.label": "Y-Z plane",
    "inspector.option.motion.followAxes.x.label": "X axis only",
    "inspector.option.motion.followAxes.y.label": "Y axis only",
    "inspector.option.motion.followAxes.z.label": "Z axis only",
    "inspector.option.motion.lookAtAxis.all.label": "All axes (3D)",
    "inspector.option.motion.lookAtAxis.y.label": "Y axis only (horizontal)",
    "inspector.option.motion.lookAtAxis.x.label": "X axis only (pitch)",
    "inspector.option.motion.lookAtAxis.z.label": "Z axis only (roll)",
    "inspector.option.motion.dataMappingProperty.rotation.label": "Rotation angle (°)",
    "inspector.option.motion.dataMappingProperty.position.label": "Position offset (units)",
    "inspector.option.motion.dataMappingProperty.path-progress.label": "Path progress (%)",
    "inspector.option.motion.dataMappingProperty.flow-speed.label": "Flow speed (cycles/s)",
    "inspector.option.motion.dataMappingProperty.flow-color.label": "Flow color",
    "inspector.option.motion.pathTimingMode.duration.label": "By duration",
    "inspector.option.motion.pathTimingMode.speed.label": "By speed",
    "inspector.option.motion.forwardAxis.+z.label": "+Z",
    "inspector.option.motion.forwardAxis.-z.label": "-Z",
    "inspector.option.motion.forwardAxis.+x.label": "+X",
    "inspector.option.motion.forwardAxis.-x.label": "-X",
    "inspector.option.motion.pathMotion.auto.label": "First path on this object",
    "inspector.option.motion.dataOperator.gt.label": "Greater than (>)",
    "inspector.option.motion.dataOperator.gte.label": "At least (≥)",
    "inspector.option.motion.dataOperator.lt.label": "Less than (<)",
    "inspector.option.motion.dataOperator.lte.label": "At most (≤)",
    "inspector.option.motion.dataOperator.eq.label": "Equals (=)",
    "inspector.option.motion.dataOperator.ne.label": "Not equals (≠)",
    "inspector.option.motion.dataOperator.between.label": "Between",
    "inspector.option.motion.dataProperty.runningStatus.label": "Running status",
    "inspector.option.motion.boolean.true.label": "True",
    "inspector.option.motion.boolean.false.label": "False",
    "inspector.option.motion.materialProperty.color.label": "Color",
    "inspector.option.motion.materialProperty.highlight.label": "Highlight",
    "inspector.option.motion.materialProperty.opacity.label": "Opacity",
    "inspector.option.motion.scaleOrigin.center.label": "Center",
    "inspector.option.motion.scaleOrigin.bottom.label": "Bottom",
    "inspector.option.motion.scaleOrigin.top.label": "Top",
    "inspector.option.motion.scaleOrigin.pivot.label": "Object pivot",
    "inspector.option.motion.easing.linear.label": "Linear",
    "inspector.option.motion.easing.ease-in.label": "Ease in",
    "inspector.option.motion.easing.ease-out.label": "Ease out",
    "inspector.option.motion.easing.ease-in-out.label": "Ease in-out",
    "inspector.option.motion.easing.ease-out-back.label": "Ease out back",
    "inspector.option.motion.easing.ease-out-elastic.label": "Elastic",
    "inspector.option.motion.playbackMode.once.label": "Once",
    "inspector.option.motion.playbackMode.loop.label": "Loop",
    "inspector.option.motion.playbackMode.ping-pong.label": "Ping-pong",
    "inspector.option.motion.endBehavior.hold.label": "Hold at end",
    "inspector.option.motion.endBehavior.reset.label": "Reset to start",
    "inspector.option.motion.trigger.click.label": "Click object",
    "inspector.option.motion.trigger.scene-load.label": "On presentation enter",
    "inspector.option.motion.trigger.data-condition.label": "Device data condition",
    "inspector.option.motion.triggerTarget.self.label": "Current object",
    "problem.dataConfigProblem.configMotionBindingMissing.detail": "Motion on node {nodeId} requires a device binding on node {sourceNodeId}.",
    "problem.dataConfigProblem.configMotionSourceUnresolved.detail": "Motion on node {nodeId} references unresolved imported node {sourceNodeId}, which requires repair after GLB replacement.",
    "problem.dataConfigProblem.configMotionPathMissing.detail": "Path progress mapping on node {nodeId} requires a configured path motion ({pathMotionId}).",
    "problem.dataConfigProblem.configMotionTargetMissing.detail": "Motion on node {nodeId} references target {targetNodeId}, which is currently unavailable.",
    "problem.dataConfigProblem.configMotionClipMissing.detail": "Motion on node {nodeId} references GLB animation clip {clipRef}, which is not available in the current asset.",
    "problem.dataConfigProblem.configMotionPartMissing.detail": "Explode motion on node {nodeId} references part {partNodeId}, which is currently unavailable.",
    "problem.dataConfigProblem.configMotionFlowMissing.detail": "Flow mapping on node {nodeId} requires a configured flow indicator or UV motion ({flowMotionId}).",
    "problem.dataConfigProblem.configMotionCameraMissing.detail": "Camera transition on node {nodeId} references camera view {cameraViewId}, which is not part of the saved camera views.",
    "problem.motionGlbClip.missing.title": "GLB animation clip is unavailable",
    "problem.motionGlbClip.missing.detail": "Motion on node {nodeId} references GLB animation clip {clipRef}, which is not available in the loaded asset.",
    "problem.motionExplodePart.unresolved.title": "Explode part could not be resolved",
    "problem.motionExplodePart.unresolved.detail": "Explode motion on node {nodeId} references part {partNodeId}, which could not be resolved in the loaded scene.",
    "problem.motionExplodePart.notTransformable.title": "Explode part cannot be transformed independently",
    "problem.motionExplodePart.notTransformable.detail": "Explode motion on node {nodeId} references part {partNodeId}, which cannot be transformed independently.",
    "problem.motionUv.missingUv.title": "UV motion requires vertex UV coordinates",
    "problem.motionUv.missingUv.detail": "UV motion on node {nodeId} was skipped because its mesh geometry has no vertex UV coordinates. Use Flow indicator instead.",
    "problem.motionUv.missingTexture.title": "UV motion requires a target texture",
    "problem.motionUv.missingTexture.map.detail": "UV motion on node {nodeId} was skipped because no mesh has a valid texture in Base color map. Assign a texture or switch to Built-in pattern preset.",
    "problem.motionUv.missingTexture.emissiveMap.detail": "UV motion on node {nodeId} was skipped because no mesh has a valid texture in Emissive map. Assign a texture or switch to Built-in pattern preset.",
    "problem.motionUv.missingTexture.alphaMap.detail": "UV motion on node {nodeId} was skipped because no mesh has a valid texture in Alpha map. Assign a texture or switch to Built-in pattern preset.",
    "problem.motionUv.noMesh.title": "UV motion requires mesh geometry",
    "problem.motionUv.noMesh.detail": "UV motion on node {nodeId} was skipped because this object has no renderable mesh geometry.",
    "problem.motionUv.materialSlotUnresolved.title": "UV motion material slot is unresolved",
    "problem.motionUv.materialSlotUnresolved.detail": "UV motion on node {nodeId} references material slot {materialSlotKey}, which could not be resolved in the current asset."
  },
  "zh-CN": {
    "inspector.motion.tab": "动效",
    "inspector.motion.addMotion": "添加动效",
    "inspector.motion.pickerTitle": "添加动效",
    "inspector.motion.pickerSwitchTitle": "切换动效类型",
    "inspector.motion.pickerSubtitle": "浏览下方动态示意，点击即可添加到当前对象。",
    "inspector.motion.pickerSwitchSubtitle": "浏览下方动态示意，点击即可切换当前动效类型。",
    "inspector.motion.pickerEmptyTitle": "选择动效效果",
    "inspector.motion.pickerSearchPlaceholder": "搜索动效（如：风扇、开门、水流）...",
    "inspector.motion.pickerSearchLabel": "搜索动效",
    "inspector.motion.pickerClearSearch": "清空搜索",
    "inspector.motion.pickerClose": "关闭",
    "inspector.motion.pickerNoResults": "未找到匹配的动效。",
    "inspector.motion.pickerResetFilters": "查看全部动效",
    "inspector.motion.pickerCategoryAll": "全部",
    "inspector.motion.category.transform": "基础变换",
    "inspector.motion.category.path-constraint": "路径与约束",
    "inspector.motion.category.visual-fx": "外观与特效",
    "inspector.motion.category.asset-view": "模型与视角",
    "inspector.motion.category.data-driven": "数据驱动",
    "inspector.motion.playingBadge": "预览中",
    "inspector.motion.collapse": "收起动效参数",
    "inspector.motion.expand": "展开动效参数",
    "inspector.motion.desc.continuous-spin": "绕局部轴匀速持续旋转，适合风扇、电机转子",
    "inspector.motion.desc.fixed-rotation": "按缓动旋转到设定角度，适合开关门、阀门",
    "inspector.motion.desc.ping-pong-translation": "沿父级轴循环往返平移，适合滑台、往复活塞",
    "inspector.motion.desc.one-way-translation": "沿父级轴单向平移到位，适合气缸、抽屉",
    "inspector.motion.desc.scale": "围绕原点缩放或弹性脉冲，适合标记弹入、呼吸",
    "inspector.motion.desc.path": "沿自定义路径点行驶，可随路线转向，适合 AGV",
    "inspector.motion.desc.follow": "带偏移与阻尼平滑跟随目标，适合标签、随动件",
    "inspector.motion.desc.look-at": "自动转向始终瞄准目标对象，适合摄像头、雷达",
    "inspector.motion.desc.material-transition": "平滑过渡颜色、自发光或透明，适合告警、透视",
    "inspector.motion.desc.scan-light": "沿对象表面扫过发光扫描带，适合巡检高亮",
    "inspector.motion.desc.flow-indicator": "在对象外围悬浮流动箭头，适合输送带、无 UV 管路",
    "inspector.motion.desc.uv-motion": "贴合表面滚动水流或贴图，适合弯管介质流动",
    "inspector.motion.desc.particle": "持续发射蒸汽、水滴或烟雾，适合排气与喷淋",
    "inspector.motion.desc.glb-clip": "播放模型自带的骨骼或变形动画片段",
    "inspector.motion.desc.explode": "将内部零件错峰拆解展开并复原，展示结构",
    "inspector.motion.desc.camera-transition": "平滑运镜切换至已保存相机视角，聚焦特写",
    "inspector.motion.desc.data-mapping": "按设备实时读数驱动角度、位移、进度或流向",
    "inspector.motion.keywords.continuous-spin": "自转 旋转 风扇 叶片 电机 转子 循环 spin rotate fan",
    "inspector.motion.keywords.fixed-rotation": "定角 旋转 开门 关门 门 翻盖 阀门 铰链 door rotate valve",
    "inspector.motion.keywords.ping-pong-translation": "往返 来回 移动 平移 滑台 活塞 伸缩 slider piston",
    "inspector.motion.keywords.one-way-translation": "单程 移动 平移 气缸 伸出 抽屉 升降 cylinder drawer",
    "inspector.motion.keywords.scale": "缩放 放大 缩小 弹入 脉冲 呼吸 弹性 scale bounce pulse",
    "inspector.motion.keywords.path": "路径 轨迹 路线 巡检 小车 航点 agv path waypoint",
    "inspector.motion.keywords.follow": "跟随 追踪 阻尼 偏移 随动 标签 follow track",
    "inspector.motion.keywords.look-at": "朝向 瞄准 盯住 转向 摄像头 雷达 探头 look aim camera",
    "inspector.motion.keywords.material-transition": "材质 变色 颜色 告警 高亮 发光 透明 渐隐 color glow opacity",
    "inspector.motion.keywords.scan-light": "扫光 扫描 光带 巡检 科技 发光 scan light laser",
    "inspector.motion.keywords.flow-indicator": "流向 箭头 指示 输送带 管道 介质 流动 flow chevron",
    "inspector.motion.keywords.uv-motion": "uv 贴图 纹理 水流 波纹 弯管 管道 液体 滚动 water pipe",
    "inspector.motion.keywords.particle": "粒子 蒸汽 水滴 烟雾 喷淋 排气 冷却塔 steam smoke droplet",
    "inspector.motion.keywords.glb-clip": "glb gltf 片段 骨骼 模型 动画 自带 clip animation",
    "inspector.motion.keywords.explode": "爆炸 展开 拆解 复原 零件 结构 装配 explode parts",
    "inspector.motion.keywords.camera-transition": "相机 视角 镜头 运镜 切换 聚焦 特写 camera view focus",
    "inspector.motion.keywords.data-mapping": "实时 数据 映射 设备 遥测 绑定 阀门 开度 仪表 data iot valve",
    "inspector.motion.add": "添加持续自转",
    "inspector.motion.addPingPong": "添加往返移动",
    "inspector.motion.addFixedRotation": "添加定角旋转",
    "inspector.motion.addOneWayTranslation": "添加单程移动",
    "inspector.motion.addMaterialTransition": "添加材质过渡",
    "inspector.motion.addScale": "添加缩放",
    "inspector.motion.addPath": "添加沿路径移动",
    "inspector.motion.addFollow": "添加跟随目标",
    "inspector.motion.addLookAt": "添加朝向目标",
    "inspector.motion.addGlbClip": "添加 GLB 动画片段",
    "inspector.motion.addExplode": "添加部件展开与复原",
    "inspector.motion.addScanLight": "添加表面扫光",
    "inspector.motion.addFlowIndicator": "添加流向指示",
    "inspector.motion.addUvMotion": "添加 UV 动效",
    "inspector.motion.addParticle": "添加粒子发射",
    "inspector.motion.addCameraTransition": "添加相机切换",
    "inspector.motion.addDataMapping": "添加实时映射",
    "inspector.motion.spin": "持续自转",
    "inspector.motion.pingPong": "往返移动",
    "inspector.motion.fixedRotation": "定角旋转",
    "inspector.motion.oneWayTranslation": "单程移动",
    "inspector.motion.materialTransition": "材质过渡",
    "inspector.motion.scale": "缩放",
    "inspector.motion.path": "沿路径移动",
    "inspector.motion.follow": "跟随目标",
    "inspector.motion.lookAt": "朝向目标",
    "inspector.motion.glbClip": "GLB 动画片段",
    "inspector.motion.explode": "部件展开与复原",
    "inspector.motion.scanLight": "表面扫光",
    "inspector.motion.flowIndicator": "流向指示",
    "inspector.motion.uvMotion": "UV 动效",
    "inspector.motion.particle": "粒子发射",
    "inspector.motion.cameraTransition": "相机切换",
    "inspector.motion.dataMapping": "实时映射",
    "inspector.motion.waypoints": "路径点",
    "inspector.motion.addWaypoint": "添加路径点",
    "inspector.motion.removeWaypoint": "移除路径点 {index}",
    "inspector.motion.waypointAxis": "路径点 {index} {axis}",
    "inspector.motion.explodeParts": "展开部件",
    "inspector.motion.addExplodePart": "添加部件",
    "inspector.motion.explodePartNode": "部件 {index}",
    "inspector.motion.explodePartDirectionAxis": "部件 {index} 方向 {axis}",
    "inspector.motion.explodePartDistance": "部件 {index} 距离",
    "inspector.motion.removeExplodePart": "移除部件 {index}",
    "inspector.motion.explodePartUnavailable": "部件不可用",
    "inspector.motion.explodePartNotTransformable": "无法独立变换",
    "inspector.motion.flowColorRules": "颜色规则",
    "inspector.motion.addFlowColorRule": "添加颜色规则",
    "inspector.motion.flowColorRuleOperator": "规则 {index} 条件",
    "inspector.motion.flowColorRuleValue": "规则 {index} 阈值",
    "inspector.motion.flowColorRuleMax": "规则 {index} 区间上限",
    "inspector.motion.flowColorRuleColor": "规则 {index} 颜色",
    "inspector.motion.removeFlowColorRule": "移除颜色规则 {index}",
    "inspector.motion.flowColorDirectHint": "未配置规则时，直接读取所选字段的 #rrggbb 颜色值。",
    "inspector.motion.remove": "移除",
    "inspector.motion.preview": "预览",
    "inspector.motion.previewAll": "预览全部",
    "inspector.motion.stop": "停止",
    "inspector.motion.playing": "正在预览。动效参数、变换和材质编辑已锁定。",
    "inspector.motion.unavailable": "打开视口后即可预览动效。",
    "inspector.motion.loading": "正在等待视口加载场景。",
    "inspector.motion.asset-unavailable": "模型暂不可用，无法预览。",
    "inspector.motion.target-unresolved": "无法解析 GLB 子节点，暂时无法预览。",
    "inspector.motion.target-not-transformable": "此 GLB 子节点无法独立变换。",
    "inspector.motion.material-unsupported": "该对象没有支持当前材质过渡的网格材质。",
    "inspector.motion.mesh-unsupported": "该对象没有可用于此视觉效果的网格几何。",
    "inspector.motion.uv-missing": "该对象的网格缺少顶点 UV 坐标，无法播放 UV 动效，可改用流向指示。",
    "inspector.motion.texture-missing": "该对象在所选贴图槽上没有有效贴图，无法滚动自身贴图。请在材质面板挂载贴图或改用内置图案预设。",
    "inspector.motion.material-slot-unresolved": "所选材质槽在当前资产中无法解析，播放时已安全跳过。请切换作用范围或修复资产。",
    "inspector.motion.path-missing": "引用的路径动效缺失，请先为该对象添加沿路径移动或重新选择路径。",
    "inspector.motion.flow-missing": "引用的流向动效缺失，请先为该对象添加流向指示或 UV 动效，或重新选择目标。",
    "inspector.motion.flow-color-texture-unsupported": "流向颜色映射仅适用于流向指示与「内置图案预设」模式的 UV 动效。目标处于「节点自身贴图」模式时将忽略颜色覆盖，以保持原材质颜色控制权纯净。",
    "inspector.motion.target-missing": "引用的目标对象暂时不可用，请恢复该对象或重新选择目标。",
    "inspector.motion.clip-missing": "引用的 GLB 动画片段在当前模型中不可用，请恢复资源或重新选择片段。",
    "inspector.motion.part-missing": "有一个或多个展开部件暂时无法解析或无法独立变换，请恢复或重新选择部件。",
    "inspector.motion.camera-missing": "引用的相机视角暂时缺失，请恢复该视角或重新选择已保存的相机视角。",
    "inspector.motion.trigger-target-missing": "已配置的触发对象暂时缺失，请恢复该对象或重新选择触发对象。",
    "inspector.motion.data-binding-missing": "引用的设备绑定缺失，请先为模型节点绑定设备或选择其他数据来源。",
    "inspector.motion.data-connection-missing": "该设备绑定指向的数据源已缺失，请恢复数据源或重新绑定。",
    "inspector.motion.data-endpoints-incomplete": "绑定数据源尚未配齐设备列表和设备实时数据两项标准接口。",
    "inspector.motion.data-source-unresolved": "引用的 GLB 内部子节点在替换资源后未能解析，请修复资源或重新选择数据来源。",
    "inspector.motion.data-fields-loading": "正在加载设备实时字段...",
    "inspector.motion.data-fields-unavailable": "尚未加载设备实时字段。已保存的字段键可继续编辑，点击刷新可发现可用字段。",
    "inspector.motion.data-fields-offline": "设备实时数据接口暂不可用。已保存的字段键已宽容保留并可继续编辑。",
    "inspector.motion.data-device-missing": "最新实时响应中未返回已绑定设备，已保存的字段键已保留并可继续编辑。",
    "inspector.motion.data-field-omitted": "当前设备实时响应暂缺该已保存字段，可刷新重试或切换为其他字段。",
    "inspector.motion.data-fields-refresh": "刷新字段",
    "inspector.motion.invalidSpeed": "请输入有限的非零转速。负值表示反向旋转。",
    "inspector.motion.invalidDegrees": "请输入有限的目标角度。0 表示回到编辑姿态，负值表示反方向旋转。",
    "inspector.motion.invalidDistance": "请输入有限的非零位移。负值表示沿该轴反方向移动。",
    "inspector.motion.invalidOneWayDistance": "请输入有限的位移。0 表示回到编辑位置，负值表示沿该轴反方向移动。",
    "inspector.motion.invalidDuration": "请输入有限且大于零的时长。",
    "inspector.motion.invalidDelay": "请输入有限且大于等于零的延迟时间。",
    "inspector.motion.invalidColor": "请输入有效的 #rrggbb 颜色值。",
    "inspector.motion.invalidEmissiveIntensity": "请输入有限且大于等于零的高亮强度。",
    "inspector.motion.invalidOpacity": "请输入 0 到 1 之间的有限不透明度。",
    "inspector.motion.invalidScale": "请输入有限且大于等于零的缩放倍率。",
    "inspector.motion.invalidPathSpeed": "请输入有限且大于零的路径速度。",
    "inspector.motion.invalidProgress": "请输入 0 到 100 之间的进度百分比。",
    "inspector.motion.invalidWaypoint": "请输入有限的路径点 X、Y、Z 坐标。",
    "inspector.motion.invalidOffset": "请输入有限的偏移数值。",
    "inspector.motion.invalidDamping": "请输入有限且大于等于零的阻尼值。",
    "inspector.motion.invalidTargetNode": "请选择其他场景对象作为目标。",
    "inspector.motion.invalidClipSpeed": "请输入有限且大于零的倍速。",
    "inspector.motion.invalidRepetitions": "请输入 0（无限循环）或正整数循环次数。",
    "inspector.motion.invalidStagger": "请输入有限且大于等于零的部件间隔。",
    "inspector.motion.invalidPartDirection": "请输入非零的三维展开方向向量。",
    "inspector.motion.invalidPartDistance": "请输入有限且大于等于零的展开距离。",
    "inspector.motion.invalidBandLength": "请输入大于 0 且不超过 100 的光带长度百分比。",
    "inspector.motion.invalidScanSpeed": "请输入有限且大于零的扫光速度。",
    "inspector.motion.invalidFlowSpeed": "请输入有限且大于等于零的流动速度。",
    "inspector.motion.invalidUvSpeed": "请输入有限且大于等于零的流速。",
    "inspector.motion.invalidUvRepeat": "请输入有限且大于零的平铺数值。",
    "inspector.motion.invalidEmissionRange": "请输入有限且大于等于零的发射范围。",
    "inspector.motion.invalidParticleCount": "请输入 1 到 2000 之间的整数粒子数量。",
    "inspector.motion.invalidParticleLifetime": "请输入有限且大于零的粒子寿命。",
    "inspector.motion.invalidParticleSpeed": "请输入有限且大于等于零的发射速度。",
    "inspector.motion.invalidParticleDirection": "请输入非零的三维发射方向向量。",
    "inspector.motion.invalidDataRange": "请输入有限的输入范围，且最小值与最大值不能相等。",
    "inspector.motion.invalidDataOutput": "请输入有限的输出范围值。",
    "inspector.motion.invalidDataValue": "请输入与所选字段类型匹配的比较值。",
    "inspector.motion.invalidDataMax": "请输入有限且大于等于下限的上限值。",
    "inspector.motion.invalidDataProperty": "请输入有效的设备字段键。",
    "inspector.motion.editFailed": "无法应用动效修改。",
    "inspector.field.motion.kind.label": "动效类型",
    "inspector.field.motion.axis.label": "局部轴",
    "inspector.field.motion.parentAxis.label": "父级轴",
    "inspector.field.motion.speed.label": "转速 (°/秒)",
    "inspector.field.motion.degrees.label": "目标角度 (°)",
    "inspector.field.motion.distance.label": "位移 (场景单位)",
    "inspector.field.motion.duration.label": "单程时长 (秒)",
    "inspector.field.motion.fixedDuration.label": "时长 (秒)",
    "inspector.field.motion.easing.label": "缓动",
    "inspector.field.motion.materialProperty.label": "材质属性",
    "inspector.field.motion.color.label": "目标颜色",
    "inspector.field.motion.emissiveIntensity.label": "高亮强度",
    "inspector.field.motion.opacity.label": "目标不透明度",
    "inspector.field.motion.fromScale.label": "起始缩放",
    "inspector.field.motion.toScale.label": "目标缩放",
    "inspector.field.motion.scaleOrigin.label": "缩放原点",
    "inspector.field.motion.pathTimingMode.label": "计时方式",
    "inspector.field.motion.pathSpeed.label": "速度 (单位/秒)",
    "inspector.field.motion.startProgress.label": "起始进度 (%)",
    "inspector.field.motion.endProgress.label": "结束进度 (%)",
    "inspector.field.motion.orientToPath.label": "随路线转向",
    "inspector.field.motion.forwardAxis.label": "车头朝向轴",
    "inspector.field.motion.lookAtForwardAxis.label": "朝向基准轴",
    "inspector.field.motion.pathMotion.label": "目标路径",
    "inspector.field.motion.targetNode.label": "目标对象",
    "inspector.field.motion.followAxes.label": "跟随轴向",
    "inspector.field.motion.offsetX.label": "X 偏移",
    "inspector.field.motion.offsetY.label": "Y 偏移",
    "inspector.field.motion.offsetZ.label": "Z 偏移",
    "inspector.field.motion.lookAtAxis.label": "转向轴限制",
    "inspector.field.motion.damping.label": "阻尼 (秒)",
    "inspector.field.motion.clip.label": "动画片段",
    "inspector.field.motion.clipSpeed.label": "倍速",
    "inspector.field.motion.repetitions.label": "循环次数 (0 为无限)",
    "inspector.field.motion.explodeAction.label": "动作方式",
    "inspector.field.motion.stagger.label": "部件间隔 (秒)",
    "inspector.field.motion.scanDirection.label": "扫光方向",
    "inspector.field.motion.bandLength.label": "光带长度 (%)",
    "inspector.field.motion.scanSpeed.label": "扫光速度 (周/秒)",
    "inspector.field.motion.flowShape.label": "指示形态",
    "inspector.field.motion.flowDirection.label": "流动方向",
    "inspector.field.motion.flowSpeed.label": "流动速度 (周/秒)",
    "inspector.field.motion.flowMotion.label": "目标流向动效",
    "inspector.field.motion.uvSource.label": "图案来源",
    "inspector.field.motion.uvMaterialSlot.label": "作用范围",
    "inspector.field.motion.uvPreset.label": "内置图案",
    "inspector.field.motion.uvTextureSlot.label": "目标贴图槽",
    "inspector.field.motion.uvAxis.label": "流向轴",
    "inspector.field.motion.uvDirection.label": "流动方向",
    "inspector.field.motion.uvSpeed.label": "流速 (周/秒)",
    "inspector.field.motion.uvRepeatAlong.label": "流向平铺",
    "inspector.field.motion.uvRepeatAcross.label": "横向平铺",
    "inspector.field.motion.uvColor.label": "图案颜色",
    "inspector.field.motion.uvOpacity.label": "不透明度",
    "inspector.field.motion.uvAction.label": "控制动作",
    "inspector.field.motion.particlePreset.label": "粒子效果",
    "inspector.field.motion.particleAction.label": "发射控制",
    "inspector.field.motion.emissionRange.label": "发射范围 (单位)",
    "inspector.field.motion.particleCount.label": "粒子数量",
    "inspector.field.motion.particleLifetime.label": "粒子寿命 (秒)",
    "inspector.field.motion.particleSpeed.label": "发射速度 (单位/秒)",
    "inspector.field.motion.directionX.label": "方向 X",
    "inspector.field.motion.directionY.label": "方向 Y",
    "inspector.field.motion.directionZ.label": "方向 Z",
    "inspector.field.motion.cameraView.label": "目标相机视角",
    "inspector.field.motion.playbackMode.label": "播放方式",
    "inspector.field.motion.delay.label": "启动延迟 (秒)",
    "inspector.field.motion.endBehavior.label": "末帧行为",
    "inspector.field.motion.trigger.label": "触发方式",
    "inspector.field.motion.triggerTarget.label": "触发对象",
    "inspector.field.motion.dataSourceNode.label": "数据来源对象",
    "inspector.field.motion.dataProperty.label": "设备字段",
    "inspector.field.motion.dataOperator.label": "比较条件",
    "inspector.field.motion.dataValue.label": "阈值",
    "inspector.field.motion.dataMax.label": "区间上限",
    "inspector.field.motion.dataMappingProperty.label": "目标属性",
    "inspector.field.motion.inputMin.label": "输入最小值",
    "inspector.field.motion.inputMax.label": "输入最大值",
    "inspector.field.motion.outputMin.label": "输出最小值",
    "inspector.field.motion.outputMax.label": "输出最大值",
    "inspector.field.motion.clamp.label": "限制在输出范围",
    "inspector.option.motion.kind.continuous-spin.label": "持续自转",
    "inspector.option.motion.kind.ping-pong-translation.label": "往返移动",
    "inspector.option.motion.kind.fixed-rotation.label": "定角旋转",
    "inspector.option.motion.kind.one-way-translation.label": "单程移动",
    "inspector.option.motion.kind.material-transition.label": "材质过渡",
    "inspector.option.motion.kind.scale.label": "缩放",
    "inspector.option.motion.kind.path.label": "沿路径移动",
    "inspector.option.motion.kind.follow.label": "跟随目标",
    "inspector.option.motion.kind.look-at.label": "朝向目标",
    "inspector.option.motion.kind.glb-clip.label": "GLB 动画片段",
    "inspector.option.motion.kind.explode.label": "部件展开与复原",
    "inspector.option.motion.kind.scan-light.label": "表面扫光",
    "inspector.option.motion.kind.flow-indicator.label": "流向指示",
    "inspector.option.motion.kind.uv-motion.label": "UV 动效",
    "inspector.option.motion.kind.particle.label": "粒子发射",
    "inspector.option.motion.kind.camera-transition.label": "相机切换",
    "inspector.option.motion.kind.data-mapping.label": "实时映射",
    "inspector.option.motion.particlePreset.steam.label": "蒸汽",
    "inspector.option.motion.particlePreset.droplets.label": "水滴",
    "inspector.option.motion.particlePreset.smoke.label": "烟雾",
    "inspector.option.motion.particleAction.toggle.label": "启动与停止切换",
    "inspector.option.motion.particleAction.start.label": "启动发射",
    "inspector.option.motion.particleAction.stop.label": "停止发射",
    "inspector.option.motion.scanDirection.forward.label": "正向 (+)",
    "inspector.option.motion.scanDirection.reverse.label": "反向 (-)",
    "inspector.option.motion.flowShape.linear-plane.label": "平面直线",
    "inspector.option.motion.flowShape.linear-cylinder.label": "圆柱直线",
    "inspector.option.motion.flowShape.circular-cylinder.label": "圆柱环向",
    "inspector.option.motion.flowDirection.forward.label": "正向 (+)",
    "inspector.option.motion.flowDirection.reverse.label": "反向 (-)",
    "inspector.option.motion.flowMotion.auto.label": "当前对象首个流向动效",
    "inspector.option.motion.flowMotion.flowIndicator.label": "流向指示 ({id})",
    "inspector.option.motion.flowMotion.uvMotion.label": "UV 动效 ({id})",
    "inspector.option.motion.uvSource.preset.label": "内置图案预设",
    "inspector.option.motion.uvSource.texture.label": "节点自身贴图",
    "inspector.option.motion.uvMaterialSlot.all.label": "全部网格",
    "inspector.option.motion.uvMaterialSlot.unresolved.label": "未解析材质槽 ({slot})",
    "inspector.option.motion.uvTextureSlot.map.label": "基础色贴图",
    "inspector.option.motion.uvTextureSlot.emissiveMap.label": "自发光贴图",
    "inspector.option.motion.uvTextureSlot.alphaMap.label": "透明贴图",
    "inspector.option.motion.uvPreset.water.label": "水流波纹",
    "inspector.option.motion.uvPreset.arrows.label": "流向箭头",
    "inspector.option.motion.uvPreset.stripes.label": "发光条纹",
    "inspector.option.motion.uvAxis.u.label": "U",
    "inspector.option.motion.uvAxis.v.label": "V",
    "inspector.option.motion.uvDirection.forward.label": "正向 (+)",
    "inspector.option.motion.uvDirection.reverse.label": "反向 (-)",
    "inspector.option.motion.uvAction.start.label": "启动",
    "inspector.option.motion.uvAction.stop.label": "停止",
    "inspector.option.motion.uvAction.toggle.label": "切换",
    "inspector.option.motion.explodeAction.toggle.label": "展开与复原切换",
    "inspector.option.motion.explodeAction.explode.label": "仅展开",
    "inspector.option.motion.explodeAction.reassemble.label": "仅复原",
    "inspector.option.motion.clip.none.label": "选择动画片段",
    "inspector.option.motion.targetNode.none.label": "选择目标对象",
    "inspector.option.motion.cameraView.none.label": "选择相机视角",
    "inspector.option.motion.followAxes.xyz.label": "全部轴 (X, Y, Z)",
    "inspector.option.motion.followAxes.xz.label": "水平面 (X, Z)",
    "inspector.option.motion.followAxes.xy.label": "X-Y 平面",
    "inspector.option.motion.followAxes.yz.label": "Y-Z 平面",
    "inspector.option.motion.followAxes.x.label": "仅 X 轴",
    "inspector.option.motion.followAxes.y.label": "仅 Y 轴",
    "inspector.option.motion.followAxes.z.label": "仅 Z 轴",
    "inspector.option.motion.lookAtAxis.all.label": "自由全向 (3D)",
    "inspector.option.motion.lookAtAxis.y.label": "仅绕 Y 轴 (水平转向)",
    "inspector.option.motion.lookAtAxis.x.label": "仅绕 X 轴 (俯仰)",
    "inspector.option.motion.lookAtAxis.z.label": "仅绕 Z 轴 (滚转)",
    "inspector.option.motion.dataMappingProperty.rotation.label": "旋转角度 (°)",
    "inspector.option.motion.dataMappingProperty.position.label": "位置偏移 (场景单位)",
    "inspector.option.motion.dataMappingProperty.path-progress.label": "路径进度 (%)",
    "inspector.option.motion.dataMappingProperty.flow-speed.label": "流动速度 (周/秒)",
    "inspector.option.motion.dataMappingProperty.flow-color.label": "流动颜色",
    "inspector.option.motion.pathTimingMode.duration.label": "按时长",
    "inspector.option.motion.pathTimingMode.speed.label": "按速度",
    "inspector.option.motion.forwardAxis.+z.label": "+Z",
    "inspector.option.motion.forwardAxis.-z.label": "-Z",
    "inspector.option.motion.forwardAxis.+x.label": "+X",
    "inspector.option.motion.forwardAxis.-x.label": "-X",
    "inspector.option.motion.pathMotion.auto.label": "当前对象首条路径",
    "inspector.option.motion.dataOperator.gt.label": "大于 (>)",
    "inspector.option.motion.dataOperator.gte.label": "大于等于 (≥)",
    "inspector.option.motion.dataOperator.lt.label": "小于 (<)",
    "inspector.option.motion.dataOperator.lte.label": "小于等于 (≤)",
    "inspector.option.motion.dataOperator.eq.label": "等于 (=)",
    "inspector.option.motion.dataOperator.ne.label": "不等于 (≠)",
    "inspector.option.motion.dataOperator.between.label": "区间内",
    "inspector.option.motion.dataProperty.runningStatus.label": "运行状态",
    "inspector.option.motion.boolean.true.label": "是 (true)",
    "inspector.option.motion.boolean.false.label": "否 (false)",
    "inspector.option.motion.materialProperty.color.label": "颜色",
    "inspector.option.motion.materialProperty.highlight.label": "高亮",
    "inspector.option.motion.materialProperty.opacity.label": "不透明度",
    "inspector.option.motion.scaleOrigin.center.label": "中心",
    "inspector.option.motion.scaleOrigin.bottom.label": "底部",
    "inspector.option.motion.scaleOrigin.top.label": "顶部",
    "inspector.option.motion.scaleOrigin.pivot.label": "对象原点",
    "inspector.option.motion.easing.linear.label": "线性",
    "inspector.option.motion.easing.ease-in.label": "缓入",
    "inspector.option.motion.easing.ease-out.label": "缓出",
    "inspector.option.motion.easing.ease-in-out.label": "缓入缓出",
    "inspector.option.motion.easing.ease-out-back.label": "回弹",
    "inspector.option.motion.easing.ease-out-elastic.label": "弹性",
    "inspector.option.motion.playbackMode.once.label": "单次",
    "inspector.option.motion.playbackMode.loop.label": "循环",
    "inspector.option.motion.playbackMode.ping-pong.label": "往返",
    "inspector.option.motion.endBehavior.hold.label": "保持末帧",
    "inspector.option.motion.endBehavior.reset.label": "复位到起点",
    "inspector.option.motion.trigger.click.label": "点击对象",
    "inspector.option.motion.trigger.scene-load.label": "进入展示模式",
    "inspector.option.motion.trigger.data-condition.label": "设备数据条件",
    "inspector.option.motion.triggerTarget.self.label": "当前对象",
    "problem.dataConfigProblem.configMotionBindingMissing.detail": "节点 {nodeId} 的动效需要节点 {sourceNodeId} 配置设备绑定。",
    "problem.dataConfigProblem.configMotionSourceUnresolved.detail": "节点 {nodeId} 的动效引用了替换资源后未解析的内部子节点 {sourceNodeId}。",
    "problem.dataConfigProblem.configMotionPathMissing.detail": "节点 {nodeId} 的路径进度映射缺少可用的路径动效 ({pathMotionId})。",
    "problem.dataConfigProblem.configMotionTargetMissing.detail": "节点 {nodeId} 的动效引用了暂时不可用的目标对象 {targetNodeId}。",
    "problem.dataConfigProblem.configMotionClipMissing.detail": "节点 {nodeId} 的动效引用了 GLB 动画片段 {clipRef}，但当前资源中不存在该片段。",
    "problem.dataConfigProblem.configMotionPartMissing.detail": "节点 {nodeId} 的部件展开动效引用了暂时不可用的部件 {partNodeId}。",
    "problem.dataConfigProblem.configMotionFlowMissing.detail": "节点 {nodeId} 的流向映射缺少可用的流向指示或 UV 动效 ({flowMotionId})。",
    "problem.dataConfigProblem.configMotionCameraMissing.detail": "节点 {nodeId} 的相机切换引用了未保存或已删除的相机视角 {cameraViewId}。",
    "problem.motionGlbClip.missing.title": "GLB 动画片段不可用",
    "problem.motionGlbClip.missing.detail": "节点 {nodeId} 的动效引用了 GLB 动画片段 {clipRef}，但当前加载的资源中不存在该片段。",
    "problem.motionExplodePart.unresolved.title": "展开部件无法解析",
    "problem.motionExplodePart.unresolved.detail": "节点 {nodeId} 的部件展开动效引用了部件 {partNodeId}，但当前场景无法解析该部件。",
    "problem.motionExplodePart.notTransformable.title": "展开部件无法独立变换",
    "problem.motionExplodePart.notTransformable.detail": "节点 {nodeId} 的部件展开动效引用了部件 {partNodeId}，该部件无法独立变换。",
    "problem.motionUv.missingUv.title": "UV 动效缺少顶点 UV 坐标",
    "problem.motionUv.missingUv.detail": "节点 {nodeId} 的网格缺少顶点 UV 坐标，UV 动效已安全跳过，可改用流向指示。",
    "problem.motionUv.missingTexture.title": "UV 动效缺少目标贴图",
    "problem.motionUv.missingTexture.map.detail": "节点 {nodeId} 的网格在基础色贴图槽上没有有效贴图，UV 动效已安全跳过，请先挂载贴图或改用内置图案预设。",
    "problem.motionUv.missingTexture.emissiveMap.detail": "节点 {nodeId} 的网格在自发光贴图槽上没有有效贴图，UV 动效已安全跳过，请先挂载贴图或改用内置图案预设。",
    "problem.motionUv.missingTexture.alphaMap.detail": "节点 {nodeId} 的网格在透明贴图槽上没有有效贴图，UV 动效已安全跳过，请先挂载贴图或改用内置图案预设。",
    "problem.motionUv.noMesh.title": "UV 动效缺少可渲染网格",
    "problem.motionUv.noMesh.detail": "节点 {nodeId} 下没有可渲染的网格几何，UV 动效已安全跳过。",
    "problem.motionUv.materialSlotUnresolved.title": "UV 动效材质槽无法解析",
    "problem.motionUv.materialSlotUnresolved.detail": "节点 {nodeId} 的 UV 动效引用了材质槽 {materialSlotKey}，但在当前资产中无法解析，播放时已安全跳过。"
  }
} as const;
