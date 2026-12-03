import { getGlbImportManifestFromMetadata } from "../assets/import-pipeline";
import type { AuthoredCameraView, CameraViewId } from "../cameras/types";
import { matchesDataComparison, normalizeDataColorHex } from "../data-sources/color-rules";
import type { DataParameterValue } from "../data-sources/types";
import type { ImportedGlbMaterialSlotDescriptor } from "../imported-targets/types";
import { isPlainRecord } from "./json";
import { isColorString, isFiniteNumber, isFiniteRange, isVector } from "./primitives";
import type { SceneImportedGlbNode, SceneNode, SceneObjectNode, SceneSnapshot } from "./types";

export const NODE_MOTION_AXES = ["x", "y", "z"] as const;

export type NodeMotionAxis = (typeof NODE_MOTION_AXES)[number];

export const NODE_MOTION_EASINGS = [
  "linear",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "ease-out-back",
  "ease-out-elastic"
] as const;

export type NodeMotionEasing = (typeof NODE_MOTION_EASINGS)[number];

export const NODE_MOTION_SCALE_ORIGINS = ["center", "bottom", "top", "pivot"] as const;

export type NodeMotionScaleOrigin = (typeof NODE_MOTION_SCALE_ORIGINS)[number];

export const NODE_MOTION_PLAYBACK_MODES = ["once", "loop", "ping-pong"] as const;

export type NodeMotionPlaybackMode = (typeof NODE_MOTION_PLAYBACK_MODES)[number];

export const NODE_MOTION_END_BEHAVIORS = ["hold", "reset"] as const;

export type NodeMotionEndBehavior = (typeof NODE_MOTION_END_BEHAVIORS)[number];

export interface NodeMotionPlayback {
  mode: NodeMotionPlaybackMode;
  delaySeconds: number;
  endBehavior: NodeMotionEndBehavior;
}

export const NODE_MOTION_TRIGGER_KINDS = ["click", "scene-load", "data-condition"] as const;

export type NodeMotionTriggerKind = (typeof NODE_MOTION_TRIGGER_KINDS)[number];

export const NODE_MOTION_DATA_OPERATORS = ["gt", "gte", "lt", "lte", "eq", "ne", "between"] as const;

export type NodeMotionDataOperator = (typeof NODE_MOTION_DATA_OPERATORS)[number];

export const NODE_MOTION_DATA_MAPPING_PROPERTIES = [
  "rotation",
  "position",
  "path-progress",
  "flow-speed",
  "flow-color"
] as const;

export type NodeMotionDataMappingProperty = (typeof NODE_MOTION_DATA_MAPPING_PROPERTIES)[number];

export const NODE_MOTION_SCAN_DIRECTIONS = ["forward", "reverse"] as const;

export type NodeMotionScanDirection = (typeof NODE_MOTION_SCAN_DIRECTIONS)[number];

export const NODE_MOTION_FLOW_SHAPES = ["linear-plane", "linear-cylinder", "circular-cylinder"] as const;

export type NodeMotionFlowShape = (typeof NODE_MOTION_FLOW_SHAPES)[number];

export const NODE_MOTION_FLOW_DIRECTIONS = ["forward", "reverse"] as const;

export type NodeMotionFlowDirection = (typeof NODE_MOTION_FLOW_DIRECTIONS)[number];

export const NODE_MOTION_UV_SOURCES = ["preset", "texture"] as const;

export type NodeMotionUvSource = (typeof NODE_MOTION_UV_SOURCES)[number];

export const NODE_MOTION_UV_TEXTURE_SLOTS = ["map", "emissiveMap", "alphaMap"] as const;

export type NodeMotionUvTextureSlot = (typeof NODE_MOTION_UV_TEXTURE_SLOTS)[number];

export const NODE_MOTION_UV_PRESETS = ["water", "arrows", "stripes"] as const;

export type NodeMotionUvPreset = (typeof NODE_MOTION_UV_PRESETS)[number];

export const NODE_MOTION_UV_AXES = ["u", "v"] as const;

export type NodeMotionUvAxis = (typeof NODE_MOTION_UV_AXES)[number];

export const NODE_MOTION_UV_DIRECTIONS = ["forward", "reverse"] as const;

export type NodeMotionUvDirection = (typeof NODE_MOTION_UV_DIRECTIONS)[number];

export const NODE_MOTION_UV_ACTIONS = ["start", "stop", "toggle"] as const;

export type NodeMotionUvAction = (typeof NODE_MOTION_UV_ACTIONS)[number];

export const NODE_MOTION_PARTICLE_PRESETS = ["steam", "droplets", "smoke"] as const;

export type NodeMotionParticlePreset = (typeof NODE_MOTION_PARTICLE_PRESETS)[number];

export const NODE_MOTION_PARTICLE_ACTIONS = ["toggle", "start", "stop"] as const;

export type NodeMotionParticleAction = (typeof NODE_MOTION_PARTICLE_ACTIONS)[number];

export type ParticleDirection = [number, number, number];

export const NODE_MOTION_PARTICLE_MAX_COUNT = 2000;

export interface NodeMotionColorRule {
  operator: NodeMotionDataOperator;
  value: DataParameterValue;
  max?: number;
  color: string;
}

export const NODE_MOTION_PATH_TIMING_MODES = ["duration", "speed"] as const;

export type NodeMotionPathTimingMode = (typeof NODE_MOTION_PATH_TIMING_MODES)[number];

export const NODE_MOTION_PATH_FORWARD_AXES = ["+z", "-z", "+x", "-x"] as const;

export type NodeMotionPathForwardAxis = (typeof NODE_MOTION_PATH_FORWARD_AXES)[number];

export const NODE_MOTION_FOLLOW_AXES = ["xyz", "xz", "xy", "yz", "x", "y", "z"] as const;

export type NodeMotionFollowAxes = (typeof NODE_MOTION_FOLLOW_AXES)[number];

export const NODE_MOTION_LOOK_AT_AXES = ["all", "y", "x", "z"] as const;

export type NodeMotionLookAtAxis = (typeof NODE_MOTION_LOOK_AT_AXES)[number];

export const NODE_MOTION_EXPLODE_ACTIONS = ["toggle", "explode", "reassemble"] as const;

export type NodeMotionExplodeAction = (typeof NODE_MOTION_EXPLODE_ACTIONS)[number];

export type ExplodePhase = "explode" | "reassemble";

export type ExplodeDirection = [number, number, number];

export interface ExplodeMotionPart {
  nodeId: string;
  direction: ExplodeDirection;
  distance: number;
}

export type FollowOffset = [number, number, number];

export type PathWaypoint = [number, number, number];

export interface PathMotionSample {
  position: PathWaypoint;
  tangent: PathWaypoint | null;
  totalLength: number;
}

export interface NodeMotionClickTrigger {
  kind: "click";
  targetNodeId?: string;
}

export interface NodeMotionSceneLoadTrigger {
  kind: "scene-load";
}

export interface NodeMotionDataConditionTrigger {
  kind: "data-condition";
  sourceNodeId?: string;
  propertyKey: string;
  operator: NodeMotionDataOperator;
  value: DataParameterValue;
  max?: number;
}

export type NodeMotionTrigger =
  | NodeMotionClickTrigger
  | NodeMotionSceneLoadTrigger
  | NodeMotionDataConditionTrigger;

export const NODE_MOTION_MATERIAL_PROPERTIES = ["color", "highlight", "opacity"] as const;

export type NodeMotionMaterialProperty = (typeof NODE_MOTION_MATERIAL_PROPERTIES)[number];

export const NODE_MOTION_KINDS = [
  "continuous-spin",
  "ping-pong-translation",
  "fixed-rotation",
  "one-way-translation",
  "material-transition",
  "scale",
  "path",
  "follow",
  "look-at",
  "glb-clip",
  "explode",
  "scan-light",
  "flow-indicator",
  "uv-motion",
  "particle",
  "camera-transition",
  "data-mapping"
] as const;

export type NodeMotionKind = (typeof NODE_MOTION_KINDS)[number];

export type NodeMotionPropertyChannel =
  | "rotation"
  | "position"
  | "scale"
  | "material.color"
  | "material.highlight"
  | "material.opacity"
  | "glb-clip"
  | "explode"
  | "scan-light"
  | "flow-indicator"
  | "uv-motion"
  | `uv-motion:${string}`
  | "flow-speed"
  | "flow-color"
  | "particle"
  | "camera";

export interface ContinuousSpinMotion {
  id?: string;
  kind: "continuous-spin";
  axis: NodeMotionAxis;
  degreesPerSecond: number;
  trigger?: NodeMotionTrigger;
}

export interface PingPongTranslationMotion {
  id?: string;
  kind: "ping-pong-translation";
  axis: NodeMotionAxis;
  distance: number;
  durationSeconds: number;
  trigger?: NodeMotionTrigger;
}

export interface FixedRotationMotion {
  id?: string;
  kind: "fixed-rotation";
  axis: NodeMotionAxis;
  degrees: number;
  durationSeconds: number;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export interface OneWayTranslationMotion {
  id?: string;
  kind: "one-way-translation";
  axis: NodeMotionAxis;
  distance: number;
  durationSeconds: number;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export interface MaterialTransitionMotion {
  id?: string;
  kind: "material-transition";
  property: NodeMotionMaterialProperty;
  color?: string;
  emissiveIntensity?: number;
  opacity?: number;
  durationSeconds: number;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export interface ScaleMotion {
  id?: string;
  kind: "scale";
  fromScale: number;
  toScale: number;
  origin: NodeMotionScaleOrigin;
  durationSeconds: number;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export interface PathMotion {
  id?: string;
  kind: "path";
  waypoints: PathWaypoint[];
  startProgress: number;
  endProgress: number;
  timingMode: NodeMotionPathTimingMode;
  durationSeconds: number;
  speed: number;
  orientToPath: boolean;
  forwardAxis?: NodeMotionPathForwardAxis;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export interface FollowMotion {
  id?: string;
  kind: "follow";
  targetNodeId?: string;
  axes: NodeMotionFollowAxes;
  offset: FollowOffset;
  damping: number;
  trigger?: NodeMotionTrigger;
}

export interface LookAtMotion {
  id?: string;
  kind: "look-at";
  targetNodeId?: string;
  axis: NodeMotionLookAtAxis;
  forwardAxis?: NodeMotionPathForwardAxis;
  damping: number;
  trigger?: NodeMotionTrigger;
}

export interface GlbAnimationClipInfo {
  id: string;
  index: number;
  name?: string;
  durationSeconds?: number;
}

export interface GlbClipMotion {
  id?: string;
  kind: "glb-clip";
  clipName?: string;
  clipIndex?: number;
  speed: number;
  playback?: NodeMotionPlayback;
  repetitions?: number;
  trigger?: NodeMotionTrigger;
}

export interface GlbClipFrameEvaluation {
  clipTimeSeconds: number;
  active: boolean;
  inDelay: boolean;
  inFirstLeg: boolean;
  handoffProgress: number;
  resetToBase: boolean;
}

export interface ExplodeMotion {
  id?: string;
  kind: "explode";
  action?: NodeMotionExplodeAction;
  parts: ExplodeMotionPart[];
  durationSeconds: number;
  staggerSeconds: number;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export interface ExplodeFrameEvaluation {
  partProgress: number[];
  active: boolean;
  inDelay: boolean;
  inFirstLeg: boolean;
  reversing: boolean;
  resetToBase: boolean;
}

export interface ScanLightMotion {
  id?: string;
  kind: "scan-light";
  axis: NodeMotionAxis;
  direction: NodeMotionScanDirection;
  color: string;
  bandLength: number;
  speed: number;
  trigger?: NodeMotionTrigger;
}

export interface FlowIndicatorMotion {
  id?: string;
  kind: "flow-indicator";
  shape: NodeMotionFlowShape;
  axis: NodeMotionAxis;
  direction: NodeMotionFlowDirection;
  color: string;
  speed: number;
  trigger?: NodeMotionTrigger;
}

export interface UvMotion {
  id?: string;
  kind: "uv-motion";
  source: NodeMotionUvSource;
  materialSlotKey?: string;
  preset: NodeMotionUvPreset;
  textureSlot?: NodeMotionUvTextureSlot;
  axis: NodeMotionUvAxis;
  direction: NodeMotionUvDirection;
  speed: number;
  repeatAlong: number;
  repeatAcross: number;
  color: string;
  opacity: number;
  action?: NodeMotionUvAction;
  trigger?: NodeMotionTrigger;
}

export interface NodeMotionMaterialSlotOption {
  readonly slotKey: string;
  readonly label: string;
  readonly nodeId: string;
  readonly importKey: string;
  readonly ownerObjectId: string;
  readonly slot: ImportedGlbMaterialSlotDescriptor;
}

export interface ParticleMotion {
  id?: string;
  kind: "particle";
  preset: NodeMotionParticlePreset;
  action?: NodeMotionParticleAction;
  emissionRange: number;
  count: number;
  lifetimeSeconds: number;
  speed: number;
  direction: ParticleDirection;
  color: string;
  trigger?: NodeMotionTrigger;
}

export interface CameraTransitionMotion {
  id?: string;
  kind: "camera-transition";
  cameraViewId?: CameraViewId;
  durationSeconds: number;
  easing: NodeMotionEasing;
  delaySeconds?: number;
  trigger?: NodeMotionTrigger;
}

export interface NumericDataMappingMotion {
  id?: string;
  kind: "data-mapping";
  sourceNodeId?: string;
  propertyKey: string;
  property: "rotation" | "position" | "path-progress" | "flow-speed";
  axis?: NodeMotionAxis;
  pathMotionId?: string;
  flowMotionId?: string;
  inputMin: number;
  inputMax: number;
  outputMin: number;
  outputMax: number;
  clamp?: boolean;
}

export interface FlowColorDataMappingMotion {
  id?: string;
  kind: "data-mapping";
  sourceNodeId?: string;
  propertyKey: string;
  property: "flow-color";
  flowMotionId?: string;
  colorRules?: NodeMotionColorRule[];
}

export type DataMappingMotion = NumericDataMappingMotion | FlowColorDataMappingMotion;

export type BoundedNodeMotion =
  | FixedRotationMotion
  | OneWayTranslationMotion
  | MaterialTransitionMotion
  | ScaleMotion
  | PathMotion;

export type TriggerableNodeMotion =
  | ContinuousSpinMotion
  | PingPongTranslationMotion
  | FollowMotion
  | LookAtMotion
  | GlbClipMotion
  | ExplodeMotion
  | ScanLightMotion
  | FlowIndicatorMotion
  | UvMotion
  | ParticleMotion
  | CameraTransitionMotion
  | BoundedNodeMotion;

export type NodeMotion =
  | TriggerableNodeMotion
  | DataMappingMotion;

export const DEFAULT_NODE_MOTION_PLAYBACK: Readonly<NodeMotionPlayback> = Object.freeze({
  mode: "once",
  delaySeconds: 0,
  endBehavior: "hold"
});

export const DEFAULT_NODE_MOTION_TRIGGER: Readonly<NodeMotionClickTrigger> = Object.freeze({
  kind: "click"
});

export const DEFAULT_NODE_MOTION_DATA_TRIGGER: Readonly<NodeMotionDataConditionTrigger> = Object.freeze({
  kind: "data-condition",
  propertyKey: "",
  operator: "gt",
  value: 0
});

export const DEFAULT_CONTINUOUS_SPIN_MOTION: Readonly<ContinuousSpinMotion> = Object.freeze({
  kind: "continuous-spin",
  axis: "y",
  degreesPerSecond: 90
});

export const DEFAULT_PING_PONG_TRANSLATION_MOTION: Readonly<PingPongTranslationMotion> = Object.freeze({
  kind: "ping-pong-translation",
  axis: "x",
  distance: 1,
  durationSeconds: 2
});

export const DEFAULT_FIXED_ROTATION_MOTION: Readonly<FixedRotationMotion> = Object.freeze({
  kind: "fixed-rotation",
  axis: "y",
  degrees: 90,
  durationSeconds: 1,
  easing: "ease-in-out"
});

export const DEFAULT_ONE_WAY_TRANSLATION_MOTION: Readonly<OneWayTranslationMotion> = Object.freeze({
  kind: "one-way-translation",
  axis: "x",
  distance: 1,
  durationSeconds: 1,
  easing: "ease-in-out"
});

export const DEFAULT_MATERIAL_TRANSITION_MOTION: Readonly<MaterialTransitionMotion> = Object.freeze({
  kind: "material-transition",
  property: "color",
  color: "#ef4444",
  durationSeconds: 1,
  easing: "ease-in-out"
});

export const DEFAULT_SCALE_MOTION: Readonly<ScaleMotion> = Object.freeze({
  kind: "scale",
  fromScale: 0,
  toScale: 1,
  origin: "center",
  durationSeconds: 1,
  easing: "ease-out-elastic"
});

export const DEFAULT_PATH_MOTION: Readonly<PathMotion> = Object.freeze<PathMotion>({
  kind: "path",
  waypoints: [
    [0, 0, 0],
    [4, 0, 0],
    [4, 0, 4]
  ],
  startProgress: 0,
  endProgress: 1,
  timingMode: "duration",
  durationSeconds: 4,
  speed: 2,
  orientToPath: false,
  easing: "linear"
});

export const DEFAULT_FOLLOW_MOTION: Readonly<FollowMotion> = Object.freeze<FollowMotion>({
  kind: "follow",
  axes: "xyz",
  offset: [0, 1, 0],
  damping: 0.2,
  trigger: { kind: "scene-load" }
});

export const DEFAULT_LOOK_AT_MOTION: Readonly<LookAtMotion> = Object.freeze<LookAtMotion>({
  kind: "look-at",
  axis: "all",
  forwardAxis: "+z",
  damping: 0.2,
  trigger: { kind: "scene-load" }
});

export const DEFAULT_GLB_CLIP_MOTION: Readonly<GlbClipMotion> = Object.freeze<GlbClipMotion>({
  kind: "glb-clip",
  speed: 1
});

export const DEFAULT_EXPLODE_MOTION: Readonly<ExplodeMotion> = Object.freeze<ExplodeMotion>({
  kind: "explode",
  parts: [],
  durationSeconds: 1,
  staggerSeconds: 0.15,
  easing: "ease-in-out"
});

export const DEFAULT_SCAN_LIGHT_MOTION: Readonly<ScanLightMotion> = Object.freeze<ScanLightMotion>({
  kind: "scan-light",
  axis: "y",
  direction: "forward",
  color: "#38bdf8",
  bandLength: 0.25,
  speed: 0.5,
  trigger: { kind: "scene-load" }
});

export const DEFAULT_FLOW_INDICATOR_MOTION: Readonly<FlowIndicatorMotion> = Object.freeze<FlowIndicatorMotion>({
  kind: "flow-indicator",
  shape: "linear-plane",
  axis: "x",
  direction: "forward",
  color: "#22c55e",
  speed: 1,
  trigger: { kind: "scene-load" }
});

export const DEFAULT_UV_MOTION: Readonly<UvMotion> = Object.freeze<UvMotion>({
  kind: "uv-motion",
  source: "preset",
  preset: "water",
  axis: "u",
  direction: "forward",
  speed: 1,
  repeatAlong: 4,
  repeatAcross: 1,
  color: "#38bdf8",
  opacity: 0.85,
  action: "start",
  trigger: { kind: "scene-load" }
});

export function createDefaultUvMotion(source: NodeMotionUvSource = "preset"): UvMotion {
  if (source === "texture") {
    return {
      ...DEFAULT_UV_MOTION,
      source: "texture",
      textureSlot: "map",
      repeatAlong: 1,
      repeatAcross: 1,
      trigger: { kind: "scene-load" }
    };
  }
  return {
    ...DEFAULT_UV_MOTION,
    trigger: { kind: "scene-load" }
  };
}

export const DEFAULT_PARTICLE_MOTION: Readonly<ParticleMotion> = Object.freeze<ParticleMotion>({
  kind: "particle",
  preset: "steam",
  emissionRange: 0.35,
  count: 60,
  lifetimeSeconds: 2,
  speed: 0.8,
  direction: [0, 1, 0],
  color: "#e2e8f0"
});

export function createDefaultParticleMotion(
  preset: NodeMotionParticlePreset = "steam"
): ParticleMotion {
  if (preset === "droplets") {
    return {
      kind: "particle",
      preset: "droplets",
      emissionRange: 0.25,
      count: 50,
      lifetimeSeconds: 1.4,
      speed: 1.2,
      direction: [0, -1, 0],
      color: "#38bdf8"
    };
  }
  if (preset === "smoke") {
    return {
      kind: "particle",
      preset: "smoke",
      emissionRange: 0.45,
      count: 70,
      lifetimeSeconds: 2.6,
      speed: 0.6,
      direction: [0, 1, 0],
      color: "#64748b"
    };
  }
  return {
    ...DEFAULT_PARTICLE_MOTION,
    direction: [
      DEFAULT_PARTICLE_MOTION.direction[0],
      DEFAULT_PARTICLE_MOTION.direction[1],
      DEFAULT_PARTICLE_MOTION.direction[2]
    ]
  };
}

export const DEFAULT_CAMERA_TRANSITION_MOTION: Readonly<CameraTransitionMotion> = Object.freeze<CameraTransitionMotion>({
  kind: "camera-transition",
  durationSeconds: 1,
  easing: "ease-in-out"
});

export const DEFAULT_DATA_MAPPING_MOTION: Readonly<NumericDataMappingMotion> = Object.freeze({
  kind: "data-mapping",
  propertyKey: "",
  property: "rotation",
  axis: "y",
  inputMin: 0,
  inputMax: 100,
  outputMin: 0,
  outputMax: 90,
  clamp: true
});

export const DEFAULT_NODE_MOTION: Readonly<NodeMotion> = DEFAULT_CONTINUOUS_SPIN_MOTION;

export function createDefaultMaterialTransitionMotion(
  property: NodeMotionMaterialProperty = "color"
): MaterialTransitionMotion {
  if (property === "highlight") {
    return {
      kind: "material-transition",
      property: "highlight",
      color: "#f59e0b",
      emissiveIntensity: 1,
      durationSeconds: 1,
      easing: "ease-in-out"
    };
  }
  if (property === "opacity") {
    return {
      kind: "material-transition",
      property: "opacity",
      opacity: 0.35,
      durationSeconds: 1,
      easing: "ease-in-out"
    };
  }
  return { ...DEFAULT_MATERIAL_TRANSITION_MOTION };
}

export function createDefaultNodeMotion(kind: NodeMotionKind): NodeMotion {
  if (kind === "ping-pong-translation") return { ...DEFAULT_PING_PONG_TRANSLATION_MOTION };
  if (kind === "fixed-rotation") return { ...DEFAULT_FIXED_ROTATION_MOTION };
  if (kind === "one-way-translation") return { ...DEFAULT_ONE_WAY_TRANSLATION_MOTION };
  if (kind === "material-transition") return createDefaultMaterialTransitionMotion("color");
  if (kind === "scale") return { ...DEFAULT_SCALE_MOTION };
  if (kind === "path") {
    return {
      ...DEFAULT_PATH_MOTION,
      waypoints: clonePathWaypoints(DEFAULT_PATH_MOTION.waypoints)
    };
  }
  if (kind === "follow") {
    return {
      ...DEFAULT_FOLLOW_MOTION,
      offset: [DEFAULT_FOLLOW_MOTION.offset[0], DEFAULT_FOLLOW_MOTION.offset[1], DEFAULT_FOLLOW_MOTION.offset[2]],
      trigger: { kind: "scene-load" }
    };
  }
  if (kind === "look-at") {
    return {
      ...DEFAULT_LOOK_AT_MOTION,
      trigger: { kind: "scene-load" }
    };
  }
  if (kind === "glb-clip") return { ...DEFAULT_GLB_CLIP_MOTION };
  if (kind === "explode") {
    return {
      ...DEFAULT_EXPLODE_MOTION,
      parts: []
    };
  }
  if (kind === "scan-light") {
    return {
      ...DEFAULT_SCAN_LIGHT_MOTION,
      trigger: { kind: "scene-load" }
    };
  }
  if (kind === "flow-indicator") {
    return {
      ...DEFAULT_FLOW_INDICATOR_MOTION,
      trigger: { kind: "scene-load" }
    };
  }
  if (kind === "uv-motion") {
    return createDefaultUvMotion("preset");
  }
  if (kind === "particle") {
    return createDefaultParticleMotion("steam");
  }
  if (kind === "camera-transition") {
    return { ...DEFAULT_CAMERA_TRANSITION_MOTION };
  }
  if (kind === "data-mapping") return { ...DEFAULT_DATA_MAPPING_MOTION };
  return { ...DEFAULT_CONTINUOUS_SPIN_MOTION };
}

function isRenderableMotionNode(node: SceneNode | undefined): boolean {
  return node?.kind === "object" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh"));
}

export function supportsNodeMotion(node: SceneNode | undefined): node is SceneObjectNode | SceneImportedGlbNode {
  return isRenderableMotionNode(node) || (node?.kind === "imported" && node.source?.kind === "camera");
}

export function supportsNodeMaterialMotion(node: SceneNode | undefined): boolean {
  return isRenderableMotionNode(node);
}

export function supportsNodeScaleMotion(node: SceneNode | undefined): boolean {
  return isRenderableMotionNode(node);
}

export function supportsNodeGlbClipMotion(node: SceneNode | undefined): boolean {
  return node?.kind === "object";
}

export function supportsNodeExplodeMotion(node: SceneNode | undefined): boolean {
  return isRenderableMotionNode(node);
}

export function supportsNodeScanLightMotion(node: SceneNode | undefined): boolean {
  return isRenderableMotionNode(node);
}

export function supportsNodeFlowIndicatorMotion(node: SceneNode | undefined): boolean {
  return isRenderableMotionNode(node);
}

export function supportsNodeUvMotion(node: SceneNode | undefined): node is SceneObjectNode | SceneImportedGlbNode {
  return isRenderableMotionNode(node);
}

export function supportsNodeParticleMotion(node: SceneNode | undefined): boolean {
  return isRenderableMotionNode(node);
}

export function isScanLightMotion(motion: NodeMotion): motion is ScanLightMotion {
  return motion.kind === "scan-light";
}

export function isFlowIndicatorMotion(motion: NodeMotion): motion is FlowIndicatorMotion {
  return motion.kind === "flow-indicator";
}

export function isUvMotion(motion: NodeMotion): motion is UvMotion {
  return motion.kind === "uv-motion";
}

export function resolveNodeMotionUvAction(
  motion: Pick<UvMotion, "action">
): NodeMotionUvAction {
  return motion.action ?? "start";
}

export function resolveNodeMotionUvTextureSlot(
  motion: Pick<UvMotion, "textureSlot">
): NodeMotionUvTextureSlot {
  return motion.textureSlot ?? "map";
}

export function getNodeAvailableMaterialSlots(
  snapshot: Pick<SceneSnapshot, "nodes">,
  nodeId: string
): NodeMotionMaterialSlotOption[] {
  const node = snapshot.nodes[nodeId];
  if (!supportsNodeUvMotion(node)) return [];
  if (node.kind === "imported" && node.remap?.status === "unresolved") return [];
  const ownerObjectId = node.kind === "object" ? node.objectId : node.ownerObjectId;

  const candidateNodes: SceneImportedGlbNode[] = [];
  const visited = new Set<string>();
  const visitSubtree = (currentId: string): void => {
    if (visited.has(currentId)) return;
    visited.add(currentId);
    const current = snapshot.nodes[currentId];
    if (!current) return;
    if (currentId !== nodeId && current.kind === "object") return;
    if (current.kind === "imported" && current.ownerObjectId === ownerObjectId) {
      candidateNodes.push(current);
    }
    for (const childId of current.children) {
      visitSubtree(childId);
    }
  };
  visitSubtree(nodeId);

  if (node.kind === "object") {
    for (const candidate of Object.values(snapshot.nodes)) {
      if (
        candidate.kind === "imported" &&
        candidate.ownerObjectId === ownerObjectId &&
        !visited.has(candidate.id)
      ) {
        visited.add(candidate.id);
        candidateNodes.push(candidate);
      }
    }
  }

  const slots: NodeMotionMaterialSlotOption[] = [];
  const seenKeys = new Set<string>();
  for (const candidate of candidateNodes) {
    if (candidate.remap?.status === "unresolved") continue;
    for (const slot of candidate.materialSlots ?? []) {
      if (seenKeys.has(slot.slotKey)) continue;
      seenKeys.add(slot.slotKey);
      slots.push({
        slotKey: slot.slotKey,
        label: slot.label,
        nodeId: candidate.id,
        importKey: candidate.importKey,
        ownerObjectId,
        slot
      });
    }
  }
  return slots;
}

export function resolveNodeUvMaterialSlot(
  snapshot: Pick<SceneSnapshot, "nodes">,
  nodeId: string,
  materialSlotKey: string | undefined
): NodeMotionMaterialSlotOption | null {
  if (!materialSlotKey || materialSlotKey.trim().length === 0) return null;
  return getNodeAvailableMaterialSlots(snapshot, nodeId).find((entry) => entry.slotKey === materialSlotKey) ?? null;
}

export function isNodeMotionUvMaterialSlotResolvedInSnapshot(
  snapshot: Pick<SceneSnapshot, "nodes">,
  nodeId: string,
  motion: Pick<UvMotion, "materialSlotKey">
): boolean {
  if (!motion.materialSlotKey) return true;
  return resolveNodeUvMaterialSlot(snapshot, nodeId, motion.materialSlotKey) !== null;
}

export function isUvMotionPropertyChannel(
  channel: NodeMotionPropertyChannel
): channel is "uv-motion" | `uv-motion:${string}` {
  return channel === "uv-motion" || channel.startsWith("uv-motion:");
}

export function doNodeMotionPropertyChannelsOverlap(
  left: NodeMotionPropertyChannel,
  right: NodeMotionPropertyChannel
): boolean {
  if (left === right) return true;
  if (isUvMotionPropertyChannel(left) && isUvMotionPropertyChannel(right)) {
    return left === "uv-motion" || right === "uv-motion";
  }
  return false;
}

export function isParticleMotion(motion: NodeMotion): motion is ParticleMotion {
  return motion.kind === "particle";
}

export function isCameraTransitionMotion(motion: NodeMotion): motion is CameraTransitionMotion {
  return motion.kind === "camera-transition";
}

export function resolveNodeMotionCameraView(
  snapshot: Partial<Pick<SceneSnapshot, "cameras">> | undefined,
  cameraViewId: string | undefined
): AuthoredCameraView | null {
  if (!snapshot?.cameras || !cameraViewId || cameraViewId.trim().length === 0) return null;
  return snapshot.cameras[cameraViewId] ?? null;
}

export function isNodeMotionCameraViewResolved(
  snapshot: Partial<Pick<SceneSnapshot, "cameras">> | undefined,
  cameraViewId: string | undefined
): boolean {
  return resolveNodeMotionCameraView(snapshot, cameraViewId) !== null;
}

export function resolveNodeMotionParticleAction(
  motion: Pick<ParticleMotion, "action">
): NodeMotionParticleAction {
  return motion.action ?? "toggle";
}

export type NodeMotionFlowMappingProperty = "flow-speed" | "flow-color";
export type NodeMotionFlowTargetMotion = FlowIndicatorMotion | UvMotion;

export function isNodeMotionFlowTarget(motion: NodeMotion | undefined): motion is NodeMotionFlowTargetMotion {
  return motion?.kind === "flow-indicator" || motion?.kind === "uv-motion";
}

export function supportsNodeMotionFlowColorTarget(motion: NodeMotionFlowTargetMotion): boolean {
  return motion.kind === "flow-indicator" || (motion.kind === "uv-motion" && motion.source === "preset");
}

export function isFlowColorDataMappingMotion(motion: NodeMotion): motion is FlowColorDataMappingMotion {
  return motion.kind === "data-mapping" && motion.property === "flow-color";
}

export function isFlowDataMappingProperty(
  property: NodeMotionDataMappingProperty
): property is NodeMotionFlowMappingProperty {
  return property === "flow-speed" || property === "flow-color";
}

export function supportsNodeMotionExplodePart(node: SceneNode | undefined): boolean {
  return node?.kind === "object" || node?.kind === "group" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh"));
}

export function isNodeMotionExplodePartResolved(
  snapshot: Pick<SceneSnapshot, "nodes">,
  partNodeId: string | undefined
): boolean {
  if (!partNodeId || partNodeId.trim().length === 0) return false;
  const part = snapshot.nodes[partNodeId];
  if (!supportsNodeMotionExplodePart(part)) return false;
  if (part?.kind === "imported" && part.remap?.status === "unresolved") return false;
  return true;
}

export function isExplodeMotion(motion: NodeMotion): motion is ExplodeMotion {
  return motion.kind === "explode";
}

export function resolveNodeMotionExplodeAction(motion: Pick<ExplodeMotion, "action">): NodeMotionExplodeAction {
  return motion.action ?? "toggle";
}

export function supportsNodeMotionKind(node: SceneNode | undefined, kind: NodeMotionKind): boolean {
  if (!supportsNodeMotion(node)) return false;
  if (kind === "material-transition") return supportsNodeMaterialMotion(node);
  if (kind === "scale") return supportsNodeScaleMotion(node);
  if (kind === "glb-clip") return supportsNodeGlbClipMotion(node);
  if (kind === "explode") return supportsNodeExplodeMotion(node);
  if (kind === "scan-light") return supportsNodeScanLightMotion(node);
  if (kind === "flow-indicator") return supportsNodeFlowIndicatorMotion(node);
  if (kind === "uv-motion") return supportsNodeUvMotion(node);
  if (kind === "particle") return supportsNodeParticleMotion(node);
  return true;
}

export function supportsNodeMotionTriggerTarget(node: SceneNode | undefined): boolean {
  return node?.kind === "object" || node?.kind === "group" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh"));
}

export function isGlbClipMotion(motion: NodeMotion): motion is GlbClipMotion {
  return motion.kind === "glb-clip";
}

function getGlbImportManifestFromSnapshot(
  snapshot: Pick<SceneSnapshot, "nodes"> & Partial<Pick<SceneSnapshot, "objects" | "assets">>,
  nodeId: string
) {
  const node = snapshot.nodes[nodeId];
  if (!node || node.kind !== "object") return null;
  const object = snapshot.objects?.[node.objectId];
  return (
    getGlbImportManifestFromMetadata(object?.asset.metadata) ??
    (object ? getGlbImportManifestFromMetadata(snapshot.assets?.[object.asset.id]?.metadata) : null)
  );
}

export function getGlbAnimationClipsFromSnapshot(
  snapshot: Pick<SceneSnapshot, "nodes"> & Partial<Pick<SceneSnapshot, "objects" | "assets">>,
  nodeId: string
): GlbAnimationClipInfo[] {
  const manifest = getGlbImportManifestFromSnapshot(snapshot, nodeId);
  if (!manifest) return [];
  return [...manifest.animations]
    .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
    .map((descriptor, fallbackIndex) => ({
      id: descriptor.id,
      index: descriptor.index ?? fallbackIndex,
      ...(descriptor.name ? { name: descriptor.name } : {}),
      ...(descriptor.durationSeconds !== undefined ? { durationSeconds: descriptor.durationSeconds } : {})
    }));
}

export function hasGlbImportManifestInSnapshot(
  snapshot: Pick<SceneSnapshot, "nodes"> & Partial<Pick<SceneSnapshot, "objects" | "assets">>,
  nodeId: string
): boolean {
  return getGlbImportManifestFromSnapshot(snapshot, nodeId) !== null;
}

export function resolveGlbAnimationClip<T extends { index: number; name?: string }>(
  clips: readonly T[],
  ref: Pick<GlbClipMotion, "clipName" | "clipIndex">
): T | null {
  const normalizedName = typeof ref.clipName === "string" && ref.clipName.trim().length > 0
    ? ref.clipName.trim()
    : undefined;
  const hasIndex = typeof ref.clipIndex === "number" && Number.isInteger(ref.clipIndex) && ref.clipIndex >= 0;
  if (normalizedName !== undefined && hasIndex) {
    const exact = clips.find((clip) => clip.index === ref.clipIndex && clip.name === normalizedName);
    if (exact) return exact;
    return clips.find((clip) => clip.name === normalizedName) ?? null;
  }
  if (normalizedName !== undefined) {
    return clips.find((clip) => clip.name === normalizedName) ?? null;
  }
  if (hasIndex) {
    return clips.find((clip) => clip.index === ref.clipIndex) ?? null;
  }
  return null;
}

export function formatGlbClipRef(ref: Pick<GlbClipMotion, "clipName" | "clipIndex">): string {
  if (typeof ref.clipName === "string" && ref.clipName.trim().length > 0) {
    return ref.clipName.trim();
  }
  if (typeof ref.clipIndex === "number" && Number.isInteger(ref.clipIndex) && ref.clipIndex >= 0) {
    return `#${ref.clipIndex + 1}`;
  }
  return "(none)";
}

export function isNodeMotionClipResolvedInSnapshot(
  snapshot: Pick<SceneSnapshot, "nodes"> & Partial<Pick<SceneSnapshot, "objects" | "assets">>,
  nodeId: string,
  motion: Pick<GlbClipMotion, "clipName" | "clipIndex">
): boolean {
  const clips = getGlbAnimationClipsFromSnapshot(snapshot, nodeId);
  return resolveGlbAnimationClip(clips, motion) !== null;
}

export function isTargetConstraintMotion(motion: NodeMotion): motion is FollowMotion | LookAtMotion {
  return motion.kind === "follow" || motion.kind === "look-at";
}

export function getCompatibleLookAtForwardAxes(
  axis: NodeMotionLookAtAxis
): readonly NodeMotionPathForwardAxis[] {
  if (axis === "x") return ["+z", "-z"];
  if (axis === "z") return ["+x", "-x"];
  return NODE_MOTION_PATH_FORWARD_AXES;
}

export function isCompatibleLookAtForwardAxis(
  axis: NodeMotionLookAtAxis,
  forwardAxis: NodeMotionPathForwardAxis | undefined
): boolean {
  return getCompatibleLookAtForwardAxes(axis).includes(forwardAxis ?? "+z");
}

export function supportsNodeMotionFollowTarget(node: SceneNode | undefined): boolean {
  return node?.kind === "object" || node?.kind === "group" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh" || node.source?.kind === "camera"));
}

export function isNodeMotionFollowTargetResolved(
  snapshot: Pick<SceneSnapshot, "nodes">,
  nodeId: string,
  targetNodeId: string | undefined
): boolean {
  if (!targetNodeId || targetNodeId === nodeId) return false;
  const target = snapshot.nodes[targetNodeId];
  if (!supportsNodeMotionFollowTarget(target)) return false;
  if (target?.kind === "imported" && target.remap?.status === "unresolved") return false;
  return true;
}

export function supportsNodeMotionPlayback(motion: NodeMotion): motion is BoundedNodeMotion {
  return motion.kind === "fixed-rotation" ||
    motion.kind === "one-way-translation" ||
    motion.kind === "material-transition" ||
    motion.kind === "scale" ||
    motion.kind === "path";
}

export function isTriggerableNodeMotion(motion: NodeMotion): motion is TriggerableNodeMotion {
  return motion.kind !== "data-mapping";
}

export function isNumericOnlyDataOperator(operator: NodeMotionDataOperator): boolean {
  return operator !== "eq" && operator !== "ne";
}

export function resolveNodeMotionPathTarget(
  node: SceneNode | undefined,
  pathMotionId?: string
): PathMotion | null {
  const pathMotions = getNodeMotions(node).filter((entry): entry is PathMotion => entry.kind === "path");
  if (pathMotions.length === 0) return null;
  if (pathMotionId !== undefined) {
    return pathMotions.find((entry) => entry.id === pathMotionId) ?? null;
  }
  return pathMotions[0] ?? null;
}

export function resolveNodeMotionFlowTarget(
  node: SceneNode | undefined,
  flowMotionId?: string,
  property?: NodeMotionFlowMappingProperty
): { motion: NodeMotionFlowTargetMotion; motionIndex: number } | null {
  const motions = getNodeMotions(node);
  let firstAny: { motion: NodeMotionFlowTargetMotion; motionIndex: number } | null = null;
  let firstColorCapable: { motion: NodeMotionFlowTargetMotion; motionIndex: number } | null = null;
  for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
    const entry = motions[motionIndex]!;
    if (!isNodeMotionFlowTarget(entry)) continue;
    if (flowMotionId !== undefined) {
      if (entry.id === flowMotionId) {
        return { motion: entry, motionIndex };
      }
    } else {
      if (!firstAny) {
        firstAny = { motion: entry, motionIndex };
      }
      if (!firstColorCapable && supportsNodeMotionFlowColorTarget(entry)) {
        firstColorCapable = { motion: entry, motionIndex };
      }
    }
  }
  if (flowMotionId !== undefined) return null;
  if (property === "flow-color") {
    return firstColorCapable ?? firstAny;
  }
  return firstAny;
}

export function getNodeMotionPropertyChannel(motion: NodeMotion): NodeMotionPropertyChannel {
  switch (motion.kind) {
    case "continuous-spin":
    case "fixed-rotation":
    case "look-at":
      return "rotation";
    case "ping-pong-translation":
    case "one-way-translation":
    case "path":
    case "follow":
      return "position";
    case "scale":
      return "scale";
    case "material-transition":
      return `material.${motion.property}`;
    case "glb-clip":
      return "glb-clip";
    case "explode":
      return "explode";
    case "scan-light":
      return "scan-light";
    case "flow-indicator":
      return "flow-indicator";
    case "uv-motion":
      return motion.materialSlotKey ? `uv-motion:${motion.materialSlotKey}` : "uv-motion";
    case "particle":
      return "particle";
    case "camera-transition":
      return "camera";
    case "data-mapping":
      if (motion.property === "path-progress") return "position";
      return motion.property;
  }
}

export function getNodeMotionPropertyChannels(
  motion: NodeMotion,
  node?: SceneNode
): readonly NodeMotionPropertyChannel[] {
  if (motion.kind === "path") {
    return motion.orientToPath ? ["position", "rotation"] : ["position"];
  }
  if (motion.kind === "data-mapping" && motion.property === "path-progress") {
    const resolvedPath = resolveNodeMotionPathTarget(node, motion.pathMotionId);
    return resolvedPath?.orientToPath ? ["position", "rotation"] : ["position"];
  }
  return [getNodeMotionPropertyChannel(motion)];
}

interface PathSegment {
  start: PathWaypoint;
  end: PathWaypoint;
  length: number;
  direction: PathWaypoint;
}

function buildPathSegments(waypoints: readonly PathWaypoint[]): { segments: PathSegment[]; totalLength: number } {
  const segments: PathSegment[] = [];
  let totalLength = 0;
  for (let index = 0; index < waypoints.length - 1; index += 1) {
    const start = waypoints[index]!;
    const end = waypoints[index + 1]!;
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const dz = end[2] - start[2];
    const length = Math.hypot(dx, dy, dz);
    if (length > 1e-9) {
      segments.push({
        start,
        end,
        length,
        direction: [dx / length, dy / length, dz / length]
      });
      totalLength += length;
    }
  }
  return { segments, totalLength };
}

export function computePathMotionLength(waypoints: readonly PathWaypoint[]): number {
  if (waypoints.length < 2) return 0;
  return buildPathSegments(waypoints).totalLength;
}

export function resolvePathMotionDurationSeconds(
  motion: Pick<PathMotion, "waypoints" | "startProgress" | "endProgress" | "timingMode" | "durationSeconds" | "speed">
): number {
  if (motion.timingMode === "duration") {
    return motion.durationSeconds;
  }
  const totalLength = computePathMotionLength(motion.waypoints);
  const travelDistance = totalLength * Math.abs(motion.endProgress - motion.startProgress);
  if (travelDistance <= 1e-9 || !Number.isFinite(motion.speed) || motion.speed <= 0) {
    return motion.durationSeconds;
  }
  return travelDistance / motion.speed;
}

export function evaluatePathMotionSample(
  waypoints: readonly PathWaypoint[],
  progress: number,
  options?: { reverseDirection?: boolean }
): PathMotionSample {
  if (waypoints.length === 0) {
    return { position: [0, 0, 0], tangent: null, totalLength: 0 };
  }
  const { segments, totalLength } = buildPathSegments(waypoints);
  if (segments.length === 0 || totalLength <= 1e-9) {
    const first = waypoints[0]!;
    return { position: [first[0], first[1], first[2]], tangent: null, totalLength: 0 };
  }
  const clamped = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;
  const reverse = Boolean(options?.reverseDirection);
  const orient = (dir: PathWaypoint): PathWaypoint => reverse
    ? [dir[0] === 0 ? 0 : -dir[0], dir[1] === 0 ? 0 : -dir[1], dir[2] === 0 ? 0 : -dir[2]]
    : [dir[0] === 0 ? 0 : dir[0], dir[1] === 0 ? 0 : dir[1], dir[2] === 0 ? 0 : dir[2]];

  if (clamped <= 0) {
    const first = segments[0]!;
    return {
      position: [first.start[0], first.start[1], first.start[2]],
      tangent: orient(first.direction),
      totalLength
    };
  }
  if (clamped >= 1) {
    const last = segments[segments.length - 1]!;
    return {
      position: [last.end[0], last.end[1], last.end[2]],
      tangent: orient(last.direction),
      totalLength
    };
  }

  const targetDistance = clamped * totalLength;
  let covered = 0;
  for (let index = 0; index < segments.length; index += 1) {
    const seg = segments[index]!;
    const segEnd = covered + seg.length;
    const isLast = index === segments.length - 1;
    const within = reverse ? targetDistance <= segEnd : targetDistance < segEnd;
    if (within || isLast) {
      const localT = Math.min(Math.max((targetDistance - covered) / seg.length, 0), 1);
      return {
        position: [
          seg.start[0] + (seg.end[0] - seg.start[0]) * localT,
          seg.start[1] + (seg.end[1] - seg.start[1]) * localT,
          seg.start[2] + (seg.end[2] - seg.start[2]) * localT
        ],
        tangent: orient(seg.direction),
        totalLength
      };
    }
    covered = segEnd;
  }
  const fallback = segments[segments.length - 1]!;
  return {
    position: [fallback.end[0], fallback.end[1], fallback.end[2]],
    tangent: orient(fallback.direction),
    totalLength
  };
}

export function resolveNodeMotionDataSourceNodeId(
  snapshot: Pick<SceneSnapshot, "nodes"> & Partial<Pick<SceneSnapshot, "dataSources">>,
  nodeId: string,
  sourceNodeId?: string
): string | null {
  if (sourceNodeId !== undefined) return sourceNodeId;
  const node = snapshot.nodes[nodeId];
  if (!node) return null;
  if (node.kind === "object") return node.id;
  if (node.kind === "imported") {
    if (snapshot.dataSources?.bindings[node.id]) {
      return node.id;
    }
    for (const candidate of Object.values(snapshot.nodes)) {
      if (candidate.kind === "object" && candidate.objectId === node.ownerObjectId) {
        return candidate.id;
      }
    }
  }
  return null;
}

export type NodeMotionDataBindingRef =
  | {
    kind: "mapping";
    sourceNodeId?: string;
    propertyKey: string;
    motion: DataMappingMotion;
  }
  | {
    kind: "trigger";
    sourceNodeId?: string;
    propertyKey: string;
    trigger: NodeMotionDataConditionTrigger;
  };

export function getNodeMotionDataBindingRef(motion: NodeMotion): NodeMotionDataBindingRef | null {
  if (motion.kind === "data-mapping") {
    return {
      kind: "mapping",
      ...(motion.sourceNodeId !== undefined ? { sourceNodeId: motion.sourceNodeId } : {}),
      propertyKey: motion.propertyKey,
      motion
    };
  }
  if (motion.trigger?.kind === "data-condition") {
    return {
      kind: "trigger",
      ...(motion.trigger.sourceNodeId !== undefined ? { sourceNodeId: motion.trigger.sourceNodeId } : {}),
      propertyKey: motion.trigger.propertyKey,
      trigger: motion.trigger
    };
  }
  return null;
}

export function evaluateNodeMotionDataCondition(
  trigger: NodeMotionDataConditionTrigger,
  value: DataParameterValue | null | undefined
): boolean {
  if (value === null || value === undefined) return false;
  return matchesDataComparison(trigger.operator, trigger.value, trigger.max, value);
}

export function evaluateNodeMotionDataMapping(
  motion: Pick<NumericDataMappingMotion, "inputMin" | "inputMax" | "outputMin" | "outputMax" | "clamp">,
  value: number
): number {
  const span = motion.inputMax - motion.inputMin;
  if (!Number.isFinite(value) || !Number.isFinite(span) || span === 0) return motion.outputMin;
  const rawT = (value - motion.inputMin) / span;
  const t = motion.clamp === false ? rawT : Math.min(Math.max(rawT, 0), 1);
  return motion.outputMin + (motion.outputMax - motion.outputMin) * t;
}

export function evaluateNodeMotionFlowColorMapping(
  motion: Pick<FlowColorDataMappingMotion, "colorRules">,
  value: DataParameterValue | null | undefined
): string | null {
  if (value === null || value === undefined) return null;
  const rules = motion.colorRules;
  if (rules && rules.length > 0) {
    for (const rule of rules) {
      if (matchesDataComparison(rule.operator, rule.value, rule.max, value)) {
        return rule.color;
      }
    }
    return null;
  }
  return normalizeDataColorHex(value);
}

export function evaluateScanLightBandCenter(
  elapsedMs: number,
  speed: number,
  bandLength: number,
  direction: NodeMotionScanDirection
): number {
  const safeElapsedSeconds = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) / 1000;
  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 0;
  const safeBand = Number.isFinite(bandLength) && bandLength > 0 ? Math.min(bandLength, 1) : 0.25;
  const halfBand = safeBand * 0.5;
  const travel = 1 + safeBand;
  const cycle = (safeElapsedSeconds * safeSpeed) % 1;
  return direction === "reverse"
    ? (1 + halfBand) - cycle * travel
    : -halfBand + cycle * travel;
}

function evaluateDirectedPhaseDelta(
  dtSeconds: number,
  speed: number,
  direction: "forward" | "reverse"
): number {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || !Number.isFinite(speed) || speed === 0) {
    return 0;
  }
  return dtSeconds * speed * (direction === "reverse" ? -1 : 1);
}

export function evaluateFlowIndicatorPhaseDelta(
  dtSeconds: number,
  speed: number,
  direction: NodeMotionFlowDirection
): number {
  return evaluateDirectedPhaseDelta(dtSeconds, speed, direction);
}

export function evaluateUvMotionPhaseDelta(
  dtSeconds: number,
  speed: number,
  direction: NodeMotionUvDirection
): number {
  return evaluateDirectedPhaseDelta(dtSeconds, speed, direction);
}

export function wrapUvMotionPhase(phase: number): number {
  if (!Number.isFinite(phase)) return 0;
  const mod = phase % 1;
  if (mod === 0) return 0;
  return mod < 0 ? mod + 1 : mod;
}

export function getNodeMotions(node: SceneNode | undefined): readonly NodeMotion[] {
  if (!supportsNodeMotion(node)) return [];
  if (node.motions && node.motions.length > 0) return node.motions;
  return node.motion ? [node.motion] : [];
}

export function hasNodeMotions(node: SceneNode | undefined): boolean {
  return getNodeMotions(node).length > 0;
}

export function cloneNodeMotionPlayback(playback: NodeMotionPlayback): NodeMotionPlayback {
  return { ...playback };
}

export function resolveNodeMotionPlayback(motion: BoundedNodeMotion | GlbClipMotion | ExplodeMotion): NodeMotionPlayback {
  return motion.playback ? { ...motion.playback } : { ...DEFAULT_NODE_MOTION_PLAYBACK };
}

export function cloneNodeMotionTrigger(trigger: NodeMotionTrigger): NodeMotionTrigger {
  if (trigger.kind === "scene-load") return { kind: "scene-load" };
  if (trigger.kind === "data-condition") {
    return {
      kind: "data-condition",
      ...(trigger.sourceNodeId !== undefined ? { sourceNodeId: trigger.sourceNodeId } : {}),
      propertyKey: trigger.propertyKey,
      operator: trigger.operator,
      value: trigger.value,
      ...(trigger.max !== undefined ? { max: trigger.max } : {})
    };
  }
  return trigger.targetNodeId !== undefined
    ? { kind: "click", targetNodeId: trigger.targetNodeId }
    : { kind: "click" };
}

export function resolveNodeMotionTrigger(motion: NodeMotion): NodeMotionTrigger {
  if (motion.kind === "data-mapping") return { ...DEFAULT_NODE_MOTION_TRIGGER };
  if (motion.trigger) return cloneNodeMotionTrigger(motion.trigger);
  if (isTargetConstraintMotion(motion) || motion.kind === "scan-light" || motion.kind === "flow-indicator" || motion.kind === "uv-motion") {
    return { kind: "scene-load" };
  }
  return { ...DEFAULT_NODE_MOTION_TRIGGER };
}

function cloneColorRules(rules: readonly NodeMotionColorRule[]): NodeMotionColorRule[] {
  return rules.map((rule) => ({
    operator: rule.operator,
    value: rule.value,
    ...(rule.max !== undefined ? { max: rule.max } : {}),
    color: rule.color
  }));
}

function clonePathWaypoints(waypoints: readonly PathWaypoint[]): PathWaypoint[] {
  return waypoints.map(([x, y, z]) => [x, y, z]);
}

function cloneExplodeParts(parts: readonly ExplodeMotionPart[]): ExplodeMotionPart[] {
  return parts.map((part) => ({
    nodeId: part.nodeId,
    direction: [part.direction[0], part.direction[1], part.direction[2]],
    distance: part.distance
  }));
}

export function cloneNodeMotion(motion: NodeMotion): NodeMotion {
  if (motion.kind === "data-mapping") {
    if (motion.property === "flow-color") {
      return {
        ...motion,
        ...(motion.colorRules !== undefined ? { colorRules: cloneColorRules(motion.colorRules) } : {})
      };
    }
    return { ...motion };
  }
  const trigger = motion.trigger ? cloneNodeMotionTrigger(motion.trigger) : undefined;
  if (motion.kind === "particle") {
    return {
      ...motion,
      direction: [motion.direction[0], motion.direction[1], motion.direction[2]],
      ...(trigger ? { trigger } : {})
    };
  }
  if (motion.kind === "follow") {
    return {
      ...motion,
      offset: [motion.offset[0], motion.offset[1], motion.offset[2]],
      ...(trigger ? { trigger } : {})
    };
  }
  if (motion.kind === "look-at") {
    return {
      ...motion,
      ...(trigger ? { trigger } : {})
    };
  }
  if (motion.kind === "glb-clip") {
    const playback = motion.playback ? { ...motion.playback } : undefined;
    return {
      ...motion,
      ...(playback ? { playback } : {}),
      ...(trigger ? { trigger } : {})
    };
  }
  if (motion.kind === "explode") {
    const playback = motion.playback ? { ...motion.playback } : undefined;
    return {
      ...motion,
      parts: cloneExplodeParts(motion.parts),
      ...(playback ? { playback } : {}),
      ...(trigger ? { trigger } : {})
    };
  }
  if (motion.kind === "path") {
    const playback = motion.playback ? { ...motion.playback } : undefined;
    return {
      ...motion,
      waypoints: clonePathWaypoints(motion.waypoints),
      ...(playback ? { playback } : {}),
      ...(trigger ? { trigger } : {})
    };
  }
  if (supportsNodeMotionPlayback(motion)) {
    const playback = motion.playback ? { ...motion.playback } : undefined;
    return {
      ...motion,
      ...(playback ? { playback } : {}),
      ...(trigger ? { trigger } : {})
    };
  }
  return {
    ...motion,
    ...(trigger ? { trigger } : {})
  };
}

export function cloneNodeMotions(motions: readonly NodeMotion[]): NodeMotion[] {
  return motions.map(cloneNodeMotion);
}

export function cloneNodeMotionFields(node: { motion?: NodeMotion; motions?: readonly NodeMotion[] }): {
  motion?: NodeMotion;
  motions?: NodeMotion[];
} {
  return {
    ...(node.motion ? { motion: cloneNodeMotion(node.motion) } : {}),
    ...(node.motions ? { motions: cloneNodeMotions(node.motions) } : {})
  };
}

export function remapNodeMotionTriggerTarget(
  motion: NodeMotion,
  idMap: Readonly<Record<string, string>>
): NodeMotion {
  let cloned = cloneNodeMotion(motion);
  if (cloned.kind === "data-mapping") {
    if (cloned.sourceNodeId && idMap[cloned.sourceNodeId]) {
      return { ...cloned, sourceNodeId: idMap[cloned.sourceNodeId] };
    }
    return cloned;
  }
  if (isTargetConstraintMotion(cloned) && cloned.targetNodeId && idMap[cloned.targetNodeId]) {
    cloned = { ...cloned, targetNodeId: idMap[cloned.targetNodeId] };
  }
  if (cloned.kind === "explode") {
    cloned = {
      ...cloned,
      parts: cloned.parts.map((part) => ({
        ...part,
        nodeId: idMap[part.nodeId] ?? part.nodeId,
        direction: [part.direction[0], part.direction[1], part.direction[2]]
      }))
    };
  }
  if (cloned.trigger?.kind === "click" && cloned.trigger.targetNodeId && idMap[cloned.trigger.targetNodeId]) {
    return {
      ...cloned,
      trigger: { kind: "click", targetNodeId: idMap[cloned.trigger.targetNodeId] }
    };
  }
  if (cloned.trigger?.kind === "data-condition" && cloned.trigger.sourceNodeId && idMap[cloned.trigger.sourceNodeId]) {
    return {
      ...cloned,
      trigger: { ...cloned.trigger, sourceNodeId: idMap[cloned.trigger.sourceNodeId] }
    };
  }
  return cloned;
}

export function remapNodeMotionsTriggerTargets(
  motions: readonly NodeMotion[],
  idMap: Readonly<Record<string, string>>
): NodeMotion[] {
  return motions.map((motion) => remapNodeMotionTriggerTarget(motion, idMap));
}

function mapNodeMotionFields(
  node: { motion?: NodeMotion; motions?: readonly NodeMotion[] },
  mapper: (motion: NodeMotion) => NodeMotion
): {
  motion?: NodeMotion;
  motions?: NodeMotion[];
} {
  return {
    ...(node.motion ? { motion: mapper(node.motion) } : {}),
    ...(node.motions ? { motions: node.motions.map(mapper) } : {})
  };
}

function remapUvMotionMaterialSlot(
  motion: NodeMotion,
  remapSlotKey: (slotKey: string) => string
): NodeMotion {
  if (motion.kind === "uv-motion" && motion.materialSlotKey !== undefined) {
    const nextSlotKey = remapSlotKey(motion.materialSlotKey);
    if (nextSlotKey !== motion.materialSlotKey) {
      return { ...motion, materialSlotKey: nextSlotKey };
    }
  }
  return motion;
}

export function remapNodeMotionFields(
  node: { motion?: NodeMotion; motions?: readonly NodeMotion[] },
  idMap: Readonly<Record<string, string>>,
  remapSlotKey?: (slotKey: string) => string
): {
  motion?: NodeMotion;
  motions?: NodeMotion[];
} {
  return mapNodeMotionFields(node, (motion) => {
    const remapped = remapNodeMotionTriggerTarget(motion, idMap);
    return remapSlotKey ? remapUvMotionMaterialSlot(remapped, remapSlotKey) : remapped;
  });
}

export function remapNodeMotionMaterialSlotFields(
  node: { motion?: NodeMotion; motions?: readonly NodeMotion[] },
  remapSlotKey: (slotKey: string) => string
): {
  motion?: NodeMotion;
  motions?: NodeMotion[];
} {
  return mapNodeMotionFields(node, (motion) =>
    remapUvMotionMaterialSlot(cloneNodeMotion(motion), remapSlotKey)
  );
}

export function isNodeMotionKind(value: unknown): value is NodeMotionKind {
  return NODE_MOTION_KINDS.some((kind) => kind === value);
}

export function isNodeMotionAxis(value: unknown): value is NodeMotionAxis {
  return NODE_MOTION_AXES.some((axis) => axis === value);
}

export function isNodeMotionEasing(value: unknown): value is NodeMotionEasing {
  return NODE_MOTION_EASINGS.some((easing) => easing === value);
}

export function isNodeMotionPlaybackMode(value: unknown): value is NodeMotionPlaybackMode {
  return NODE_MOTION_PLAYBACK_MODES.some((mode) => mode === value);
}

export function isNodeMotionEndBehavior(value: unknown): value is NodeMotionEndBehavior {
  return NODE_MOTION_END_BEHAVIORS.some((behavior) => behavior === value);
}

export function isNodeMotionTriggerKind(value: unknown): value is NodeMotionTriggerKind {
  return NODE_MOTION_TRIGGER_KINDS.some((kind) => kind === value);
}

export function isNodeMotionDataOperator(value: unknown): value is NodeMotionDataOperator {
  return NODE_MOTION_DATA_OPERATORS.some((operator) => operator === value);
}

export function isNodeMotionDataMappingProperty(value: unknown): value is NodeMotionDataMappingProperty {
  return NODE_MOTION_DATA_MAPPING_PROPERTIES.some((property) => property === value);
}

export function isNodeMotionScanDirection(value: unknown): value is NodeMotionScanDirection {
  return NODE_MOTION_SCAN_DIRECTIONS.some((direction) => direction === value);
}

export function isNodeMotionScanBandLength(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1;
}

export function isNodeMotionScanSpeed(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isNodeMotionFlowShape(value: unknown): value is NodeMotionFlowShape {
  return NODE_MOTION_FLOW_SHAPES.some((shape) => shape === value);
}

export function isNodeMotionFlowDirection(value: unknown): value is NodeMotionFlowDirection {
  return NODE_MOTION_FLOW_DIRECTIONS.some((direction) => direction === value);
}

export function isNodeMotionFlowSpeed(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isNodeMotionUvSource(value: unknown): value is NodeMotionUvSource {
  return NODE_MOTION_UV_SOURCES.some((source) => source === value);
}

export function isNodeMotionUvMaterialSlotKey(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isNodeMotionUvTextureSlot(value: unknown): value is NodeMotionUvTextureSlot {
  return NODE_MOTION_UV_TEXTURE_SLOTS.some((slot) => slot === value);
}

export function isNodeMotionUvPreset(value: unknown): value is NodeMotionUvPreset {
  return NODE_MOTION_UV_PRESETS.some((preset) => preset === value);
}

export function isNodeMotionUvAxis(value: unknown): value is NodeMotionUvAxis {
  return NODE_MOTION_UV_AXES.some((axis) => axis === value);
}

export function isNodeMotionUvDirection(value: unknown): value is NodeMotionUvDirection {
  return NODE_MOTION_UV_DIRECTIONS.some((direction) => direction === value);
}

export function isNodeMotionUvAction(value: unknown): value is NodeMotionUvAction {
  return NODE_MOTION_UV_ACTIONS.some((action) => action === value);
}

export function isNodeMotionUvSpeed(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isNodeMotionUvRepeat(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isNodeMotionParticlePreset(value: unknown): value is NodeMotionParticlePreset {
  return NODE_MOTION_PARTICLE_PRESETS.some((preset) => preset === value);
}

export function isNodeMotionParticleAction(value: unknown): value is NodeMotionParticleAction {
  return NODE_MOTION_PARTICLE_ACTIONS.some((action) => action === value);
}

export function isNodeMotionParticleEmissionRange(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isNodeMotionParticleCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= NODE_MOTION_PARTICLE_MAX_COUNT;
}

export function isNodeMotionParticleLifetime(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isNodeMotionParticleSpeed(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isParticleDirection(value: unknown): value is ParticleDirection {
  if (!isVector(value, 3)) return false;
  return Math.hypot(value[0], value[1], value[2]) > 1e-9;
}

export function isNodeMotionColorRule(value: unknown): value is NodeMotionColorRule {
  if (!isPlainRecord(value)) return false;
  if (!hasOnlyKeys(value, ["operator", "value", "max", "color"])) return false;
  if (!isNodeMotionDataOperator(value.operator) || !isColorString(value.color)) return false;
  if (value.operator === "between") {
    return isFiniteNumber(value.value) && isFiniteNumber(value.max) && value.value <= value.max;
  }
  if ("max" in value) return false;
  if (!isNumericOnlyDataOperator(value.operator)) {
    return isValidDataConditionValue(value.value);
  }
  return isFiniteNumber(value.value);
}

export function isNodeMotionColorRuleList(value: unknown): value is NodeMotionColorRule[] {
  return Array.isArray(value) && value.every(isNodeMotionColorRule);
}

export function isNodeMotionPathTimingMode(value: unknown): value is NodeMotionPathTimingMode {
  return NODE_MOTION_PATH_TIMING_MODES.some((mode) => mode === value);
}

export function isNodeMotionPathForwardAxis(value: unknown): value is NodeMotionPathForwardAxis {
  return NODE_MOTION_PATH_FORWARD_AXES.some((axis) => axis === value);
}

export function isNodeMotionFollowAxes(value: unknown): value is NodeMotionFollowAxes {
  return NODE_MOTION_FOLLOW_AXES.some((axes) => axes === value);
}

export function isNodeMotionLookAtAxis(value: unknown): value is NodeMotionLookAtAxis {
  return NODE_MOTION_LOOK_AT_AXES.some((axis) => axis === value);
}

export function isNodeMotionDamping(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isFollowOffset(value: unknown): value is FollowOffset {
  return isVector(value, 3);
}

export function isNodeMotionPathProgress(value: unknown): value is number {
  return isFiniteRange(value, 0, 1);
}

export function isNodeMotionPathSpeed(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isPathWaypoint(value: unknown): value is PathWaypoint {
  return isVector(value, 3);
}

export function isPathWaypointList(value: unknown): value is PathWaypoint[] {
  return Array.isArray(value) && value.length >= 2 && value.every(isPathWaypoint);
}

export function isValidNodeMotionDataPropertyKey(value: unknown): value is string {
  return typeof value === "string" && !/[\u0000-\u001f\u007f]/.test(value);
}

function isValidDataConditionValue(value: unknown): value is DataParameterValue {
  return typeof value === "string" || typeof value === "boolean" || isFiniteNumber(value);
}

export function isNodeMotionMaterialProperty(value: unknown): value is NodeMotionMaterialProperty {
  return NODE_MOTION_MATERIAL_PROPERTIES.some((property) => property === value);
}

export function isNodeMotionScaleOrigin(value: unknown): value is NodeMotionScaleOrigin {
  return NODE_MOTION_SCALE_ORIGINS.some((origin) => origin === value);
}

export function isNodeMotionScaleFactor(value: unknown): value is number {
  return isFiniteRange(value, 0, Number.POSITIVE_INFINITY);
}

function isFiniteNonZeroNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value !== 0;
}

export function isNodeMotionId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isNodeMotionSpeed(value: unknown): value is number {
  return isFiniteNonZeroNumber(value);
}

export function isNodeMotionDegrees(value: unknown): value is number {
  return isFiniteNumber(value);
}

export function isNodeMotionDistance(value: unknown): value is number {
  return isFiniteNonZeroNumber(value);
}

export function isNodeMotionOneWayDistance(value: unknown): value is number {
  return isFiniteNumber(value);
}

export function isNodeMotionDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isNodeMotionDelay(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isNodeMotionOpacity(value: unknown): value is number {
  return isFiniteRange(value, 0, 1);
}

export function isNodeMotionEmissiveIntensity(value: unknown): value is number {
  return isFiniteRange(value, 0, Number.POSITIVE_INFINITY);
}

export function isNodeMotionClipSpeed(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isNodeMotionClipRepetitions(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

export function isNodeMotionExplodeAction(value: unknown): value is NodeMotionExplodeAction {
  return NODE_MOTION_EXPLODE_ACTIONS.some((action) => action === value);
}

export function isExplodeDirection(value: unknown): value is ExplodeDirection {
  if (!isVector(value, 3)) return false;
  return Math.hypot(value[0], value[1], value[2]) > 1e-9;
}

export function isNodeMotionExplodeDistance(value: unknown): value is number {
  return isFiniteRange(value, 0, Number.POSITIVE_INFINITY);
}

export function isNodeMotionExplodeStagger(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isExplodeMotionPart(value: unknown): value is ExplodeMotionPart {
  if (!isPlainRecord(value)) return false;
  return hasOnlyKeys(value, ["nodeId", "direction", "distance"]) &&
    typeof value.nodeId === "string" &&
    value.nodeId.trim().length > 0 &&
    isExplodeDirection(value.direction) &&
    isNodeMotionExplodeDistance(value.distance);
}

export function isExplodeMotionPartList(value: unknown): value is ExplodeMotionPart[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const part of value) {
    if (!isExplodeMotionPart(part)) return false;
    if (seen.has(part.nodeId)) return false;
    seen.add(part.nodeId);
  }
  return true;
}

export function computeExplodePartOffset(
  direction: ExplodeDirection,
  distance: number
): [number, number, number] {
  const length = Math.hypot(direction[0], direction[1], direction[2]);
  if (!Number.isFinite(length) || length <= 1e-9 || !Number.isFinite(distance) || distance === 0) {
    return [0, 0, 0];
  }
  const scale = distance / length;
  const ox = direction[0] * scale;
  const oy = direction[1] * scale;
  const oz = direction[2] * scale;
  return [
    ox === 0 ? 0 : ox,
    oy === 0 ? 0 : oy,
    oz === 0 ? 0 : oz
  ];
}

export function isNodeMotionPlayback(value: unknown): value is NodeMotionPlayback {
  if (!isPlainRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 3 &&
    isNodeMotionPlaybackMode(value.mode) &&
    isNodeMotionDelay(value.delaySeconds) &&
    isNodeMotionEndBehavior(value.endBehavior);
}

export function isNodeMotionTrigger(value: unknown): value is NodeMotionTrigger {
  if (!isPlainRecord(value)) return false;
  const keys = Object.keys(value);
  if (value.kind === "scene-load") {
    return keys.length === 1;
  }
  if (value.kind === "click") {
    if (keys.length === 1) return true;
    return keys.length === 2 &&
      "targetNodeId" in value &&
      typeof value.targetNodeId === "string" &&
      value.targetNodeId.trim().length > 0;
  }
  if (value.kind === "data-condition") {
    if (!hasOnlyKeys(value, ["kind", "sourceNodeId", "propertyKey", "operator", "value", "max"])) {
      return false;
    }
    if ("sourceNodeId" in value && (typeof value.sourceNodeId !== "string" || value.sourceNodeId.trim().length === 0)) {
      return false;
    }
    if (!isValidNodeMotionDataPropertyKey(value.propertyKey) || !isNodeMotionDataOperator(value.operator)) {
      return false;
    }
    if (value.operator === "between") {
      return isFiniteNumber(value.value) && isFiniteNumber(value.max) && value.value <= value.max;
    }
    if ("max" in value) return false;
    if (!isNumericOnlyDataOperator(value.operator)) {
      return isValidDataConditionValue(value.value);
    }
    return isFiniteNumber(value.value);
  }
  return false;
}

export function evaluateNodeMotionEasing(easing: NodeMotionEasing, progress: number): number {
  const t = Math.min(Math.max(progress, 0), 1);
  if (easing === "linear") return t;
  if (easing === "ease-in") return t * t * t;
  if (easing === "ease-out") return 1 - (1 - t) ** 3;
  if (easing === "ease-out-back") {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  }
  if (easing === "ease-out-elastic") {
    if (t === 0 || t === 1) return t;
    const c4 = (2 * Math.PI) / 3;
    return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  }
  return (1 - Math.cos(Math.PI * t)) / 2;
}

export function evaluateBoundedMotionFrame(
  elapsedMs: number,
  durationSeconds: number,
  easing: NodeMotionEasing,
  playback: NodeMotionPlayback
): { progress: number; active: boolean; inFirstLeg: boolean; reversing: boolean } {
  const elapsed = Math.max(0, elapsedMs);
  const delayMs = playback.delaySeconds * 1000;
  if (delayMs > 0 && elapsed < delayMs) {
    return { progress: 0, active: true, inFirstLeg: true, reversing: false };
  }
  const activeElapsed = Math.max(0, elapsed - delayMs);
  const durationMs = durationSeconds * 1000;
  if (playback.mode === "once") {
    if (activeElapsed >= durationMs) {
      return {
        progress: playback.endBehavior === "reset" ? 0 : 1,
        active: false,
        inFirstLeg: true,
        reversing: false
      };
    }
    return {
      progress: evaluateNodeMotionEasing(easing, activeElapsed / durationMs),
      active: true,
      inFirstLeg: true,
      reversing: false
    };
  }
  if (playback.mode === "loop") {
    const cycleElapsed = activeElapsed % durationMs;
    return {
      progress: evaluateNodeMotionEasing(easing, cycleElapsed / durationMs),
      active: true,
      inFirstLeg: activeElapsed < durationMs,
      reversing: false
    };
  }
  const cycleElapsed = activeElapsed % (durationMs * 2);
  const reversing = cycleElapsed > durationMs;
  const legProgress = !reversing
    ? cycleElapsed / durationMs
    : 2 - cycleElapsed / durationMs;
  return {
    progress: evaluateNodeMotionEasing(easing, legProgress),
    active: true,
    inFirstLeg: activeElapsed < durationMs,
    reversing
  };
}

export function evaluateGlbClipFrame(
  elapsedMs: number,
  clipDurationSeconds: number,
  speed: number,
  playback: NodeMotionPlayback,
  repetitions?: number
): GlbClipFrameEvaluation {
  const elapsed = Math.max(0, elapsedMs);
  const delayMs = playback.delaySeconds * 1000;
  if (delayMs > 0 && elapsed < delayMs) {
    return {
      clipTimeSeconds: 0,
      active: true,
      inDelay: true,
      inFirstLeg: true,
      handoffProgress: 0,
      resetToBase: false
    };
  }
  const activeElapsedSeconds = Math.max(0, elapsed - delayMs) / 1000;
  const effectiveSpeed = isNodeMotionClipSpeed(speed) ? speed : 1;
  const duration = Number.isFinite(clipDurationSeconds) && clipDurationSeconds > 0 ? clipDurationSeconds : 0;
  const finiteRepetitions = repetitions !== undefined && isNodeMotionClipRepetitions(repetitions)
    ? repetitions
    : undefined;

  if (duration === 0) {
    const finite = playback.mode === "once" || finiteRepetitions !== undefined;
    return {
      clipTimeSeconds: 0,
      active: !finite,
      inDelay: false,
      inFirstLeg: true,
      handoffProgress: 1,
      resetToBase: finite && playback.endBehavior === "reset"
    };
  }

  const scaledTime = activeElapsedSeconds * effectiveSpeed;
  if (playback.mode === "once") {
    if (scaledTime >= duration) {
      return {
        clipTimeSeconds: duration,
        active: false,
        inDelay: false,
        inFirstLeg: true,
        handoffProgress: 1,
        resetToBase: playback.endBehavior === "reset"
      };
    }
    return {
      clipTimeSeconds: scaledTime,
      active: true,
      inDelay: false,
      inFirstLeg: true,
      handoffProgress: scaledTime / duration,
      resetToBase: false
    };
  }

  if (playback.mode === "loop") {
    if (finiteRepetitions !== undefined && scaledTime >= finiteRepetitions * duration) {
      return {
        clipTimeSeconds: duration,
        active: false,
        inDelay: false,
        inFirstLeg: finiteRepetitions === 1,
        handoffProgress: 1,
        resetToBase: playback.endBehavior === "reset"
      };
    }
    const inFirstLeg = scaledTime < duration;
    return {
      clipTimeSeconds: scaledTime % duration,
      active: true,
      inDelay: false,
      inFirstLeg,
      handoffProgress: inFirstLeg ? scaledTime / duration : 1,
      resetToBase: false
    };
  }

  const cycleDuration = duration * 2;
  if (finiteRepetitions !== undefined && scaledTime >= finiteRepetitions * cycleDuration) {
    return {
      clipTimeSeconds: 0,
      active: false,
      inDelay: false,
      inFirstLeg: false,
      handoffProgress: 1,
      resetToBase: playback.endBehavior === "reset"
    };
  }
  const cycleTime = scaledTime % cycleDuration;
  const inFirstLeg = scaledTime < duration;
  return {
    clipTimeSeconds: cycleTime <= duration ? cycleTime : cycleDuration - cycleTime,
    active: true,
    inDelay: false,
    inFirstLeg,
    handoffProgress: inFirstLeg ? scaledTime / duration : 1,
    resetToBase: false
  };
}

export function evaluateExplodeFrame(
  elapsedMs: number,
  partCount: number,
  durationSeconds: number,
  staggerSeconds: number,
  easing: NodeMotionEasing,
  playback: NodeMotionPlayback,
  phase: ExplodePhase
): ExplodeFrameEvaluation {
  const count = Math.max(0, Math.floor(partCount));
  const elapsed = Math.max(0, elapsedMs);
  const delayMs = playback.delaySeconds * 1000;
  if (delayMs > 0 && elapsed < delayMs) {
    return {
      partProgress: Array.from({ length: count }, () => 0),
      active: true,
      inDelay: true,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    };
  }
  const activeElapsed = Math.max(0, elapsed - delayMs);
  const durationMs = durationSeconds * 1000;
  const staggerMs = Math.max(0, staggerSeconds) * 1000;
  const totalLegMs = Math.max(0, count - 1) * staggerMs + durationMs;

  const sampleLeg = (legElapsedMs: number, reverseOrder: boolean, invert: boolean): number[] => {
    const progresses = new Array<number>(count);
    for (let index = 0; index < count; index += 1) {
      const orderIndex = reverseOrder ? count - 1 - index : index;
      const partStartMs = orderIndex * staggerMs;
      const raw = Math.min(Math.max((legElapsedMs - partStartMs) / durationMs, 0), 1);
      const eased = evaluateNodeMotionEasing(easing, raw);
      progresses[index] = invert ? 1 - eased : eased;
    }
    return progresses;
  };

  const forwardReverseOrder = phase === "reassemble";

  if (playback.mode === "once") {
    if (activeElapsed >= totalLegMs) {
      const resetToBase = phase === "explode" && playback.endBehavior === "reset";
      return {
        partProgress: Array.from({ length: count }, () => (resetToBase ? 0 : 1)),
        active: false,
        inDelay: false,
        inFirstLeg: true,
        reversing: false,
        resetToBase
      };
    }
    return {
      partProgress: sampleLeg(activeElapsed, forwardReverseOrder, false),
      active: true,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    };
  }

  if (playback.mode === "loop") {
    const cycleElapsed = activeElapsed % totalLegMs;
    return {
      partProgress: sampleLeg(cycleElapsed, forwardReverseOrder, false),
      active: true,
      inDelay: false,
      inFirstLeg: activeElapsed < totalLegMs,
      reversing: false,
      resetToBase: false
    };
  }

  const cycleElapsed = activeElapsed % (totalLegMs * 2);
  const reversing = cycleElapsed > totalLegMs;
  const legElapsed = reversing ? cycleElapsed - totalLegMs : cycleElapsed;
  const reverseOrder = reversing ? !forwardReverseOrder : forwardReverseOrder;
  return {
    partProgress: sampleLeg(legElapsed, reverseOrder, reversing),
    active: true,
    inDelay: false,
    inFirstLeg: activeElapsed < totalLegMs,
    reversing,
    resetToBase: false
  };
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function isNodeMotion(value: unknown): value is NodeMotion {
  if (!isPlainRecord(value)) return false;
  if ("id" in value && !isNodeMotionId(value.id)) return false;
  if (value.kind === "data-mapping") {
    if ("sourceNodeId" in value && (typeof value.sourceNodeId !== "string" || value.sourceNodeId.trim().length === 0)) {
      return false;
    }
    if (!isValidNodeMotionDataPropertyKey(value.propertyKey) || !isNodeMotionDataMappingProperty(value.property)) {
      return false;
    }
    if (value.property === "flow-color") {
      if ("flowMotionId" in value && !isNodeMotionId(value.flowMotionId)) return false;
      if ("colorRules" in value && !isNodeMotionColorRuleList(value.colorRules)) return false;
      return hasOnlyKeys(value, [
        "id",
        "kind",
        "sourceNodeId",
        "propertyKey",
        "property",
        "flowMotionId",
        "colorRules"
      ]);
    }
    if ("clamp" in value && typeof value.clamp !== "boolean") return false;
    if (
      !isFiniteNumber(value.inputMin) ||
      !isFiniteNumber(value.inputMax) ||
      value.inputMin === value.inputMax ||
      !isFiniteNumber(value.outputMin) ||
      !isFiniteNumber(value.outputMax)
    ) {
      return false;
    }
    if (value.property === "path-progress") {
      if ("axis" in value || "flowMotionId" in value) return false;
      if ("pathMotionId" in value && !isNodeMotionId(value.pathMotionId)) return false;
      return hasOnlyKeys(value, [
        "id",
        "kind",
        "sourceNodeId",
        "propertyKey",
        "property",
        "pathMotionId",
        "inputMin",
        "inputMax",
        "outputMin",
        "outputMax",
        "clamp"
      ]);
    }
    if (value.property === "flow-speed") {
      if ("axis" in value || "pathMotionId" in value) return false;
      if ("flowMotionId" in value && !isNodeMotionId(value.flowMotionId)) return false;
      return hasOnlyKeys(value, [
        "id",
        "kind",
        "sourceNodeId",
        "propertyKey",
        "property",
        "flowMotionId",
        "inputMin",
        "inputMax",
        "outputMin",
        "outputMax",
        "clamp"
      ]);
    }
    if ("pathMotionId" in value || "flowMotionId" in value) return false;
    return isNodeMotionAxis(value.axis) &&
      hasOnlyKeys(value, [
        "id",
        "kind",
        "sourceNodeId",
        "propertyKey",
        "property",
        "axis",
        "inputMin",
        "inputMax",
        "outputMin",
        "outputMax",
        "clamp"
      ]);
  }
  if ("trigger" in value && !isNodeMotionTrigger(value.trigger)) return false;
  if (value.kind === "scan-light") {
    return isNodeMotionAxis(value.axis) &&
      isNodeMotionScanDirection(value.direction) &&
      isColorString(value.color) &&
      isNodeMotionScanBandLength(value.bandLength) &&
      isNodeMotionScanSpeed(value.speed) &&
      hasOnlyKeys(value, ["id", "kind", "axis", "direction", "color", "bandLength", "speed", "trigger"]);
  }
  if (value.kind === "flow-indicator") {
    return isNodeMotionFlowShape(value.shape) &&
      isNodeMotionAxis(value.axis) &&
      isNodeMotionFlowDirection(value.direction) &&
      isColorString(value.color) &&
      isNodeMotionFlowSpeed(value.speed) &&
      hasOnlyKeys(value, ["id", "kind", "shape", "axis", "direction", "color", "speed", "trigger"]);
  }
  if (value.kind === "uv-motion") {
    if ("action" in value && !isNodeMotionUvAction(value.action)) return false;
    if ("materialSlotKey" in value && !isNodeMotionUvMaterialSlotKey(value.materialSlotKey)) return false;
    if ("textureSlot" in value && !isNodeMotionUvTextureSlot(value.textureSlot)) return false;
    return isNodeMotionUvSource(value.source) &&
      isNodeMotionUvPreset(value.preset) &&
      isNodeMotionUvAxis(value.axis) &&
      isNodeMotionUvDirection(value.direction) &&
      isNodeMotionUvSpeed(value.speed) &&
      isNodeMotionUvRepeat(value.repeatAlong) &&
      isNodeMotionUvRepeat(value.repeatAcross) &&
      isColorString(value.color) &&
      isNodeMotionOpacity(value.opacity) &&
      hasOnlyKeys(value, [
        "id",
        "kind",
        "source",
        "materialSlotKey",
        "preset",
        "textureSlot",
        "axis",
        "direction",
        "speed",
        "repeatAlong",
        "repeatAcross",
        "color",
        "opacity",
        "action",
        "trigger"
      ]);
  }
  if (value.kind === "particle") {
    if ("action" in value && !isNodeMotionParticleAction(value.action)) return false;
    return isNodeMotionParticlePreset(value.preset) &&
      isNodeMotionParticleEmissionRange(value.emissionRange) &&
      isNodeMotionParticleCount(value.count) &&
      isNodeMotionParticleLifetime(value.lifetimeSeconds) &&
      isNodeMotionParticleSpeed(value.speed) &&
      isParticleDirection(value.direction) &&
      isColorString(value.color) &&
      hasOnlyKeys(value, [
        "id",
        "kind",
        "preset",
        "action",
        "emissionRange",
        "count",
        "lifetimeSeconds",
        "speed",
        "direction",
        "color",
        "trigger"
      ]);
  }
  if (value.kind === "camera-transition") {
    if ("cameraViewId" in value && (typeof value.cameraViewId !== "string" || value.cameraViewId.trim().length === 0)) {
      return false;
    }
    if ("delaySeconds" in value && !isNodeMotionDelay(value.delaySeconds)) {
      return false;
    }
    return isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, ["id", "kind", "cameraViewId", "durationSeconds", "easing", "delaySeconds", "trigger"]);
  }
  if (value.kind === "follow") {
    if ("targetNodeId" in value && (typeof value.targetNodeId !== "string" || value.targetNodeId.trim().length === 0)) {
      return false;
    }
    return isNodeMotionFollowAxes(value.axes) &&
      isFollowOffset(value.offset) &&
      isNodeMotionDamping(value.damping) &&
      hasOnlyKeys(value, ["id", "kind", "targetNodeId", "axes", "offset", "damping", "trigger"]);
  }
  if (value.kind === "look-at") {
    if ("targetNodeId" in value && (typeof value.targetNodeId !== "string" || value.targetNodeId.trim().length === 0)) {
      return false;
    }
    if ("forwardAxis" in value && !isNodeMotionPathForwardAxis(value.forwardAxis)) return false;
    return isNodeMotionLookAtAxis(value.axis) &&
      isCompatibleLookAtForwardAxis(value.axis, value.forwardAxis as NodeMotionPathForwardAxis | undefined) &&
      isNodeMotionDamping(value.damping) &&
      hasOnlyKeys(value, ["id", "kind", "targetNodeId", "axis", "forwardAxis", "damping", "trigger"]);
  }
  if (value.kind === "glb-clip") {
    if ("clipName" in value && (typeof value.clipName !== "string" || value.clipName.trim().length === 0)) {
      return false;
    }
    if ("clipIndex" in value && (typeof value.clipIndex !== "number" || !Number.isInteger(value.clipIndex) || value.clipIndex < 0)) {
      return false;
    }
    if ("playback" in value && !isNodeMotionPlayback(value.playback)) return false;
    const playbackMode = "playback" in value && isNodeMotionPlayback(value.playback) ? value.playback.mode : "once";
    if ("repetitions" in value) {
      if (playbackMode === "once" || !isNodeMotionClipRepetitions(value.repetitions)) {
        return false;
      }
    }
    return isNodeMotionClipSpeed(value.speed) &&
      hasOnlyKeys(value, ["id", "kind", "clipName", "clipIndex", "speed", "playback", "repetitions", "trigger"]);
  }
  if (value.kind === "explode") {
    if ("action" in value && !isNodeMotionExplodeAction(value.action)) return false;
    if ("playback" in value && !isNodeMotionPlayback(value.playback)) return false;
    return isExplodeMotionPartList(value.parts) &&
      isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionExplodeStagger(value.staggerSeconds) &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, [
        "id",
        "kind",
        "action",
        "parts",
        "durationSeconds",
        "staggerSeconds",
        "easing",
        "playback",
        "trigger"
      ]);
  }
  if (value.kind === "path") {
    if ("playback" in value && !isNodeMotionPlayback(value.playback)) return false;
    if ("forwardAxis" in value && !isNodeMotionPathForwardAxis(value.forwardAxis)) return false;
    return isPathWaypointList(value.waypoints) &&
      isNodeMotionPathProgress(value.startProgress) &&
      isNodeMotionPathProgress(value.endProgress) &&
      isNodeMotionPathTimingMode(value.timingMode) &&
      isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionPathSpeed(value.speed) &&
      typeof value.orientToPath === "boolean" &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, [
        "id",
        "kind",
        "waypoints",
        "startProgress",
        "endProgress",
        "timingMode",
        "durationSeconds",
        "speed",
        "orientToPath",
        "forwardAxis",
        "easing",
        "playback",
        "trigger"
      ]);
  }
  if (value.kind === "material-transition") {
    if ("playback" in value && !isNodeMotionPlayback(value.playback)) return false;
    if (!isNodeMotionDuration(value.durationSeconds) || !isNodeMotionEasing(value.easing)) return false;
    if (value.property === "color") {
      return isColorString(value.color) &&
        hasOnlyKeys(value, ["id", "kind", "property", "color", "durationSeconds", "easing", "playback", "trigger"]);
    }
    if (value.property === "highlight") {
      return isColorString(value.color) &&
        isNodeMotionEmissiveIntensity(value.emissiveIntensity) &&
        hasOnlyKeys(value, ["id", "kind", "property", "color", "emissiveIntensity", "durationSeconds", "easing", "playback", "trigger"]);
    }
    if (value.property === "opacity") {
      return isNodeMotionOpacity(value.opacity) &&
        hasOnlyKeys(value, ["id", "kind", "property", "opacity", "durationSeconds", "easing", "playback", "trigger"]);
    }
    return false;
  }
  if (value.kind === "scale") {
    if ("playback" in value && !isNodeMotionPlayback(value.playback)) return false;
    return isNodeMotionScaleFactor(value.fromScale) &&
      isNodeMotionScaleFactor(value.toScale) &&
      isNodeMotionScaleOrigin(value.origin) &&
      isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, ["id", "kind", "fromScale", "toScale", "origin", "durationSeconds", "easing", "playback", "trigger"]);
  }
  if (!isNodeMotionAxis(value.axis)) return false;
  if (value.kind === "continuous-spin") {
    return isNodeMotionSpeed(value.degreesPerSecond) &&
      hasOnlyKeys(value, ["id", "kind", "axis", "degreesPerSecond", "trigger"]);
  }
  if (value.kind === "ping-pong-translation") {
    return isNodeMotionDistance(value.distance) &&
      isNodeMotionDuration(value.durationSeconds) &&
      hasOnlyKeys(value, ["id", "kind", "axis", "distance", "durationSeconds", "trigger"]);
  }
  if ("playback" in value && !isNodeMotionPlayback(value.playback)) return false;
  if (value.kind === "fixed-rotation") {
    return isNodeMotionDegrees(value.degrees) &&
      isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, ["id", "kind", "axis", "degrees", "durationSeconds", "easing", "playback", "trigger"]);
  }
  if (value.kind === "one-way-translation") {
    return isNodeMotionOneWayDistance(value.distance) &&
      isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, ["id", "kind", "axis", "distance", "durationSeconds", "easing", "playback", "trigger"]);
  }
  return false;
}

export function isNodeMotionList(value: unknown): value is NodeMotion[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  const ids = new Set<string>();
  for (const entry of value) {
    if (!isNodeMotion(entry)) return false;
    if (entry.id !== undefined) {
      if (ids.has(entry.id)) return false;
      ids.add(entry.id);
    }
  }
  return true;
}

function areNodeMotionPlaybacksEqual(
  left: NodeMotionPlayback | undefined,
  right: NodeMotionPlayback | undefined
): boolean {
  if (left === undefined || right === undefined) return left === right;
  return left.mode === right.mode &&
    left.delaySeconds === right.delaySeconds &&
    left.endBehavior === right.endBehavior;
}

function areNodeMotionTriggersEqual(
  left: NodeMotionTrigger | undefined,
  right: NodeMotionTrigger | undefined
): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (left.kind !== right.kind) return false;
  if (left.kind === "scene-load") return true;
  if (left.kind === "data-condition") {
    return right.kind === "data-condition" &&
      left.sourceNodeId === right.sourceNodeId &&
      left.propertyKey === right.propertyKey &&
      left.operator === right.operator &&
      left.value === right.value &&
      left.max === right.max;
  }
  return right.kind === "click" && left.targetNodeId === right.targetNodeId;
}

function arePathWaypointsEqual(left: readonly PathWaypoint[], right: readonly PathWaypoint[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((point, index) => {
    const other = right[index]!;
    return point[0] === other[0] && point[1] === other[1] && point[2] === other[2];
  });
}

function areExplodePartsEqual(left: readonly ExplodeMotionPart[], right: readonly ExplodeMotionPart[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((part, index) => {
    const other = right[index]!;
    return part.nodeId === other.nodeId &&
      part.direction[0] === other.direction[0] &&
      part.direction[1] === other.direction[1] &&
      part.direction[2] === other.direction[2] &&
      part.distance === other.distance;
  });
}

function areColorRulesEqual(
  left: readonly NodeMotionColorRule[] | undefined,
  right: readonly NodeMotionColorRule[] | undefined
): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (left.length !== right.length) return false;
  return left.every((rule, index) => {
    const other = right[index]!;
    return rule.operator === other.operator &&
      rule.value === other.value &&
      rule.max === other.max &&
      rule.color === other.color;
  });
}

export function areNodeMotionsEqual(left: NodeMotion | undefined, right: NodeMotion | undefined): boolean {
  if (!left || !right || left.kind !== right.kind || left.id !== right.id) return false;
  if (left.kind === "data-mapping") {
    if (right.kind !== "data-mapping" || left.property !== right.property) return false;
    if (left.sourceNodeId !== right.sourceNodeId || left.propertyKey !== right.propertyKey) return false;
    if (left.property === "flow-color") {
      return right.property === "flow-color" &&
        left.flowMotionId === right.flowMotionId &&
        areColorRulesEqual(left.colorRules, right.colorRules);
    }
    return right.property !== "flow-color" &&
      left.axis === right.axis &&
      left.pathMotionId === right.pathMotionId &&
      left.flowMotionId === right.flowMotionId &&
      left.inputMin === right.inputMin &&
      left.inputMax === right.inputMax &&
      left.outputMin === right.outputMin &&
      left.outputMax === right.outputMax &&
      left.clamp === right.clamp;
  }
  if (right.kind === "data-mapping") return false;
  if (!areNodeMotionTriggersEqual(left.trigger, right.trigger)) return false;
  if (left.kind === "scan-light") {
    return right.kind === "scan-light" &&
      left.axis === right.axis &&
      left.direction === right.direction &&
      left.color === right.color &&
      left.bandLength === right.bandLength &&
      left.speed === right.speed;
  }
  if (left.kind === "flow-indicator") {
    return right.kind === "flow-indicator" &&
      left.shape === right.shape &&
      left.axis === right.axis &&
      left.direction === right.direction &&
      left.color === right.color &&
      left.speed === right.speed;
  }
  if (left.kind === "uv-motion") {
    return right.kind === "uv-motion" &&
      left.source === right.source &&
      left.materialSlotKey === right.materialSlotKey &&
      left.preset === right.preset &&
      left.textureSlot === right.textureSlot &&
      left.axis === right.axis &&
      left.direction === right.direction &&
      left.speed === right.speed &&
      left.repeatAlong === right.repeatAlong &&
      left.repeatAcross === right.repeatAcross &&
      left.color === right.color &&
      left.opacity === right.opacity &&
      left.action === right.action;
  }
  if (left.kind === "particle") {
    return right.kind === "particle" &&
      left.preset === right.preset &&
      left.action === right.action &&
      left.emissionRange === right.emissionRange &&
      left.count === right.count &&
      left.lifetimeSeconds === right.lifetimeSeconds &&
      left.speed === right.speed &&
      left.direction[0] === right.direction[0] &&
      left.direction[1] === right.direction[1] &&
      left.direction[2] === right.direction[2] &&
      left.color === right.color;
  }
  if (left.kind === "camera-transition") {
    return right.kind === "camera-transition" &&
      left.cameraViewId === right.cameraViewId &&
      left.durationSeconds === right.durationSeconds &&
      left.easing === right.easing &&
      left.delaySeconds === right.delaySeconds;
  }
  if (left.kind === "follow") {
    return right.kind === "follow" &&
      left.targetNodeId === right.targetNodeId &&
      left.axes === right.axes &&
      left.offset[0] === right.offset[0] &&
      left.offset[1] === right.offset[1] &&
      left.offset[2] === right.offset[2] &&
      left.damping === right.damping;
  }
  if (left.kind === "look-at") {
    return right.kind === "look-at" &&
      left.targetNodeId === right.targetNodeId &&
      left.axis === right.axis &&
      left.forwardAxis === right.forwardAxis &&
      left.damping === right.damping;
  }
  if (left.kind === "glb-clip") {
    return right.kind === "glb-clip" &&
      left.clipName === right.clipName &&
      left.clipIndex === right.clipIndex &&
      left.speed === right.speed &&
      left.repetitions === right.repetitions &&
      areNodeMotionPlaybacksEqual(left.playback, right.playback);
  }
  if (left.kind === "explode") {
    return right.kind === "explode" &&
      left.action === right.action &&
      areExplodePartsEqual(left.parts, right.parts) &&
      left.durationSeconds === right.durationSeconds &&
      left.staggerSeconds === right.staggerSeconds &&
      left.easing === right.easing &&
      areNodeMotionPlaybacksEqual(left.playback, right.playback);
  }
  if (left.kind === "path") {
    return right.kind === "path" &&
      arePathWaypointsEqual(left.waypoints, right.waypoints) &&
      left.startProgress === right.startProgress &&
      left.endProgress === right.endProgress &&
      left.timingMode === right.timingMode &&
      left.durationSeconds === right.durationSeconds &&
      left.speed === right.speed &&
      left.orientToPath === right.orientToPath &&
      left.forwardAxis === right.forwardAxis &&
      left.easing === right.easing &&
      areNodeMotionPlaybacksEqual(left.playback, right.playback);
  }
  if (left.kind === "material-transition") {
    return right.kind === "material-transition" &&
      left.property === right.property &&
      left.color === right.color &&
      left.emissiveIntensity === right.emissiveIntensity &&
      left.opacity === right.opacity &&
      left.durationSeconds === right.durationSeconds &&
      left.easing === right.easing &&
      areNodeMotionPlaybacksEqual(left.playback, right.playback);
  }
  if (left.kind === "scale") {
    return right.kind === "scale" &&
      left.fromScale === right.fromScale &&
      left.toScale === right.toScale &&
      left.origin === right.origin &&
      left.durationSeconds === right.durationSeconds &&
      left.easing === right.easing &&
      areNodeMotionPlaybacksEqual(left.playback, right.playback);
  }
  if (
    right.kind === "follow" ||
    right.kind === "look-at" ||
    right.kind === "glb-clip" ||
    right.kind === "explode" ||
    right.kind === "scan-light" ||
    right.kind === "flow-indicator" ||
    right.kind === "uv-motion" ||
    right.kind === "particle" ||
    right.kind === "camera-transition" ||
    right.kind === "path" ||
    right.kind === "material-transition" ||
    right.kind === "scale" ||
    left.axis !== right.axis
  ) return false;
  if (left.kind === "continuous-spin") {
    return right.kind === "continuous-spin" && left.degreesPerSecond === right.degreesPerSecond;
  }
  if (left.kind === "ping-pong-translation") {
    return right.kind === "ping-pong-translation" && left.distance === right.distance && left.durationSeconds === right.durationSeconds;
  }
  if (left.kind === "fixed-rotation") {
    return right.kind === "fixed-rotation" &&
      left.degrees === right.degrees &&
      left.durationSeconds === right.durationSeconds &&
      left.easing === right.easing &&
      areNodeMotionPlaybacksEqual(left.playback, right.playback);
  }
  return right.kind === "one-way-translation" &&
    left.distance === right.distance &&
    left.durationSeconds === right.durationSeconds &&
    left.easing === right.easing &&
    areNodeMotionPlaybacksEqual(left.playback, right.playback);
}

export function areNodeMotionListsEqual(
  left: readonly NodeMotion[],
  right: readonly NodeMotion[]
): boolean {
  if (left.length !== right.length) return false;
  return left.every((motion, index) => areNodeMotionsEqual(motion, right[index]));
}
