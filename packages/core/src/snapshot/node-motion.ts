import { matchesDataComparison } from "../data-sources/color-rules";
import type { DataParameterValue } from "../data-sources/types";
import { isPlainRecord } from "./json";
import { isColorString, isFiniteNumber, isFiniteRange } from "./primitives";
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

export const NODE_MOTION_DATA_MAPPING_PROPERTIES = ["rotation", "position"] as const;

export type NodeMotionDataMappingProperty = (typeof NODE_MOTION_DATA_MAPPING_PROPERTIES)[number];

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
  "data-mapping"
] as const;

export type NodeMotionKind = (typeof NODE_MOTION_KINDS)[number];

export type NodeMotionPropertyChannel =
  | "rotation"
  | "position"
  | "scale"
  | "material.color"
  | "material.highlight"
  | "material.opacity";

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

export interface DataMappingMotion {
  id?: string;
  kind: "data-mapping";
  sourceNodeId?: string;
  propertyKey: string;
  property: NodeMotionDataMappingProperty;
  axis: NodeMotionAxis;
  inputMin: number;
  inputMax: number;
  outputMin: number;
  outputMax: number;
  clamp?: boolean;
}

export type BoundedNodeMotion =
  | FixedRotationMotion
  | OneWayTranslationMotion
  | MaterialTransitionMotion
  | ScaleMotion;

export type TriggerableNodeMotion =
  | ContinuousSpinMotion
  | PingPongTranslationMotion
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

export const DEFAULT_DATA_MAPPING_MOTION: Readonly<DataMappingMotion> = Object.freeze({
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

export function supportsNodeMotionKind(node: SceneNode | undefined, kind: NodeMotionKind): boolean {
  if (!supportsNodeMotion(node)) return false;
  if (kind === "material-transition") return supportsNodeMaterialMotion(node);
  if (kind === "scale") return supportsNodeScaleMotion(node);
  return true;
}

export function supportsNodeMotionTriggerTarget(node: SceneNode | undefined): boolean {
  return node?.kind === "object" || node?.kind === "group" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh"));
}

export function supportsNodeMotionPlayback(motion: NodeMotion): motion is BoundedNodeMotion {
  return motion.kind === "fixed-rotation" ||
    motion.kind === "one-way-translation" ||
    motion.kind === "material-transition" ||
    motion.kind === "scale";
}

export function isTriggerableNodeMotion(motion: NodeMotion): motion is TriggerableNodeMotion {
  return motion.kind !== "data-mapping";
}

export function isNumericOnlyDataOperator(operator: NodeMotionDataOperator): boolean {
  return operator !== "eq" && operator !== "ne";
}

export function getNodeMotionPropertyChannel(motion: NodeMotion): NodeMotionPropertyChannel {
  switch (motion.kind) {
    case "continuous-spin":
    case "fixed-rotation":
      return "rotation";
    case "ping-pong-translation":
    case "one-way-translation":
      return "position";
    case "scale":
      return "scale";
    case "material-transition":
      return `material.${motion.property}`;
    case "data-mapping":
      return motion.property;
  }
}

export function resolveNodeMotionDataSourceNodeId(
  snapshot: Pick<SceneSnapshot, "nodes">,
  nodeId: string,
  sourceNodeId?: string
): string | null {
  if (sourceNodeId !== undefined) return sourceNodeId;
  const node = snapshot.nodes[nodeId];
  if (!node) return null;
  if (node.kind === "object") return node.id;
  if (node.kind === "imported") {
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
  motion: Pick<DataMappingMotion, "inputMin" | "inputMax" | "outputMin" | "outputMax" | "clamp">,
  value: number
): number {
  const span = motion.inputMax - motion.inputMin;
  if (!Number.isFinite(value) || !Number.isFinite(span) || span === 0) return motion.outputMin;
  const rawT = (value - motion.inputMin) / span;
  const t = motion.clamp === false ? rawT : Math.min(Math.max(rawT, 0), 1);
  return motion.outputMin + (motion.outputMax - motion.outputMin) * t;
}

export function getNodeMotions(node: SceneNode | undefined): readonly NodeMotion[] {
  if (!supportsNodeMotion(node)) return [];
  if (node.motions && node.motions.length > 0) return node.motions;
  return node.motion ? [node.motion] : [];
}

export function hasNodeMotions(node: SceneNode | undefined): boolean {
  return getNodeMotions(node).length > 0;
}

export function resolveNodeMotionPlayback(motion: BoundedNodeMotion): NodeMotionPlayback {
  return motion.playback ? { ...motion.playback } : { ...DEFAULT_NODE_MOTION_PLAYBACK };
}

function cloneNodeMotionTrigger(trigger: NodeMotionTrigger): NodeMotionTrigger {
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
  return motion.trigger ? cloneNodeMotionTrigger(motion.trigger) : { ...DEFAULT_NODE_MOTION_TRIGGER };
}

export function cloneNodeMotion(motion: NodeMotion): NodeMotion {
  if (motion.kind === "data-mapping") {
    return { ...motion };
  }
  const trigger = motion.trigger ? cloneNodeMotionTrigger(motion.trigger) : undefined;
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
  const cloned = cloneNodeMotion(motion);
  if (cloned.kind === "data-mapping") {
    if (cloned.sourceNodeId && idMap[cloned.sourceNodeId]) {
      return { ...cloned, sourceNodeId: idMap[cloned.sourceNodeId] };
    }
    return cloned;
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

export function remapNodeMotionFields(
  node: { motion?: NodeMotion; motions?: readonly NodeMotion[] },
  idMap: Readonly<Record<string, string>>
): {
  motion?: NodeMotion;
  motions?: NodeMotion[];
} {
  return {
    ...(node.motion ? { motion: remapNodeMotionTriggerTarget(node.motion, idMap) } : {}),
    ...(node.motions ? { motions: remapNodeMotionsTriggerTargets(node.motions, idMap) } : {})
  };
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
): { progress: number; active: boolean; inFirstLeg: boolean } {
  const elapsed = Math.max(0, elapsedMs);
  const delayMs = playback.delaySeconds * 1000;
  if (delayMs > 0 && elapsed < delayMs) {
    return { progress: 0, active: true, inFirstLeg: true };
  }
  const activeElapsed = Math.max(0, elapsed - delayMs);
  const durationMs = durationSeconds * 1000;
  if (playback.mode === "once") {
    if (activeElapsed >= durationMs) {
      return {
        progress: playback.endBehavior === "reset" ? 0 : 1,
        active: false,
        inFirstLeg: true
      };
    }
    return {
      progress: evaluateNodeMotionEasing(easing, activeElapsed / durationMs),
      active: true,
      inFirstLeg: true
    };
  }
  if (playback.mode === "loop") {
    const cycleElapsed = activeElapsed % durationMs;
    return {
      progress: evaluateNodeMotionEasing(easing, cycleElapsed / durationMs),
      active: true,
      inFirstLeg: activeElapsed < durationMs
    };
  }
  const cycleElapsed = activeElapsed % (durationMs * 2);
  const legProgress = cycleElapsed <= durationMs
    ? cycleElapsed / durationMs
    : 2 - cycleElapsed / durationMs;
  return {
    progress: evaluateNodeMotionEasing(easing, legProgress),
    active: true,
    inFirstLeg: activeElapsed < durationMs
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
    if ("clamp" in value && typeof value.clamp !== "boolean") return false;
    return isValidNodeMotionDataPropertyKey(value.propertyKey) &&
      isNodeMotionDataMappingProperty(value.property) &&
      isNodeMotionAxis(value.axis) &&
      isFiniteNumber(value.inputMin) &&
      isFiniteNumber(value.inputMax) &&
      value.inputMin !== value.inputMax &&
      isFiniteNumber(value.outputMin) &&
      isFiniteNumber(value.outputMax) &&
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

export function areNodeMotionsEqual(left: NodeMotion | undefined, right: NodeMotion | undefined): boolean {
  if (!left || !right || left.kind !== right.kind || left.id !== right.id) return false;
  if (left.kind === "data-mapping") {
    return right.kind === "data-mapping" &&
      left.sourceNodeId === right.sourceNodeId &&
      left.propertyKey === right.propertyKey &&
      left.property === right.property &&
      left.axis === right.axis &&
      left.inputMin === right.inputMin &&
      left.inputMax === right.inputMax &&
      left.outputMin === right.outputMin &&
      left.outputMax === right.outputMax &&
      left.clamp === right.clamp;
  }
  if (right.kind === "data-mapping") return false;
  if (!areNodeMotionTriggersEqual(left.trigger, right.trigger)) return false;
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
  if (right.kind === "material-transition" || right.kind === "scale" || left.axis !== right.axis) return false;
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
