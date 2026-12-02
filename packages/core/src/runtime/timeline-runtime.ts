import {
  AnimationClip,
  Euler,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  type Object3D
} from "three";
import type { AuthoredCameraView } from "../cameras/types";
import {
  doNodeMotionPropertyChannelsOverlap,
  evaluateBoundedMotionFrame,
  evaluatePathMotionSample,
  evaluateUvMotionPhaseDelta,
  getNodeMotionPropertyChannel,
  getNodeMotionPropertyChannels,
  isTargetConstraintMotion,
  isUvMotionPropertyChannel,
  resolveNodeMotionExplodeAction,
  resolveNodeMotionParticleAction,
  resolveNodeMotionPlayback,
  resolveNodeMotionUvAction,
  resolvePathMotionDurationSeconds,
  supportsNodeMotionPlayback,
  wrapUvMotionPhase,
  type ExplodeMotion,
  type GlbClipMotion,
  type NodeMotionAxis,
  type NodeMotionEasing,
  type NodeMotionPlayback,
  type NodeMotionPropertyChannel,
  type TriggerableNodeMotion,
  type UvMotion
} from "../snapshot/node-motion";
import {
  evaluateTimelineAtTime,
  getTimelineActions,
  getTimelineEffectiveDurationSeconds,
  getTimelinePropertyChannel,
  resolveTimelineCameraActionView,
  resolveTimelineNodeMotionAction,
  type SceneTimeline,
  type TimelineNodeMotionAction
} from "../snapshot/timeline";
import type { SceneNode, SceneSnapshot } from "../snapshot/types";
import {
  applyRuntimeCameraBrowseState,
  captureRuntimeCameraBrowseState,
  evaluateCameraTransitionPose,
  restoreRuntimeCameraBrowseState,
  type RuntimeCameraBrowseState
} from "./node-motion-camera";
import { applyExplodeTrackFrame, createActiveExplodeTrack } from "./node-motion-explode";
import {
  computeFollowLocalPosition,
  computeLookAtLocalQuaternion
} from "./node-motion-follow";
import {
  NodeMotionFlowIndicatorController,
  type ActiveFlowIndicatorTrack,
  type FlowIndicatorLiveOverrides
} from "./node-motion-flow";
import {
  glbClipBindingKey,
  isGlbClipTransformChannel,
  NodeMotionGlbClipController,
  type ActiveGlbClipTrack
} from "./node-motion-glb-clip";
import type { NodeMotionMaterialController } from "./node-motion-material";
import {
  NodeMotionParticleController,
  type ActiveParticleTrack
} from "./node-motion-particle";
import { computePathOrientationQuaternion } from "./node-motion-path";
import {
  computeLocalScalePivot,
  computeScaleLocalOffset,
  rotateScaleLocalOffset
} from "./node-motion-scale";
import {
  NodeMotionScanLightController,
  type ActiveScanLightTrack
} from "./node-motion-scan-light";
import {
  canUvMotionHandoffPhase,
  NodeMotionUvController,
  normalizeUvMotionLiveOverrides,
  type ActiveUvMotionTrack
} from "./node-motion-uv";
import type { ThreeObjectMap } from "./three-object-map";
import type { ViewportCameraControls } from "./viewport-controls";

const DEG_TO_RAD = Math.PI / 180;
const MOTION_AXES: Record<NodeMotionAxis, Vector3> = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1)
};
const LEGACY_PING_PONG_PLAYBACK: NodeMotionPlayback = {
  mode: "ping-pong",
  delaySeconds: 0,
  endBehavior: "hold"
};
const TEMP_PATH_QUAT = new Quaternion();
const TEMP_FOLLOW_POS = new Vector3();
const TEMP_LOOK_AT_QUAT = new Quaternion();

export const TIMELINE_CAMERA_CHANNEL_KEY = "\0camera";

export interface RuntimeTimelinePreviewState {
  timelineId: string;
  timeSeconds: number;
  durationSeconds: number;
  playing: boolean;
}

export interface TimelineRuntimeNodeBase {
  nodeId: string;
  object: Object3D;
  basePosition: Vector3;
  baseQuaternion: Quaternion;
  baseScale: Vector3;
  currentAnimatedPosition?: Vector3;
  currentAxisRotation?: { axis: "x" | "y" | "z"; degrees: number } | null;
  currentScaleFactor?: number;
  currentScaleLocalPivot?: Vector3;
  currentScaleLocalOffset?: Vector3;
}

interface TimelineChannelEntryState {
  position?: Vector3;
  quaternion?: Quaternion;
  scale?: Vector3;
  axisRotation?: { axis: "x" | "y" | "z"; degrees: number } | null;
  scaleFactor?: number;
  scaleLocalOffset?: Vector3;
  materialColor?: string;
  materialHighlight?: { color: string; emissiveIntensity: number };
  materialOpacity?: number;
}

export interface TimelineUvActionTrackEntry {
  track: ActiveUvMotionTrack;
  actionId: string;
  nodeId: string;
  motionIndex: number;
  channel: NodeMotionPropertyChannel;
  lastEvalTime: number;
  paused: boolean;
}

export interface ActiveTimelineSession {
  timeline: SceneTimeline;
  durationSeconds: number;
  timeSeconds: number;
  elapsedSeconds: number;
  postEndElapsedSeconds: number;
  playing: boolean;
  lastFrameMs: number | null;
  nodeBases: Map<string, TimelineRuntimeNodeBase>;
  yieldedChannels: Set<string>;
  startedActionIds: Set<string>;
  channelEntryStates: Map<string, TimelineChannelEntryState>;
  uvEntryPhases: Map<string, { phase: number; motion: UvMotion }>;
  cameraBase: RuntimeCameraBrowseState | null;
  cameraTouched: boolean;
  actionFlowTracks: Map<string, ActiveFlowIndicatorTrack>;
  actionUvTracks: Map<string, TimelineUvActionTrackEntry>;
  actionScanLightTracks: Map<string, ActiveScanLightTrack>;
  actionParticleTracks: Map<string, ActiveParticleTrack>;
  actionGlbTracks: Map<string, { track: ActiveGlbClipTrack; signature: string }>;
}

export interface TimelineActionActivationClaim {
  channelsByNode: ReadonlyMap<string, readonly NodeMotionPropertyChannel[]>;
  glbClipTargets: readonly { targetObject: Object3D; channel: "position" | "rotation" | "scale"; linkedNodeIds: readonly string[] }[];
  claimsCamera: boolean;
}

export interface ApplyTimelineOptions {
  snapshot?: SceneSnapshot | null;
  objects?: ThreeObjectMap;
  materials: NodeMotionMaterialController;
  glbClips?: NodeMotionGlbClipController;
  scanLights?: NodeMotionScanLightController;
  flowIndicators?: NodeMotionFlowIndicatorController;
  uvMotions?: NodeMotionUvController;
  particles?: NodeMotionParticleController;
  camera?: PerspectiveCamera;
  controls?: ViewportCameraControls | null;
  applyCameraWithGuard?: <T>(fn: () => T) => T;
  resolveNodeBase(nodeId: string): TimelineRuntimeNodeBase | null;
  isChannelBlocked(nodeId: string, channel: NodeMotionPropertyChannel): boolean;
  isGlbBindingBlocked?(targetObject: Object3D, linkedNodeIds: readonly string[], channel: "position" | "rotation" | "scale"): boolean;
  resolveGlbClip?(nodeId: string, motion: GlbClipMotion): AnimationClip | null;
  getFlowOverrides?(nodeId: string, motionIndex: number): FlowIndicatorLiveOverrides | undefined;
  onActionActivated?(claim: TimelineActionActivationClaim): void;
  session?: ActiveTimelineSession;
  yieldedChannels?: ReadonlySet<string>;
  resetUncontrolledTrackedChannels?: boolean;
  continuousTimeSeconds?: number;
  isPlaybackStep?: boolean;
}

interface ResolvedCameraActionItem {
  kind: "camera";
  actionId: string;
  orderIndex: number;
  startTimeSeconds: number;
  durationSeconds: number;
  delaySeconds: number;
  easing: NodeMotionEasing;
  targetView: AuthoredCameraView;
}

interface ResolvedNodeMotionActionItem {
  kind: "node-motion";
  action: TimelineNodeMotionAction;
  actionId: string;
  orderIndex: number;
  nodeId: string;
  node: SceneNode;
  motionIndex: number;
  motion: TriggerableNodeMotion;
  startTimeSeconds: number;
  explicitDurationSeconds?: number;
}

type ResolvedTimelineActionItem = ResolvedCameraActionItem | ResolvedNodeMotionActionItem;

export function timelineChannelKey(nodeId: string, channel: NodeMotionPropertyChannel): string {
  return `${nodeId}\0${channel}`;
}

function doesChannelOverlapClaimed(
  channel: NodeMotionPropertyChannel,
  claimedChannels: readonly NodeMotionPropertyChannel[]
): boolean {
  return claimedChannels.some((claimed) => doNodeMotionPropertyChannelsOverlap(channel, claimed));
}

function isTimelineChannelYielded(
  yielded: ReadonlySet<string> | undefined,
  nodeId: string,
  channel: NodeMotionPropertyChannel
): boolean {
  if (!yielded || yielded.size === 0) return false;
  if (yielded.has(timelineChannelKey(nodeId, channel))) return true;
  if (!isUvMotionPropertyChannel(channel)) return false;
  const prefix = `${nodeId}\0`;
  for (const key of yielded) {
    if (!key.startsWith(prefix)) continue;
    const yieldedChannel = key.slice(prefix.length) as NodeMotionPropertyChannel;
    if (doNodeMotionPropertyChannelsOverlap(channel, yieldedChannel)) {
      return true;
    }
  }
  return false;
}

export function resolveTimelinePlayback(timeline: SceneTimeline): NodeMotionPlayback {
  return timeline.playback
    ? { ...timeline.playback }
    : { mode: "once", delaySeconds: 0, endBehavior: "hold" };
}

function normalizeAngleDegrees(degrees: number): number {
  const wrapped = ((degrees + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

function syncBaseObjectPosition(base: TimelineRuntimeNodeBase): void {
  if (!base.currentAnimatedPosition) return;
  const offset = base.currentScaleLocalOffset;
  if (offset && offset.lengthSq() > 0) {
    const rotated = rotateScaleLocalOffset(offset, base.object.quaternion);
    base.object.position.copy(base.currentAnimatedPosition).add(rotated);
  } else {
    base.object.position.copy(base.currentAnimatedPosition);
  }
}

function resolveTimelineActionItems(
  timeline: SceneTimeline,
  snapshot: SceneSnapshot | null | undefined
): ResolvedTimelineActionItem[] {
  if (!snapshot) return [];
  const actions = getTimelineActions(timeline);
  const items: ResolvedTimelineActionItem[] = [];
  for (let orderIndex = 0; orderIndex < actions.length; orderIndex += 1) {
    const action = actions[orderIndex]!;
    if (action.kind === "camera-transition") {
      const targetView = resolveTimelineCameraActionView(snapshot, action);
      if (!targetView) continue;
      items.push({
        kind: "camera",
        actionId: action.id,
        orderIndex,
        startTimeSeconds: action.startTimeSeconds,
        durationSeconds: action.durationSeconds,
        delaySeconds: 0,
        easing: action.easing,
        targetView
      });
      continue;
    }
    const resolved = resolveTimelineNodeMotionAction(snapshot, action);
    if (!resolved) continue;
    if (resolved.motion.kind === "camera-transition") {
      const targetView = resolveTimelineCameraActionView(snapshot, { cameraViewId: resolved.motion.cameraViewId ?? "" });
      if (!targetView) continue;
      items.push({
        kind: "camera",
        actionId: action.id,
        orderIndex,
        startTimeSeconds: action.startTimeSeconds,
        durationSeconds: action.durationSeconds ?? resolved.motion.durationSeconds,
        delaySeconds: resolved.motion.delaySeconds ?? 0,
        easing: resolved.motion.easing,
        targetView
      });
      continue;
    }
    items.push({
      kind: "node-motion",
      action,
      actionId: action.id,
      orderIndex,
      nodeId: action.nodeId,
      node: resolved.node,
      motionIndex: resolved.motionIndex,
      motion: resolved.motion,
      startTimeSeconds: action.startTimeSeconds,
      explicitDurationSeconds: action.durationSeconds
    });
  }
  items.sort((left, right) => {
    if (left.startTimeSeconds !== right.startTimeSeconds) {
      return left.startTimeSeconds - right.startTimeSeconds;
    }
    return left.orderIndex - right.orderIndex;
  });
  return items;
}

function isActionIndefiniteContinuous(item: ResolvedNodeMotionActionItem): boolean {
  if (item.explicitDurationSeconds !== undefined) return false;
  const { motion } = item;
  if (
    motion.kind === "continuous-spin" ||
    motion.kind === "ping-pong-translation" ||
    motion.kind === "scan-light" ||
    motion.kind === "flow-indicator" ||
    motion.kind === "follow" ||
    motion.kind === "look-at"
  ) {
    return true;
  }
  if (motion.kind === "particle") {
    return resolveNodeMotionParticleAction(motion) !== "stop";
  }
  if (motion.kind === "uv-motion") {
    return resolveNodeMotionUvAction(motion) !== "stop";
  }
  if (motion.kind === "glb-clip") {
    const playback = resolveNodeMotionPlayback(motion);
    return playback.mode !== "once" && motion.repetitions === undefined;
  }
  if (motion.kind === "explode") {
    return resolveNodeMotionPlayback(motion).mode !== "once";
  }
  if (supportsNodeMotionPlayback(motion)) {
    return resolveNodeMotionPlayback(motion).mode !== "once";
  }
  return false;
}

function getEffectiveActionEvalSeconds(
  item: ResolvedNodeMotionActionItem,
  timeSeconds: number,
  continuousTimeSeconds: number
): number {
  const effectiveClock = isActionIndefiniteContinuous(item) ? continuousTimeSeconds : timeSeconds;
  const local = Math.max(0, effectiveClock - item.startTimeSeconds);
  if (item.explicitDurationSeconds !== undefined) {
    return Math.min(local, item.explicitDurationSeconds);
  }
  return local;
}

function isOverlayActionActiveAtTime(
  item: ResolvedNodeMotionActionItem,
  timeSeconds: number
): boolean {
  if (timeSeconds < item.startTimeSeconds) return false;
  if (item.explicitDurationSeconds !== undefined && timeSeconds > item.startTimeSeconds + item.explicitDurationSeconds) {
    return false;
  }
  return true;
}

function getActionPrimaryChannels(item: ResolvedNodeMotionActionItem): readonly NodeMotionPropertyChannel[] {
  if (item.motion.kind === "explode") {
    return ["position"];
  }
  if (item.motion.kind === "glb-clip") {
    return [];
  }
  return getNodeMotionPropertyChannels(item.motion, item.node);
}

function captureNodeChannelEntryState(
  session: ActiveTimelineSession,
  nodeId: string,
  channel: "position" | "rotation" | "scale" | "material.color" | "material.highlight" | "material.opacity",
  base: TimelineRuntimeNodeBase,
  materials: NodeMotionMaterialController
): void {
  let entry = session.channelEntryStates.get(nodeId);
  if (!entry) {
    entry = {};
    session.channelEntryStates.set(nodeId, entry);
  }
  if (channel === "position" && !entry.position) {
    entry.position = (base.currentAnimatedPosition ?? base.object.position).clone();
  } else if (channel === "rotation" && !entry.quaternion) {
    entry.quaternion = base.object.quaternion.clone();
    entry.axisRotation = base.currentAxisRotation ? { ...base.currentAxisRotation } : null;
  } else if (channel === "scale" && !entry.scale) {
    entry.scale = base.object.scale.clone();
    entry.scaleFactor = base.currentScaleFactor ?? 1;
    entry.scaleLocalOffset = base.currentScaleLocalOffset?.clone() ?? new Vector3(0, 0, 0);
  } else if (channel === "material.color" && entry.materialColor === undefined) {
    const live = materials.readLiveMaterialState(nodeId, base.object);
    if (live?.color !== undefined) entry.materialColor = live.color;
  } else if (channel === "material.highlight" && entry.materialHighlight === undefined) {
    const live = materials.readLiveMaterialState(nodeId, base.object);
    if (live?.highlightColor !== undefined && live.highlightIntensity !== undefined) {
      entry.materialHighlight = { color: live.highlightColor, emissiveIntensity: live.highlightIntensity };
    }
  } else if (channel === "material.opacity" && entry.materialOpacity === undefined) {
    const live = materials.readLiveMaterialState(nodeId, base.object);
    if (live?.opacity !== undefined) entry.materialOpacity = live.opacity;
  }
}

function restoreChannelToBaseline(
  base: TimelineRuntimeNodeBase,
  channel: "position" | "rotation" | "scale" | "material.color" | "material.highlight" | "material.opacity",
  materials: NodeMotionMaterialController,
  entryState?: TimelineChannelEntryState
): void {
  if (channel === "position") {
    const pos = entryState?.position ?? base.basePosition;
    base.object.position.copy(pos);
    base.currentAnimatedPosition?.copy(pos);
    syncBaseObjectPosition(base);
  } else if (channel === "rotation") {
    const quat = entryState?.quaternion ?? base.baseQuaternion;
    base.object.quaternion.copy(quat);
    if ("currentAxisRotation" in base) {
      base.currentAxisRotation = entryState?.axisRotation !== undefined
        ? (entryState.axisRotation ? { ...entryState.axisRotation } : null)
        : null;
    }
    syncBaseObjectPosition(base);
  } else if (channel === "scale") {
    const scale = entryState?.scale ?? base.baseScale;
    base.object.scale.copy(scale);
    if ("currentScaleFactor" in base) {
      base.currentScaleFactor = entryState?.scaleFactor ?? 1;
    }
    base.currentScaleLocalOffset?.copy(entryState?.scaleLocalOffset ?? new Vector3(0, 0, 0));
    syncBaseObjectPosition(base);
  } else if (channel === "material.color") {
    if (entryState?.materialColor !== undefined) {
      materials.setPropertyValue(base.nodeId, base.object, "color", entryState.materialColor);
    } else {
      materials.restoreProperty(base.nodeId, base.object, "color");
    }
  } else if (channel === "material.highlight") {
    if (entryState?.materialHighlight !== undefined) {
      materials.setHighlightValue(
        base.nodeId,
        base.object,
        entryState.materialHighlight.color,
        entryState.materialHighlight.emissiveIntensity
      );
    } else {
      materials.restoreProperty(base.nodeId, base.object, "highlight");
    }
  } else if (channel === "material.opacity") {
    if (entryState?.materialOpacity !== undefined) {
      materials.setPropertyValue(base.nodeId, base.object, "opacity", entryState.materialOpacity);
    } else {
      materials.restoreProperty(base.nodeId, base.object, "opacity");
    }
  }
}

function collectActionActivationClaim(
  item: ResolvedTimelineActionItem,
  options: ApplyTimelineOptions
): TimelineActionActivationClaim {
  const channelsByNode = new Map<string, NodeMotionPropertyChannel[]>();
  const glbClipTargets: { targetObject: Object3D; channel: "position" | "rotation" | "scale"; linkedNodeIds: readonly string[] }[] = [];
  const yielded = options.yieldedChannels ?? options.session?.yieldedChannels;
  if (item.kind === "camera") {
    return { channelsByNode, glbClipTargets, claimsCamera: true };
  }
  const addChannel = (nodeId: string, channel: NodeMotionPropertyChannel) => {
    if (options.isChannelBlocked(nodeId, channel) || isTimelineChannelYielded(yielded, nodeId, channel)) return;
    const list = channelsByNode.get(nodeId) ?? [];
    if (!list.includes(channel)) list.push(channel);
    channelsByNode.set(nodeId, list);
  };
  if (item.motion.kind === "explode") {
    for (const part of item.motion.parts) {
      addChannel(part.nodeId, "position");
    }
    return { channelsByNode, glbClipTargets, claimsCamera: false };
  }
  if (item.motion.kind === "glb-clip") {
    const clip = options.resolveGlbClip?.(item.nodeId, item.motion);
    const base = options.resolveNodeBase(item.nodeId);
    if (clip && base && options.glbClips) {
      const bindings = options.glbClips.inspectBindings(base.object, clip);
      for (const binding of bindings) {
        if (!isGlbClipTransformChannel(binding.channel)) continue;
        if (options.isGlbBindingBlocked?.(binding.targetObject, binding.linkedNodeIds, binding.channel)) {
          continue;
        }
        glbClipTargets.push({
          targetObject: binding.targetObject,
          channel: binding.channel,
          linkedNodeIds: binding.linkedNodeIds
        });
        for (const linkedId of binding.linkedNodeIds) {
          addChannel(linkedId, binding.channel);
        }
      }
    }
    return { channelsByNode, glbClipTargets, claimsCamera: false };
  }
  for (const channel of getActionPrimaryChannels(item)) {
    addChannel(item.nodeId, channel);
  }
  return { channelsByNode, glbClipTargets, claimsCamera: false };
}

function applySingleNodeMotionActionAtLocalElapsed(
  item: ResolvedNodeMotionActionItem,
  localElapsedSeconds: number,
  isChannelHandoff: boolean,
  blockedChannels: ReadonlySet<NodeMotionPropertyChannel>,
  options: ApplyTimelineOptions,
  updatedObjects: Set<Object3D>
): void {
  const { motion, nodeId } = item;
  const base = options.resolveNodeBase(nodeId);
  if (!base) return;
  const elapsedMs = Math.max(0, localElapsedSeconds * 1000);

  if (motion.kind === "continuous-spin") {
    if (blockedChannels.has("rotation")) return;
    const startQuat = base.object.quaternion.clone();
    const sameAxisStart = base.currentAxisRotation?.axis === motion.axis
      ? base.currentAxisRotation.degrees
      : startQuat.equals(base.baseQuaternion)
        ? 0
        : null;
    const period = 360_000 / Math.abs(motion.degreesPerSecond);
    const elapsed = elapsedMs % period;
    const deltaDegrees = elapsed * (motion.degreesPerSecond / 1000);
    base.object.quaternion.copy(startQuat);
    base.object.rotateOnAxis(MOTION_AXES[motion.axis], deltaDegrees * DEG_TO_RAD);
    if ("currentAxisRotation" in base) {
      base.currentAxisRotation = sameAxisStart !== null
        ? { axis: motion.axis, degrees: normalizeAngleDegrees(sameAxisStart + deltaDegrees) }
        : null;
    }
    syncBaseObjectPosition(base);
    updatedObjects.add(base.object);
    return;
  }

  if (motion.kind === "ping-pong-translation") {
    if (blockedChannels.has("position")) return;
    const startPos = (base.currentAnimatedPosition ?? base.object.position).clone();
    const targetPos = base.basePosition.clone().addScaledVector(MOTION_AXES[motion.axis], motion.distance);
    const { progress, inFirstLeg } = evaluateBoundedMotionFrame(
      elapsedMs,
      motion.durationSeconds,
      "ease-in-out",
      LEGACY_PING_PONG_PLAYBACK
    );
    const fromPos = inFirstLeg ? startPos : base.basePosition;
    const nextPos = fromPos.clone().lerp(targetPos, progress);
    base.currentAnimatedPosition?.copy(nextPos);
    base.object.position.copy(nextPos);
    syncBaseObjectPosition(base);
    updatedObjects.add(base.object);
    return;
  }

  if (motion.kind === "fixed-rotation") {
    if (blockedChannels.has("rotation")) return;
    const playback = resolveNodeMotionPlayback(motion);
    const { progress, active, inFirstLeg } = evaluateBoundedMotionFrame(
      elapsedMs,
      motion.durationSeconds,
      motion.easing,
      playback
    );
    const resetToBase = !active && playback.mode === "once" && playback.endBehavior === "reset";
    if (resetToBase) {
      base.object.quaternion.copy(base.baseQuaternion);
      if ("currentAxisRotation" in base) {
        base.currentAxisRotation = { axis: motion.axis, degrees: 0 };
      }
      syncBaseObjectPosition(base);
      updatedObjects.add(base.object);
      return;
    }
    const startQuat = base.object.quaternion.clone();
    const targetQuat = base.baseQuaternion.clone().multiply(
      new Quaternion().setFromAxisAngle(MOTION_AXES[motion.axis], motion.degrees * DEG_TO_RAD)
    );
    const sameAxisStart = base.currentAxisRotation?.axis === motion.axis
      ? base.currentAxisRotation.degrees
      : startQuat.equals(base.baseQuaternion)
        ? 0
        : null;
    if (!inFirstLeg) {
      const degrees = motion.degrees * progress;
      base.object.quaternion.copy(base.baseQuaternion);
      base.object.rotateOnAxis(MOTION_AXES[motion.axis], degrees * DEG_TO_RAD);
      if ("currentAxisRotation" in base) {
        base.currentAxisRotation = { axis: motion.axis, degrees };
      }
    } else if (sameAxisStart !== null) {
      const degrees = sameAxisStart + (motion.degrees - sameAxisStart) * progress;
      base.object.quaternion.copy(base.baseQuaternion);
      base.object.rotateOnAxis(MOTION_AXES[motion.axis], degrees * DEG_TO_RAD);
      if ("currentAxisRotation" in base) {
        base.currentAxisRotation = { axis: motion.axis, degrees };
      }
    } else {
      base.object.quaternion.copy(startQuat).slerp(targetQuat, progress);
      if ("currentAxisRotation" in base) {
        base.currentAxisRotation = progress >= 1 ? { axis: motion.axis, degrees: motion.degrees } : null;
      }
    }
    syncBaseObjectPosition(base);
    updatedObjects.add(base.object);
    return;
  }

  if (motion.kind === "one-way-translation") {
    if (blockedChannels.has("position")) return;
    const playback = resolveNodeMotionPlayback(motion);
    const { progress, active, inFirstLeg } = evaluateBoundedMotionFrame(
      elapsedMs,
      motion.durationSeconds,
      motion.easing,
      playback
    );
    const resetToBase = !active && playback.mode === "once" && playback.endBehavior === "reset";
    if (resetToBase) {
      base.currentAnimatedPosition?.copy(base.basePosition);
      base.object.position.copy(base.basePosition);
      syncBaseObjectPosition(base);
      updatedObjects.add(base.object);
      return;
    }
    const startPos = (base.currentAnimatedPosition ?? base.object.position).clone();
    const targetPos = base.basePosition.clone().addScaledVector(MOTION_AXES[motion.axis], motion.distance);
    const fromPos = inFirstLeg ? startPos : base.basePosition;
    const nextPos = fromPos.clone().lerp(targetPos, progress);
    base.currentAnimatedPosition?.copy(nextPos);
    base.object.position.copy(nextPos);
    syncBaseObjectPosition(base);
    updatedObjects.add(base.object);
    return;
  }

  if (motion.kind === "scale") {
    if (blockedChannels.has("scale")) return;
    const playback = resolveNodeMotionPlayback(motion);
    const { progress, active, inFirstLeg } = evaluateBoundedMotionFrame(
      elapsedMs,
      motion.durationSeconds,
      motion.easing,
      playback
    );
    const resetToBase = !active && playback.mode === "once" && playback.endBehavior === "reset";
    if (resetToBase) {
      base.currentScaleFactor = 1;
      base.currentScaleLocalPivot?.set(0, 0, 0);
      base.currentScaleLocalOffset?.set(0, 0, 0);
      base.object.scale.copy(base.baseScale);
      syncBaseObjectPosition(base);
      updatedObjects.add(base.object);
      return;
    }
    const startFactor = isChannelHandoff ? (base.currentScaleFactor ?? 1) : motion.fromScale;
    const fromFactor = inFirstLeg ? startFactor : motion.fromScale;
    const nextFactor = Math.max(0, fromFactor + (motion.toScale - fromFactor) * progress);
    const pivot = options.objects
      ? computeLocalScalePivot(nodeId, base.object, motion.origin, options.objects)
      : new Vector3(0, 0, 0);
    const targetOffset = computeScaleLocalOffset(base.baseScale, pivot, motion.toScale);
    const startOffset = isChannelHandoff && base.currentScaleLocalPivot && !base.currentScaleLocalPivot.equals(pivot)
      ? base.currentScaleLocalOffset?.clone() ?? null
      : null;
    base.currentScaleFactor = nextFactor;
    base.currentScaleLocalPivot?.copy(pivot);
    if (base.currentScaleLocalOffset) {
      if (inFirstLeg && startOffset) {
        base.currentScaleLocalOffset.copy(startOffset).lerp(targetOffset, progress);
      } else {
        computeScaleLocalOffset(base.baseScale, pivot, nextFactor, base.currentScaleLocalOffset);
      }
    }
    base.object.scale.copy(base.baseScale).multiplyScalar(nextFactor);
    syncBaseObjectPosition(base);
    updatedObjects.add(base.object);
    return;
  }

  if (motion.kind === "path") {
    if (blockedChannels.has("position")) return;
    const playback = resolveNodeMotionPlayback(motion);
    const durationSeconds = resolvePathMotionDurationSeconds(motion);
    const { progress, active, inFirstLeg, reversing } = evaluateBoundedMotionFrame(
      elapsedMs,
      durationSeconds,
      motion.easing,
      playback
    );
    const applyRotation = motion.orientToPath && !blockedChannels.has("rotation");
    const resetToBase = !active && playback.mode === "once" && playback.endBehavior === "reset";
    if (resetToBase) {
      base.currentAnimatedPosition?.copy(base.basePosition);
      base.object.position.copy(base.basePosition);
      if (applyRotation) {
        base.object.quaternion.copy(base.baseQuaternion);
        if ("currentAxisRotation" in base) base.currentAxisRotation = null;
      }
      syncBaseObjectPosition(base);
      updatedObjects.add(base.object);
      return;
    }
    let handoffOffset: Vector3 | null = null;
    let handoffRotFrom: Quaternion | null = null;
    if (isChannelHandoff && inFirstLeg) {
      const startSample = evaluatePathMotionSample(motion.waypoints, motion.startProgress);
      const startPos = (base.currentAnimatedPosition ?? base.object.position).clone();
      const offset = startPos.sub(new Vector3(startSample.position[0], startSample.position[1], startSample.position[2]));
      if (offset.lengthSq() > 1e-10) handoffOffset = offset;
      if (applyRotation) handoffRotFrom = base.object.quaternion.clone();
    }
    const pathProgress = motion.startProgress + (motion.endProgress - motion.startProgress) * progress;
    const reverseDirection = (motion.endProgress < motion.startProgress) !== reversing;
    const sample = evaluatePathMotionSample(motion.waypoints, pathProgress, { reverseDirection });
    const nextPos = new Vector3(sample.position[0], sample.position[1], sample.position[2]);
    if (handoffOffset) {
      const remaining = 1 - progress;
      if (remaining > 0) nextPos.addScaledVector(handoffOffset, remaining);
    }
    base.currentAnimatedPosition?.copy(nextPos);
    base.object.position.copy(nextPos);
    if (applyRotation && sample.tangent) {
      if (handoffRotFrom) {
        computePathOrientationQuaternion(sample.tangent, motion.forwardAxis, TEMP_PATH_QUAT);
        base.object.quaternion.copy(handoffRotFrom).slerp(TEMP_PATH_QUAT, progress);
      } else {
        computePathOrientationQuaternion(sample.tangent, motion.forwardAxis, base.object.quaternion);
      }
      if ("currentAxisRotation" in base) base.currentAxisRotation = null;
    }
    syncBaseObjectPosition(base);
    updatedObjects.add(base.object);
    return;
  }

  if (motion.kind === "material-transition") {
    const channel: NodeMotionPropertyChannel = `material.${motion.property}`;
    if (blockedChannels.has(channel)) return;
    const playback = resolveNodeMotionPlayback(motion);
    const { progress, active, inFirstLeg } = evaluateBoundedMotionFrame(
      elapsedMs,
      motion.durationSeconds,
      motion.easing,
      playback
    );
    const resetToBase = !active && playback.mode === "once" && playback.endBehavior === "reset";
    const track = options.materials.beginTrack(nodeId, base.object, motion);
    if (!track) return;
    options.materials.applyTrack(track, progress, { resetToBase, useBaseAsStart: !inFirstLeg });
    updatedObjects.add(base.object);
    return;
  }

  if (motion.kind === "explode") {
    const explodeAction = resolveNodeMotionExplodeAction(motion);
    const phase = explodeAction === "reassemble" ? "reassemble" : "explode";
    const explodeTrack = createActiveExplodeTrack({
      nodeId,
      motionIndex: item.motionIndex,
      ownerObject: base.object,
      motion: motion as ExplodeMotion,
      phase,
      resolvePartBase: (partNodeId) => {
        const partBase = options.resolveNodeBase(partNodeId);
        if (!partBase) return null;
        if (!partBase.currentAnimatedPosition) {
          partBase.currentAnimatedPosition = partBase.object.position.clone();
        }
        return partBase as TimelineRuntimeNodeBase & { currentAnimatedPosition: Vector3 };
      },
      isPartBlocked: (partNodeId) =>
        options.isChannelBlocked(partNodeId, "position") ||
        Boolean(options.yieldedChannels?.has(timelineChannelKey(partNodeId, "position")))
    });
    if (!explodeTrack) return;
    const stepped = applyExplodeTrackFrame(explodeTrack, elapsedMs, (partBase) => {
      syncBaseObjectPosition(partBase);
    });
    for (const obj of stepped.updatedObjects) {
      updatedObjects.add(obj);
    }
  }
}

function disposeGlbActionTrack(session: ActiveTimelineSession, actionId: string, glbClips?: NodeMotionGlbClipController): void {
  const cached = session.actionGlbTracks.get(actionId);
  if (!cached) return;
  glbClips?.disposeTrack(cached.track);
  session.actionGlbTracks.delete(actionId);
}

export function disposeTimelineSessionActions(
  session: ActiveTimelineSession,
  options: Pick<ApplyTimelineOptions, "glbClips" | "scanLights" | "flowIndicators" | "uvMotions" | "particles" | "camera" | "controls" | "applyCameraWithGuard">,
  restoreCamera: boolean
): void {
  for (const cached of session.actionGlbTracks.values()) {
    options.glbClips?.disposeTrack(cached.track);
  }
  session.actionGlbTracks.clear();

  for (const track of session.actionScanLightTracks.values()) {
    options.scanLights?.disposeTrack(track);
  }
  session.actionScanLightTracks.clear();

  for (const track of session.actionFlowTracks.values()) {
    options.flowIndicators?.disposeTrack(track);
  }
  session.actionFlowTracks.clear();

  for (const entry of session.actionUvTracks.values()) {
    options.uvMotions?.disposeTrack(entry.track);
  }
  session.actionUvTracks.clear();

  for (const track of session.actionParticleTracks.values()) {
    options.particles?.disposeTrack(track);
  }
  session.actionParticleTracks.clear();

  if (restoreCamera && session.cameraTouched && session.cameraBase && options.camera) {
    const camBase = session.cameraBase;
    const run = () => restoreRuntimeCameraBrowseState(options.camera!, camBase, options.controls);
    if (options.applyCameraWithGuard) {
      options.applyCameraWithGuard(run);
    } else {
      run();
    }
  }
  session.cameraTouched = false;
  session.startedActionIds.clear();
  session.channelEntryStates.clear();
  session.uvEntryPhases.clear();
}

export function applyTimelineSnapshotAtTime(
  timeline: SceneTimeline,
  timeSeconds: number,
  options: ApplyTimelineOptions
): Set<Object3D> {
  const updatedObjects = new Set<Object3D>();
  const clampedTime = Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;
  const continuousTime = options.continuousTimeSeconds !== undefined && Number.isFinite(options.continuousTimeSeconds)
    ? Math.max(clampedTime, options.continuousTimeSeconds)
    : clampedTime;
  const session = options.session;
  const yielded = options.yieldedChannels ?? session?.yieldedChannels;
  const isPreviewMode = Boolean(options.resetUncontrolledTrackedChannels);

  const actionItems = resolveTimelineActionItems(timeline, options.snapshot);

  // 0. Notify activation for actions entering [startTimeSeconds, +inf) for the first time (presentation handoff & channel claims).
  if (session) {
    for (const item of actionItems) {
      if (clampedTime < item.startTimeSeconds) continue;
      if (session.startedActionIds.has(item.actionId)) continue;
      if (item.kind === "camera") {
        if (yielded?.has(TIMELINE_CAMERA_CHANNEL_KEY)) continue;
        if (!session.cameraBase && options.camera) {
          session.cameraBase = captureRuntimeCameraBrowseState(options.camera, options.controls, item.targetView.target);
        }
        options.onActionActivated?.(collectActionActivationClaim(item, options));
        session.startedActionIds.add(item.actionId);
        continue;
      }
      const claim = collectActionActivationClaim(item, options);
      const hasClaimable = claim.channelsByNode.size > 0 || claim.glbClipTargets.length > 0;
      if (hasClaimable && !isPreviewMode) {
        // Capture live entry pose and material state before resetting for channels not yet touched by this timeline.
        for (const [nodeId, channels] of claim.channelsByNode) {
          const base = options.resolveNodeBase(nodeId);
          if (!base) continue;
          for (const channel of channels) {
            if (
              channel === "position" ||
              channel === "rotation" ||
              channel === "scale" ||
              channel === "material.color" ||
              channel === "material.highlight" ||
              channel === "material.opacity"
            ) {
              captureNodeChannelEntryState(session, nodeId, channel, base, options.materials);
            }
          }
        }
        options.onActionActivated?.(claim);
      }
      session.startedActionIds.add(item.actionId);
    }
  }

  // 1. Determine all transform & material channels touched by property tracks and active/started actions,
  //    and reset non-blocked, non-yielded channels to baseline before deterministic replay.
  const channelsToReset = new Map<string, Set<"position" | "rotation" | "scale" | "material.color" | "material.highlight" | "material.opacity">>();
  const registerResetChannel = (
    nodeId: string,
    channel: NodeMotionPropertyChannel
  ) => {
    if (
      channel !== "position" &&
      channel !== "rotation" &&
      channel !== "scale" &&
      channel !== "material.color" &&
      channel !== "material.highlight" &&
      channel !== "material.opacity"
    ) {
      return;
    }
    const channelKey = timelineChannelKey(nodeId, channel);
    if (yielded?.has(channelKey) || options.isChannelBlocked(nodeId, channel)) return;
    let set = channelsToReset.get(nodeId);
    if (!set) {
      set = new Set();
      channelsToReset.set(nodeId, set);
    }
    set.add(channel);
  };

  for (const track of timeline.tracks) {
    if (track.keyframes.length === 0 && !isPreviewMode) continue;
    registerResetChannel(track.nodeId, getTimelinePropertyChannel(track.property));
  }
  for (const item of actionItems) {
    if (item.kind !== "node-motion") continue;
    if (!isPreviewMode && session && !session.startedActionIds.has(item.actionId)) continue;
    if (item.motion.kind === "explode") {
      for (const part of item.motion.parts) {
        registerResetChannel(part.nodeId, "position");
      }
    } else if (item.motion.kind === "glb-clip") {
      const clip = options.resolveGlbClip?.(item.nodeId, item.motion);
      const base = options.resolveNodeBase(item.nodeId);
      if (clip && base && options.glbClips) {
        for (const binding of options.glbClips.inspectBindings(base.object, clip)) {
          if (!isGlbClipTransformChannel(binding.channel)) continue;
          if (options.isGlbBindingBlocked?.(binding.targetObject, binding.linkedNodeIds, binding.channel)) continue;
          for (const linkedId of binding.linkedNodeIds) {
            registerResetChannel(linkedId, binding.channel);
          }
        }
      }
    } else {
      for (const channel of getActionPrimaryChannels(item)) {
        registerResetChannel(item.nodeId, channel);
      }
    }
  }

  // Dispose GLB clip tracks whose action hasn't started yet (e.g. scrubbed backwards before startTimeSeconds),
  // restoring their original target object transforms before replaying earlier actions!
  if (session && options.glbClips) {
    const activeGlbActionIds = new Set<string>();
    for (const item of actionItems) {
      if (item.kind === "node-motion" && item.motion.kind === "glb-clip" && clampedTime >= item.startTimeSeconds) {
        activeGlbActionIds.add(item.actionId);
      }
    }
    for (const [actionId, cached] of [...session.actionGlbTracks]) {
      if (!activeGlbActionIds.has(actionId)) {
        for (const obj of options.glbClips.restoreTrackTargets(cached.track)) {
          updatedObjects.add(obj);
        }
        disposeGlbActionTrack(session, actionId, options.glbClips);
      }
    }
  }

  for (const [nodeId, channels] of channelsToReset) {
    const base = options.resolveNodeBase(nodeId);
    if (!base) continue;
    const entryState = !isPreviewMode ? session?.channelEntryStates.get(nodeId) : undefined;
    for (const channel of channels) {
      restoreChannelToBaseline(base, channel, options.materials, entryState);
      updatedObjects.add(base.object);
    }
  }

  // 2. Apply property keyframe tracks at clampedTime (or at the first action start time if superseded by an action on the same channel).
  const firstActionStartByChannel = new Map<string, number>();
  for (const item of actionItems) {
    if (item.kind !== "node-motion" || clampedTime < item.startTimeSeconds) continue;
    if (item.motion.kind === "explode") {
      for (const part of item.motion.parts) {
        const key = timelineChannelKey(part.nodeId, "position");
        if (!firstActionStartByChannel.has(key)) {
          firstActionStartByChannel.set(key, item.startTimeSeconds);
        }
      }
    } else if (item.motion.kind !== "glb-clip") {
      for (const channel of getActionPrimaryChannels(item)) {
        const key = timelineChannelKey(item.nodeId, channel);
        if (!firstActionStartByChannel.has(key)) {
          firstActionStartByChannel.set(key, item.startTimeSeconds);
        }
      }
    }
  }

  const evaluatedTracksAtPlayhead = evaluateTimelineAtTime(timeline, clampedTime);
  for (const track of timeline.tracks) {
    const channel = getTimelinePropertyChannel(track.property);
    const channelKey = timelineChannelKey(track.nodeId, channel);
    if (yielded?.has(channelKey) || options.isChannelBlocked(track.nodeId, channel)) {
      continue;
    }
    const base = options.resolveNodeBase(track.nodeId);
    if (!base) continue;

    const firstActionStart = firstActionStartByChannel.get(channelKey);
    const value = firstActionStart !== undefined && firstActionStart < clampedTime
      ? evaluateTimelineAtTime(timeline, firstActionStart).get(track.id)
      : evaluatedTracksAtPlayhead.get(track.id);
    if (!value) continue;

    if (value.property === "position") {
      base.object.position.set(value.value[0], value.value[1], value.value[2]);
      base.currentAnimatedPosition?.set(value.value[0], value.value[1], value.value[2]);
      updatedObjects.add(base.object);
    } else if (value.property === "rotation") {
      const euler = new Euler(
        value.value[0] * DEG_TO_RAD,
        value.value[1] * DEG_TO_RAD,
        value.value[2] * DEG_TO_RAD,
        "XYZ"
      );
      base.object.quaternion.setFromEuler(euler);
      if ("currentAxisRotation" in base) base.currentAxisRotation = null;
      updatedObjects.add(base.object);
    } else if (value.property === "scale") {
      base.object.scale.set(value.value[0], value.value[1], value.value[2]);
      if ("currentScaleFactor" in base) {
        const bx = Math.abs(base.baseScale.x) > 1e-6 ? value.value[0] / base.baseScale.x : value.value[0];
        const by = Math.abs(base.baseScale.y) > 1e-6 ? value.value[1] / base.baseScale.y : value.value[1];
        const bz = Math.abs(base.baseScale.z) > 1e-6 ? value.value[2] / base.baseScale.z : value.value[2];
        base.currentScaleFactor = (bx + by + bz) / 3;
      }
      base.currentScaleLocalOffset?.set(0, 0, 0);
      updatedObjects.add(base.object);
    } else if (value.property === "color") {
      if (options.materials.setPropertyValue(track.nodeId, base.object, "color", value.value)) {
        updatedObjects.add(base.object);
      }
    } else if (value.property === "opacity") {
      if (options.materials.setPropertyValue(track.nodeId, base.object, "opacity", value.value)) {
        updatedObjects.add(base.object);
      }
    }
  }

  // 3. Replay started primary node-motion actions (transforms, materials, explode, GLB clips) in chronological order,
  //    computing handoff times whenever a later started action takes over the same (nodeId, channel)!
  const startedNodeActions = actionItems.filter(
    (item): item is ResolvedNodeMotionActionItem =>
      item.kind === "node-motion" && clampedTime >= item.startTimeSeconds
  );

  const primaryActions = startedNodeActions.filter(
    (item) =>
      !isTargetConstraintMotion(item.motion) &&
      item.motion.kind !== "scan-light" &&
      item.motion.kind !== "flow-indicator" &&
      item.motion.kind !== "uv-motion" &&
      item.motion.kind !== "particle"
  );
  const constraintActions = startedNodeActions.filter((item) => isTargetConstraintMotion(item.motion));

  // Track which (nodeId, channel) already had a prior track/action so subsequent actions know they are handoffs.
  const touchedChannelKeys = new Set<string>();
  for (const track of timeline.tracks) {
    if (track.keyframes.length > 0) {
      touchedChannelKeys.add(timelineChannelKey(track.nodeId, getTimelinePropertyChannel(track.property)));
    }
  }
  if (!isPreviewMode && session) {
    for (const [nodeId, entry] of session.channelEntryStates) {
      if (entry.position) touchedChannelKeys.add(timelineChannelKey(nodeId, "position"));
      if (entry.quaternion) touchedChannelKeys.add(timelineChannelKey(nodeId, "rotation"));
      if (entry.scale) touchedChannelKeys.add(timelineChannelKey(nodeId, "scale"));
    }
  }

  for (let index = 0; index < primaryActions.length; index += 1) {
    const item = primaryActions[index]!;

    if (item.motion.kind === "glb-clip") {
      applyTimelineGlbClipAction(
        item,
        index,
        primaryActions,
        clampedTime,
        continuousTime,
        touchedChannelKeys,
        yielded,
        options,
        updatedObjects
      );
      continue;
    }

    if (item.motion.kind === "explode") {
      // Check takeover per part nodeId so overlapping explode/part actions hand off cleanly.
      const partTakeovers = new Map<string, number>();
      for (const part of item.motion.parts) {
        const takeover = findLaterChannelTakeover(part.nodeId, "position", index + 1, primaryActions, options);
        if (takeover !== null) {
          partTakeovers.set(part.nodeId, takeover);
        }
      }
      const uniqueTakeovers = [...new Set(partTakeovers.values())].sort((a, b) => a - b);
      for (const takeoverTime of uniqueTakeovers) {
        const subset: ExplodeMotion = {
          ...item.motion,
          parts: item.motion.parts.filter((part) => partTakeovers.get(part.nodeId) === takeoverTime)
        };
        const localElapsed = getEffectiveActionEvalSeconds(item, takeoverTime, takeoverTime);
        applySingleNodeMotionActionAtLocalElapsed(
          { ...item, motion: subset },
          localElapsed,
          true,
          new Set(),
          options,
          updatedObjects
        );
      }
      const remainingParts = item.motion.parts.filter((part) => !partTakeovers.has(part.nodeId));
      if (remainingParts.length > 0) {
        const localElapsed = getEffectiveActionEvalSeconds(item, clampedTime, continuousTime);
        applySingleNodeMotionActionAtLocalElapsed(
          { ...item, motion: { ...item.motion, parts: remainingParts } },
          localElapsed,
          true,
          new Set(),
          options,
          updatedObjects
        );
      }
      for (const part of item.motion.parts) {
        if (!options.isChannelBlocked(part.nodeId, "position")) {
          touchedChannelKeys.add(timelineChannelKey(part.nodeId, "position"));
        }
      }
      continue;
    }

    const channels = getActionPrimaryChannels(item);
    const blockedChannels = new Set<NodeMotionPropertyChannel>();
    let earliestTakeoverTime: number | null = null;
    let isHandoff = false;

    for (const channel of channels) {
      const key = timelineChannelKey(item.nodeId, channel);
      if (yielded?.has(key) || options.isChannelBlocked(item.nodeId, channel)) {
        blockedChannels.add(channel);
        continue;
      }
      if (touchedChannelKeys.has(key)) {
        isHandoff = true;
      }
      const takeover = findLaterChannelTakeover(item.nodeId, channel, index + 1, primaryActions, options);
      if (takeover !== null && (earliestTakeoverTime === null || takeover < earliestTakeoverTime)) {
        earliestTakeoverTime = takeover;
      }
    }

    // Special case: path with orientToPath where a later action takes over ONLY rotation while path keeps driving position.
    if (
      item.motion.kind === "path" &&
      item.motion.orientToPath &&
      !blockedChannels.has("position") &&
      !blockedChannels.has("rotation")
    ) {
      const posTakeover = findLaterChannelTakeover(item.nodeId, "position", index + 1, primaryActions, options);
      const rotTakeover = findLaterChannelTakeover(item.nodeId, "rotation", index + 1, primaryActions, options);
      if (rotTakeover !== null && (posTakeover === null || rotTakeover < posTakeover)) {
        // First evaluate with rotation up to rotTakeover so the later rotation action gets the handoff pose,
        // then evaluate position-only up to posTakeover ?? clampedTime!
        const rotElapsed = getEffectiveActionEvalSeconds(item, rotTakeover, rotTakeover);
        applySingleNodeMotionActionAtLocalElapsed(item, rotElapsed, isHandoff, blockedChannels, options, updatedObjects);
        const posOnlyBlocked = new Set<NodeMotionPropertyChannel>([...blockedChannels, "rotation"]);
        const posEvalTime = posTakeover ?? clampedTime;
        const posElapsed = getEffectiveActionEvalSeconds(item, posEvalTime, posTakeover ?? continuousTime);
        applySingleNodeMotionActionAtLocalElapsed(item, posElapsed, isHandoff, posOnlyBlocked, options, updatedObjects);
        touchedChannelKeys.add(timelineChannelKey(item.nodeId, "position"));
        touchedChannelKeys.add(timelineChannelKey(item.nodeId, "rotation"));
        continue;
      }
    }

    const evalTime = earliestTakeoverTime !== null ? earliestTakeoverTime : clampedTime;
    const evalContinuous = earliestTakeoverTime !== null ? earliestTakeoverTime : continuousTime;
    const localElapsed = getEffectiveActionEvalSeconds(item, evalTime, evalContinuous);
    applySingleNodeMotionActionAtLocalElapsed(item, localElapsed, isHandoff, blockedChannels, options, updatedObjects);

    for (const channel of channels) {
      if (!blockedChannels.has(channel)) {
        touchedChannelKeys.add(timelineChannelKey(item.nodeId, channel));
      }
    }
  }

  for (const object of updatedObjects) {
    object.updateMatrix();
    object.updateWorldMatrix(true, true);
  }

  // 4. Apply constraint actions (follow / look-at) after primary transforms updated world matrices,
  //    respecting explicitDurationSeconds and yielding to any later primary action on the same channel.
  if (constraintActions.length > 0 && options.objects) {
    const latestFollowByNode = new Map<string, ResolvedNodeMotionActionItem>();
    const latestLookAtByNode = new Map<string, ResolvedNodeMotionActionItem>();
    for (const item of constraintActions) {
      if (!isOverlayActionActiveAtTime(item, clampedTime)) continue;
      if (item.motion.kind === "follow") latestFollowByNode.set(item.nodeId, item);
      else if (item.motion.kind === "look-at") latestLookAtByNode.set(item.nodeId, item);
    }
    const isSupersededByLaterPrimary = (item: ResolvedNodeMotionActionItem, channel: "position" | "rotation") =>
      primaryActions.some((primary) => {
        const startsAfter = primary.startTimeSeconds > item.startTimeSeconds ||
          (primary.startTimeSeconds === item.startTimeSeconds && primary.orderIndex > item.orderIndex);
        if (!startsAfter) return false;
        if (primary.motion.kind === "explode") {
          return channel === "position" && primary.motion.parts.some((part) => part.nodeId === item.nodeId);
        }
        if (primary.motion.kind === "glb-clip") {
          const clip = options.resolveGlbClip?.(primary.nodeId, primary.motion);
          const clipBase = options.resolveNodeBase(primary.nodeId);
          if (!clip || !clipBase || !options.glbClips) return false;
          return options.glbClips.inspectBindings(clipBase.object, clip).some(
            (binding) => binding.channel === channel && binding.linkedNodeIds.includes(item.nodeId)
          );
        }
        return primary.nodeId === item.nodeId && getActionPrimaryChannels(primary).includes(channel);
      });
    for (const item of latestFollowByNode.values()) {
      const key = timelineChannelKey(item.nodeId, "position");
      if (yielded?.has(key) || options.isChannelBlocked(item.nodeId, "position")) continue;
      if (isSupersededByLaterPrimary(item, "position")) continue;
      if (item.motion.kind !== "follow" || !item.motion.targetNodeId) continue;
      const base = options.resolveNodeBase(item.nodeId);
      const targetObj = options.objects.get(item.motion.targetNodeId);
      if (!base || !targetObj) continue;
      targetObj.updateWorldMatrix(true, false);
      computeFollowLocalPosition(
        targetObj,
        base.basePosition,
        base.object.parent,
        item.motion.axes,
        item.motion.offset,
        TEMP_FOLLOW_POS
      );
      base.currentAnimatedPosition?.copy(TEMP_FOLLOW_POS);
      base.object.position.copy(TEMP_FOLLOW_POS);
      syncBaseObjectPosition(base);
      base.object.updateMatrix();
      base.object.updateWorldMatrix(true, true);
      updatedObjects.add(base.object);
    }
    for (const item of latestLookAtByNode.values()) {
      const key = timelineChannelKey(item.nodeId, "rotation");
      if (yielded?.has(key) || options.isChannelBlocked(item.nodeId, "rotation")) continue;
      if (isSupersededByLaterPrimary(item, "rotation")) continue;
      if (item.motion.kind !== "look-at" || !item.motion.targetNodeId) continue;
      const base = options.resolveNodeBase(item.nodeId);
      const targetObj = options.objects.get(item.motion.targetNodeId);
      if (!base || !targetObj) continue;
      targetObj.updateWorldMatrix(true, false);
      const desired = computeLookAtLocalQuaternion(
        base.object,
        targetObj,
        base.baseQuaternion,
        base.object.parent,
        item.motion.axis,
        item.motion.forwardAxis,
        TEMP_LOOK_AT_QUAT
      );
      if (desired) {
        base.object.quaternion.copy(desired);
        if ("currentAxisRotation" in base) base.currentAxisRotation = null;
        syncBaseObjectPosition(base);
        base.object.updateMatrix();
        base.object.updateWorldMatrix(true, true);
        updatedObjects.add(base.object);
      }
    }
  }

  // 5. Apply visual overlay actions (scan-light, flow-indicator, particle) deterministically!
  if (session) {
    applyTimelineOverlayActions(session, actionItems, clampedTime, continuousTime, yielded, options);
  }

  // 6. Apply camera transition actions deterministically (with smooth handoff across multiple/overlapping camera actions)!
  if (options.camera && !yielded?.has(TIMELINE_CAMERA_CHANNEL_KEY)) {
    applyTimelineCameraActions(session, actionItems, clampedTime, isPreviewMode, options);
  }

  return updatedObjects;
}

function findLaterChannelTakeover(
  nodeId: string,
  channel: NodeMotionPropertyChannel,
  startIndex: number,
  primaryActions: readonly ResolvedNodeMotionActionItem[],
  options: ApplyTimelineOptions
): number | null {
  let earliest: number | null = null;
  for (let i = startIndex; i < primaryActions.length; i += 1) {
    const later = primaryActions[i]!;
    if (later.motion.kind === "glb-clip") {
      const clip = options.resolveGlbClip?.(later.nodeId, later.motion);
      const clipBase = options.resolveNodeBase(later.nodeId);
      if (clip && clipBase && options.glbClips) {
        const overlaps = options.glbClips.inspectBindings(clipBase.object, clip).some(
          (binding) =>
            isGlbClipTransformChannel(binding.channel) &&
            binding.channel === channel &&
            binding.linkedNodeIds.includes(nodeId) &&
            !options.isGlbBindingBlocked?.(binding.targetObject, binding.linkedNodeIds, binding.channel)
        );
        if (overlaps && (earliest === null || later.startTimeSeconds < earliest)) {
          earliest = later.startTimeSeconds;
        }
      }
      continue;
    }
    const claims = later.motion.kind === "explode"
      ? channel === "position" && later.motion.parts.some((part) => part.nodeId === nodeId)
      : later.nodeId === nodeId && getActionPrimaryChannels(later).includes(channel);
    if (claims && (earliest === null || later.startTimeSeconds < earliest)) {
      earliest = later.startTimeSeconds;
    }
  }
  return earliest;
}

function applyTimelineGlbClipAction(
  item: ResolvedNodeMotionActionItem,
  actionIndex: number,
  primaryActions: readonly ResolvedNodeMotionActionItem[],
  clampedTime: number,
  continuousTime: number,
  touchedChannelKeys: Set<string>,
  yielded: ReadonlySet<string> | undefined,
  options: ApplyTimelineOptions,
  updatedObjects: Set<Object3D>
): void {
  if (item.motion.kind !== "glb-clip" || !options.glbClips) return;
  const clip = options.resolveGlbClip?.(item.nodeId, item.motion);
  const base = options.resolveNodeBase(item.nodeId);
  if (!clip || !base) return;

  const session = options.session;
  const bindings = options.glbClips.inspectBindings(base.object, clip);
  const blockedOrYieldedKeys = new Set<string>();
  const laterTakeoverByKey = new Map<string, number>();

  for (const binding of bindings) {
    const bKey = glbClipBindingKey(binding.targetObject, binding.channel);
    if (isGlbClipTransformChannel(binding.channel)) {
      const externallyBlocked =
        options.isGlbBindingBlocked?.(binding.targetObject, binding.linkedNodeIds, binding.channel) ||
        binding.linkedNodeIds.some(
          (linkedId) =>
            yielded?.has(timelineChannelKey(linkedId, binding.channel as NodeMotionPropertyChannel)) ||
            options.isChannelBlocked(linkedId, binding.channel as NodeMotionPropertyChannel)
        );
      if (externallyBlocked) {
        blockedOrYieldedKeys.add(bKey);
        continue;
      }
      // Check if a later primary action claims this bound node/object & channel before clampedTime
      for (const linkedId of binding.linkedNodeIds) {
        const takeover = findLaterChannelTakeover(linkedId, binding.channel, actionIndex + 1, primaryActions, options);
        if (takeover !== null) {
          const prev = laterTakeoverByKey.get(bKey);
          if (prev === undefined || takeover < prev) {
            laterTakeoverByKey.set(bKey, takeover);
          }
        }
      }
      // Also detect overlapping later GLB clips targeting the exact same Object3D (even unlinked sub-nodes/bones).
      for (let laterIndex = actionIndex + 1; laterIndex < primaryActions.length; laterIndex += 1) {
        const later = primaryActions[laterIndex]!;
        if (later.motion.kind !== "glb-clip") continue;
        const laterClip = options.resolveGlbClip?.(later.nodeId, later.motion);
        const laterBase = options.resolveNodeBase(later.nodeId);
        if (!laterClip || !laterBase) continue;
        const overlapsObject = options.glbClips.inspectBindings(laterBase.object, laterClip).some(
          (laterBinding) =>
            laterBinding.targetObject === binding.targetObject &&
            laterBinding.channel === binding.channel &&
            (!isGlbClipTransformChannel(laterBinding.channel) ||
              !options.isGlbBindingBlocked?.(laterBinding.targetObject, laterBinding.linkedNodeIds, laterBinding.channel))
        );
        if (overlapsObject) {
          const prev = laterTakeoverByKey.get(bKey);
          if (prev === undefined || later.startTimeSeconds < prev) {
            laterTakeoverByKey.set(bKey, later.startTimeSeconds);
          }
        }
      }
    }
  }

  const handoffKeys = new Set<string>();
  for (const binding of bindings) {
    if (!isGlbClipTransformChannel(binding.channel)) continue;
    const bKey = glbClipBindingKey(binding.targetObject, binding.channel);
    if (blockedOrYieldedKeys.has(bKey)) continue;
    if (binding.linkedNodeIds.some((linkedId) => touchedChannelKeys.has(timelineChannelKey(linkedId, binding.channel as NodeMotionPropertyChannel)))) {
      handoffKeys.add(bKey);
    }
  }

  // If some bindings are taken over by later actions at earlier timestamps, sample those bindings at their takeover time first!
  if (laterTakeoverByKey.size > 0) {
    const takeoverTimes = [...new Set(laterTakeoverByKey.values())].sort((a, b) => a - b);
    for (const takeoverTime of takeoverTimes) {
      const tempTrack = options.glbClips.beginTrack({
        nodeId: item.nodeId,
        motionIndex: item.motionIndex,
        ownerRoot: base.object,
        clip,
        motion: item.motion,
        isBlockedChannel: (targetObject, _linked, channel) => {
          const bKey = glbClipBindingKey(targetObject, channel);
          return blockedOrYieldedKeys.has(bKey) || laterTakeoverByKey.get(bKey) !== takeoverTime;
        },
        isHandoffChannel: (targetObject, _linked, channel) =>
          handoffKeys.has(glbClipBindingKey(targetObject, channel)),
        getExistingBase: (linkedIds) => {
          for (const linkedId of linkedIds) {
            const existing = options.resolveNodeBase(linkedId);
            if (existing) return existing;
          }
          return undefined;
        }
      });
      if (tempTrack) {
        const localElapsed = getEffectiveActionEvalSeconds(item, takeoverTime, takeoverTime);
        const stepped = options.glbClips.applyFrame(tempTrack, localElapsed * 1000);
        for (const obj of stepped.updatedObjects) updatedObjects.add(obj);
        syncGlbBoundBases(stepped.ownedBindings, options);
        options.glbClips.disposeTrack(tempTrack);
      }
    }
    for (const bKey of laterTakeoverByKey.keys()) {
      blockedOrYieldedKeys.add(bKey);
    }
  }

  const signature = `${clip.uuid}|${[...blockedOrYieldedKeys].sort().join(",")}|${[...handoffKeys].sort().join(",")}`;
  let activeTrack: ActiveGlbClipTrack | null = null;
  if (session) {
    const cached = session.actionGlbTracks.get(item.actionId);
    if (cached && cached.signature === signature && handoffKeys.size === 0) {
      activeTrack = cached.track;
    } else if (cached) {
      disposeGlbActionTrack(session, item.actionId, options.glbClips);
    }
  }

  if (!activeTrack) {
    activeTrack = options.glbClips.beginTrack({
      nodeId: item.nodeId,
      motionIndex: item.motionIndex,
      ownerRoot: base.object,
      clip,
      motion: item.motion,
      isBlockedChannel: (targetObject, _linked, channel) =>
        blockedOrYieldedKeys.has(glbClipBindingKey(targetObject, channel)),
      isHandoffChannel: (targetObject, _linked, channel) =>
        handoffKeys.has(glbClipBindingKey(targetObject, channel)),
      getExistingBase: (linkedIds) => {
        for (const linkedId of linkedIds) {
          const existing = options.resolveNodeBase(linkedId);
          if (existing) return existing;
        }
        return undefined;
      }
    });
    if (activeTrack && session) {
      session.actionGlbTracks.set(item.actionId, { track: activeTrack, signature });
    }
  }

  if (!activeTrack) return;
  const localElapsed = getEffectiveActionEvalSeconds(item, clampedTime, continuousTime);
  const stepped = options.glbClips.applyFrame(activeTrack, localElapsed * 1000);
  for (const obj of stepped.updatedObjects) {
    updatedObjects.add(obj);
  }
  syncGlbBoundBases(stepped.ownedBindings, options);
  for (const binding of stepped.ownedBindings) {
    if (!isGlbClipTransformChannel(binding.channel)) continue;
    for (const linkedId of binding.linkedNodeIds) {
      touchedChannelKeys.add(timelineChannelKey(linkedId, binding.channel));
    }
  }
  if (!session) {
    options.glbClips.disposeTrack(activeTrack);
  }
}

function syncGlbBoundBases(
  ownedBindings: readonly { targetObject: Object3D; channel: string; linkedNodeIds: readonly string[] }[],
  options: ApplyTimelineOptions
): void {
  for (const binding of ownedBindings) {
    for (const linkedId of binding.linkedNodeIds) {
      const base = options.resolveNodeBase(linkedId);
      if (!base || base.object !== binding.targetObject) continue;
      if (binding.channel === "position") {
        base.currentAnimatedPosition?.copy(binding.targetObject.position);
      } else if (binding.channel === "rotation") {
        if ("currentAxisRotation" in base) base.currentAxisRotation = null;
      } else if (binding.channel === "scale") {
        const bx = Math.abs(base.baseScale.x) > 1e-9 ? binding.targetObject.scale.x / base.baseScale.x : 1;
        base.currentScaleFactor = Math.max(0, bx);
      }
    }
  }
}

function applyTimelineOverlayActions(
  session: ActiveTimelineSession,
  actionItems: readonly ResolvedTimelineActionItem[],
  clampedTime: number,
  continuousTime: number,
  yielded: ReadonlySet<string> | undefined,
  options: ApplyTimelineOptions
): void {
  // For each overlay kind, determine the latest active action per nodeId at clampedTime.
  const activeScanByNode = new Map<string, ResolvedNodeMotionActionItem>();
  const activeFlowByNode = new Map<string, ResolvedNodeMotionActionItem>();
  const activeParticleByNode = new Map<string, ResolvedNodeMotionActionItem>();

  for (const item of actionItems) {
    if (item.kind !== "node-motion") continue;
    if (item.motion.kind === "scan-light") {
      if (yielded?.has(timelineChannelKey(item.nodeId, "scan-light")) || options.isChannelBlocked(item.nodeId, "scan-light")) {
        continue;
      }
      if (isOverlayActionActiveAtTime(item, clampedTime)) {
        activeScanByNode.set(item.nodeId, item);
      }
    } else if (item.motion.kind === "flow-indicator") {
      if (yielded?.has(timelineChannelKey(item.nodeId, "flow-indicator")) || options.isChannelBlocked(item.nodeId, "flow-indicator")) {
        continue;
      }
      if (isOverlayActionActiveAtTime(item, clampedTime)) {
        activeFlowByNode.set(item.nodeId, item);
      }
    } else if (item.motion.kind === "particle") {
      if (yielded?.has(timelineChannelKey(item.nodeId, "particle")) || options.isChannelBlocked(item.nodeId, "particle")) {
        continue;
      }
      if (isOverlayActionActiveAtTime(item, clampedTime)) {
        const actionMode = resolveNodeMotionParticleAction(item.motion);
        if (actionMode === "stop") {
          activeParticleByNode.delete(item.nodeId);
        } else {
          activeParticleByNode.set(item.nodeId, item);
        }
      }
    }
  }

  // Sync scan-light tracks
  if (options.scanLights) {
    const activeIds = new Set([...activeScanByNode.values()].map((item) => item.actionId));
    for (const [actionId, track] of [...session.actionScanLightTracks]) {
      if (!activeIds.has(actionId)) {
        options.scanLights.disposeTrack(track);
        session.actionScanLightTracks.delete(actionId);
      }
    }
    for (const item of activeScanByNode.values()) {
      if (item.motion.kind !== "scan-light") continue;
      let track = session.actionScanLightTracks.get(item.actionId) ?? null;
      if (!track) {
        const base = options.resolveNodeBase(item.nodeId);
        if (!base) continue;
        track = options.scanLights.beginTrack(item.nodeId, item.motionIndex, base.object, item.motion);
        if (!track) continue;
        session.actionScanLightTracks.set(item.actionId, track);
      }
      const localElapsed = getEffectiveActionEvalSeconds(item, clampedTime, continuousTime);
      options.scanLights.applyTrack(track, localElapsed * 1000);
    }
  }

  // Sync flow-indicator tracks
  if (options.flowIndicators) {
    const activeIds = new Set([...activeFlowByNode.values()].map((item) => item.actionId));
    for (const [actionId, track] of [...session.actionFlowTracks]) {
      if (!activeIds.has(actionId)) {
        options.flowIndicators.disposeTrack(track);
        session.actionFlowTracks.delete(actionId);
      }
    }
    for (const item of activeFlowByNode.values()) {
      if (item.motion.kind !== "flow-indicator") continue;
      const overrides = options.getFlowOverrides?.(item.nodeId, item.motionIndex);
      let track = session.actionFlowTracks.get(item.actionId) ?? null;
      if (!track) {
        const base = options.resolveNodeBase(item.nodeId);
        if (!base) continue;
        track = options.flowIndicators.beginTrack(item.nodeId, item.motionIndex, base.object, item.motion, overrides);
        if (!track) continue;
        session.actionFlowTracks.set(item.actionId, track);
      } else {
        options.flowIndicators.updateOverrides(track, {
          speed: overrides?.speed ?? null,
          color: overrides?.color ?? null
        });
      }
      const localElapsed = getEffectiveActionEvalSeconds(item, clampedTime, continuousTime);
      options.flowIndicators.setTrackElapsedSeconds(track, localElapsed);
    }
  }

  // Sync UV motion tracks (supports multi-slot parallel playback, stop/toggle, explicit windows, and live overrides)
  if (options.uvMotions) {
    applyTimelineUvActions(session, actionItems, clampedTime, continuousTime, yielded, options);
  }

  // Sync particle tracks
  if (options.particles) {
    const activeIds = new Set([...activeParticleByNode.values()].map((item) => item.actionId));
    for (const [actionId, track] of [...session.actionParticleTracks]) {
      if (!activeIds.has(actionId)) {
        options.particles.disposeTrack(track);
        session.actionParticleTracks.delete(actionId);
      }
    }
    for (const item of activeParticleByNode.values()) {
      if (item.motion.kind !== "particle") continue;
      let track = session.actionParticleTracks.get(item.actionId) ?? null;
      if (!track) {
        const base = options.resolveNodeBase(item.nodeId);
        if (!base) continue;
        track = options.particles.beginTrack(item.nodeId, item.motionIndex, base.object, item.motion);
        session.actionParticleTracks.set(item.actionId, track);
      }
      const localElapsed = getEffectiveActionEvalSeconds(item, clampedTime, continuousTime);
      options.particles.setTrackElapsedSeconds(track, localElapsed, true);
    }
  }
}

interface DesiredTimelineUvState {
  item: ResolvedNodeMotionActionItem;
  motion: UvMotion;
  channel: NodeMotionPropertyChannel;
  activeSince: number;
  explicitEnd: number | null;
  handoffPhase: number;
  paused: boolean;
  stoppedAtTime?: number;
}

function evaluateDesiredUvPhaseAtTime(
  state: DesiredTimelineUvState,
  timeSeconds: number,
  options: Pick<ApplyTimelineOptions, "getFlowOverrides">
): number {
  if (state.paused) return state.handoffPhase;
  const overrides = options.getFlowOverrides?.(state.item.nodeId, state.item.motionIndex);
  const effectiveSpeed = typeof overrides?.speed === "number" && Number.isFinite(overrides.speed)
    ? overrides.speed
    : state.motion.speed;
  const clampedTarget = state.explicitEnd !== null ? Math.min(timeSeconds, state.explicitEnd) : timeSeconds;
  const elapsed = Math.max(0, clampedTarget - state.activeSince);
  return wrapUvMotionPhase(
    state.handoffPhase + evaluateUvMotionPhaseDelta(elapsed, effectiveSpeed, state.motion.direction)
  );
}

function resolveDesiredTimelineUvStates(
  actionItems: readonly ResolvedTimelineActionItem[],
  clampedTime: number,
  yielded: ReadonlySet<string> | undefined,
  options: Pick<ApplyTimelineOptions, "isChannelBlocked" | "getFlowOverrides">
): Map<string, DesiredTimelineUvState> {
  const statesByNode = new Map<string, DesiredTimelineUvState[]>();

  for (const item of actionItems) {
    if (item.kind !== "node-motion" || item.motion.kind !== "uv-motion") continue;
    if (item.startTimeSeconds > clampedTime) continue;

    const motion = item.motion;
    const channel = getNodeMotionPropertyChannel(motion);
    if (isTimelineChannelYielded(yielded, item.nodeId, channel) || options.isChannelBlocked(item.nodeId, channel)) {
      continue;
    }

    let states = statesByNode.get(item.nodeId);
    if (!states) {
      states = [];
      statesByNode.set(item.nodeId, states);
    }

    for (let i = states.length - 1; i >= 0; i -= 1) {
      const candidate = states[i]!;
      if (candidate.explicitEnd !== null && candidate.explicitEnd <= item.startTimeSeconds) {
        states.splice(i, 1);
      }
    }

    const actionMode = resolveNodeMotionUvAction(motion);
    const explicitEnd = item.explicitDurationSeconds !== undefined
      ? item.startTimeSeconds + item.explicitDurationSeconds
      : null;

    const stopOrPauseState = (stateIndex: number, stopTime: number): void => {
      const target = states![stateIndex]!;
      if (target.motion.source === "texture") {
        if (!target.paused) {
          target.handoffPhase = evaluateDesiredUvPhaseAtTime(target, stopTime, options);
          target.paused = true;
          target.stoppedAtTime = stopTime;
        }
      } else {
        states!.splice(stateIndex, 1);
      }
    };
    const resumePausedState = (stateIndex: number): void => {
      const target = states![stateIndex]!;
      states!.splice(stateIndex, 1);
      states!.push({
        item,
        motion,
        channel,
        activeSince: item.startTimeSeconds,
        explicitEnd,
        handoffPhase: target.handoffPhase,
        paused: false
      });
    };

    const exactIndex = states.findIndex((entry) => entry.channel === channel);
    const exactState = exactIndex >= 0 ? states[exactIndex]! : null;
    const overlappingIndices: number[] = [];
    for (let i = 0; i < states.length; i += 1) {
      if (doNodeMotionPropertyChannelsOverlap(states[i]!.channel, channel)) {
        overlappingIndices.push(i);
      }
    }

    if (actionMode === "stop") {
      for (let idx = overlappingIndices.length - 1; idx >= 0; idx -= 1) {
        stopOrPauseState(overlappingIndices[idx]!, item.startTimeSeconds);
      }
      continue;
    }

    if (actionMode === "toggle" && exactState) {
      if (!exactState.paused) {
        stopOrPauseState(exactIndex, item.startTimeSeconds);
        continue;
      }
      if (exactState.item.motionIndex === item.motionIndex) {
        resumePausedState(exactIndex);
        continue;
      }
    }

    if (actionMode === "start" && exactState && exactState.item.motionIndex === item.motionIndex) {
      if (exactState.paused) {
        resumePausedState(exactIndex);
      } else {
        exactState.explicitEnd = explicitEnd;
      }
      continue;
    }

    let handoffPhase = 0;
    const handoffSource = exactState ?? (overlappingIndices.length === 1 ? states[overlappingIndices[0]!]! : null);
    if (handoffSource && canUvMotionHandoffPhase(handoffSource.motion, motion)) {
      handoffPhase = evaluateDesiredUvPhaseAtTime(handoffSource, item.startTimeSeconds, options);
    }
    for (let idx = overlappingIndices.length - 1; idx >= 0; idx -= 1) {
      states.splice(overlappingIndices[idx]!, 1);
    }
    states.push({
      item,
      motion,
      channel,
      activeSince: item.startTimeSeconds,
      explicitEnd,
      handoffPhase,
      paused: false
    });
  }

  const desiredByActionId = new Map<string, DesiredTimelineUvState>();
  for (const states of statesByNode.values()) {
    for (const state of states) {
      if (state.explicitEnd !== null && state.explicitEnd < clampedTime) {
        continue;
      }
      desiredByActionId.set(state.item.actionId, state);
    }
  }
  return desiredByActionId;
}

function applyTimelineUvActions(
  session: ActiveTimelineSession,
  actionItems: readonly ResolvedTimelineActionItem[],
  clampedTime: number,
  continuousTime: number,
  yielded: ReadonlySet<string> | undefined,
  options: ApplyTimelineOptions
): void {
  const uvMotions = options.uvMotions;
  if (!uvMotions) return;

  const desiredByActionId = resolveDesiredTimelineUvStates(actionItems, clampedTime, yielded, options);

  // During continuous forward playback, preserve live accumulated phase across compatible texture handoffs/resumes.
  const liveHandoffPhases = new Map<string, number>();
  if (options.isPlaybackStep) {
    for (const [actionId, desired] of desiredByActionId) {
      if (session.actionUvTracks.has(actionId) || desired.motion.source !== "texture") continue;
      for (const [staleActionId, staleEntry] of session.actionUvTracks) {
        if (desiredByActionId.has(staleActionId)) continue;
        if (staleEntry.nodeId !== desired.item.nodeId) continue;
        if (!doNodeMotionPropertyChannelsOverlap(staleEntry.channel, desired.channel)) continue;
        if (canUvMotionHandoffPhase(staleEntry.track.motion, desired.motion)) {
          liveHandoffPhases.set(actionId, uvMotions.getHandoffPhase(staleEntry.track, desired.motion));
          break;
        }
      }
    }
  }

  // Dispose inactive or superseded UV tracks before acquiring new texture bindings.
  for (const [actionId, entry] of [...session.actionUvTracks]) {
    if (!desiredByActionId.has(actionId)) {
      uvMotions.disposeTrack(entry.track);
      session.actionUvTracks.delete(actionId);
    }
  }

  for (const [actionId, desired] of desiredByActionId) {
    const normalizedOverrides = normalizeUvMotionLiveOverrides(
      options.getFlowOverrides?.(desired.item.nodeId, desired.item.motionIndex)
    );
    const evalClock = desired.paused
      ? (desired.stoppedAtTime ?? clampedTime)
      : (desired.explicitEnd === null ? continuousTime : clampedTime);
    const clampedEvalClock = desired.explicitEnd !== null ? Math.min(evalClock, desired.explicitEnd) : evalClock;
    const localElapsed = desired.paused ? 0 : Math.max(0, clampedEvalClock - desired.activeSince);
    const entryKey = timelineChannelKey(desired.item.nodeId, desired.channel);
    let handoffPhase = liveHandoffPhases.get(actionId) ?? desired.handoffPhase;
    if (!options.resetUncontrolledTrackedChannels && !session.actionUvTracks.has(actionId)) {
      const capturedEntry = session.uvEntryPhases.get(entryKey);
      if (capturedEntry) {
        session.uvEntryPhases.delete(entryKey);
        if (!liveHandoffPhases.has(actionId) && canUvMotionHandoffPhase(capturedEntry.motion, desired.motion)) {
          handoffPhase = wrapUvMotionPhase(capturedEntry.phase + desired.handoffPhase);
        }
      }
    }

    let entry = session.actionUvTracks.get(actionId);
    if (!entry) {
      const base = options.resolveNodeBase(desired.item.nodeId);
      if (!base) continue;
      const track = uvMotions.beginTrack(
        desired.item.nodeId,
        desired.item.motionIndex,
        base.object,
        desired.motion,
        {
          initialPhase: handoffPhase,
          snapshot: options.snapshot,
          overrides: normalizedOverrides
        }
      );
      if (!track) continue;
      uvMotions.setTrackElapsedSeconds(track, localElapsed, handoffPhase);
      entry = {
        track,
        actionId,
        nodeId: desired.item.nodeId,
        motionIndex: desired.item.motionIndex,
        channel: desired.channel,
        lastEvalTime: clampedEvalClock,
        paused: desired.paused
      };
      session.actionUvTracks.set(actionId, entry);
      continue;
    }

    uvMotions.updateOverrides(entry.track, normalizedOverrides);
    if (options.isPlaybackStep && clampedEvalClock >= entry.lastEvalTime) {
      if (desired.paused) {
        if (!entry.paused && desired.stoppedAtTime !== undefined && desired.stoppedAtTime > entry.lastEvalTime) {
          uvMotions.applyTrack(entry.track, desired.stoppedAtTime - entry.lastEvalTime);
        }
        entry.paused = true;
        entry.lastEvalTime = clampedEvalClock;
      } else {
        entry.paused = false;
        uvMotions.applyTrack(entry.track, clampedEvalClock - entry.lastEvalTime);
        entry.lastEvalTime = clampedEvalClock;
      }
    } else {
      uvMotions.setTrackElapsedSeconds(entry.track, localElapsed, handoffPhase);
      entry.paused = desired.paused;
      entry.lastEvalTime = clampedEvalClock;
    }
  }
}

function applyTimelineCameraActions(
  session: ActiveTimelineSession | undefined,
  actionItems: readonly ResolvedTimelineActionItem[],
  clampedTime: number,
  isPreviewMode: boolean,
  options: ApplyTimelineOptions
): void {
  const camera = options.camera;
  if (!camera) return;
  const startedCameraActions = actionItems.filter(
    (item): item is ResolvedCameraActionItem =>
      item.kind === "camera" && clampedTime >= item.startTimeSeconds
  );
  if (startedCameraActions.length === 0) {
    if (isPreviewMode && session?.cameraTouched && session.cameraBase) {
      const camBase = session.cameraBase;
      const run = () => restoreRuntimeCameraBrowseState(camera, camBase, options.controls);
      if (options.applyCameraWithGuard) options.applyCameraWithGuard(run);
      else run();
      session.cameraTouched = false;
    }
    return;
  }

  const firstTarget = startedCameraActions[0]!.targetView.target;
  if (session && !session.cameraBase) {
    session.cameraBase = captureRuntimeCameraBrowseState(camera, options.controls, firstTarget);
  }
  let currentPose = session?.cameraBase
    ? {
      position: session.cameraBase.position.clone(),
      quaternion: session.cameraBase.quaternion.clone(),
      target: session.cameraBase.target.clone(),
      fov: session.cameraBase.fov,
      near: session.cameraBase.near,
      far: session.cameraBase.far
    }
    : captureRuntimeCameraBrowseState(camera, options.controls, firstTarget);

  let lastActive = false;
  for (let index = 0; index < startedCameraActions.length; index += 1) {
    const curr = startedCameraActions[index]!;
    const nextStart = index + 1 < startedCameraActions.length
      ? startedCameraActions[index + 1]!.startTimeSeconds
      : clampedTime;
    const evalTime = Math.min(clampedTime, nextStart);
    const localElapsedMs = Math.max(0, evalTime - curr.startTimeSeconds) * 1000;
    const result = evaluateCameraTransitionPose(
      currentPose,
      curr.targetView,
      {
        durationSeconds: curr.durationSeconds,
        easing: curr.easing,
        delaySeconds: curr.delaySeconds
      },
      localElapsedMs
    );
    currentPose = result.pose;
    lastActive = result.active;
  }

  const run = () => applyRuntimeCameraBrowseState(camera, options.controls, currentPose, !lastActive);
  if (options.applyCameraWithGuard) options.applyCameraWithGuard(run);
  else run();
  if (session) {
    session.cameraTouched = true;
  }
}

function hasIndefiniteActiveActions(
  session: ActiveTimelineSession,
  options: ApplyTimelineOptions
): boolean {
  const items = resolveTimelineActionItems(session.timeline, options.snapshot);
  const yielded = options.yieldedChannels ?? session.yieldedChannels;
  const desiredUvStates = resolveDesiredTimelineUvStates(items, session.durationSeconds, yielded, options);
  for (const state of desiredUvStates.values()) {
    if (!state.paused && state.explicitEnd === null) {
      return true;
    }
  }
  for (const item of items) {
    if (item.kind !== "node-motion") continue;
    if (item.motion.kind === "uv-motion") continue;
    if (item.startTimeSeconds > session.durationSeconds) continue;
    if (!isActionIndefiniteContinuous(item)) continue;
    if (item.motion.kind === "glb-clip") {
      return true;
    }
    const channels = getActionPrimaryChannels(item);
    const anyActiveChannel = channels.some(
      (channel) => !isTimelineChannelYielded(yielded, item.nodeId, channel) && !options.isChannelBlocked(item.nodeId, channel)
    );
    if (anyActiveChannel) return true;
  }
  return false;
}

export function stepActiveTimelineSession(
  session: ActiveTimelineSession,
  frameTimeMs: number,
  options: ApplyTimelineOptions,
  isPreview: boolean
): { continueMotion: boolean; updatedObjects: Set<Object3D>; timeChanged: boolean } {
  if (!session.playing) {
    return { continueMotion: false, updatedObjects: new Set(), timeChanged: false };
  }

  const prevTime = session.timeSeconds;
  const deltaSeconds = session.lastFrameMs === null
    ? 0
    : Math.max(0, (frameTimeMs - session.lastFrameMs) / 1000);
  session.lastFrameMs = frameTimeMs;
  session.elapsedSeconds += deltaSeconds;

  const duration = Math.max(session.durationSeconds, 1e-6);
  const playback = isPreview
    ? { mode: "once" as const, delaySeconds: 0, endBehavior: "hold" as const }
    : resolveTimelinePlayback(session.timeline);

  let effectiveTime = session.timeSeconds;
  let continuousTime = effectiveTime;
  let continueMotion = true;
  let resetToBase = false;

  if (isPreview) {
    effectiveTime = Math.min(session.timeSeconds + deltaSeconds, duration);
    continuousTime = effectiveTime;
    session.timeSeconds = effectiveTime;
    session.postEndElapsedSeconds = 0;
    if (effectiveTime >= duration) {
      session.playing = false;
      continueMotion = false;
    }
  } else {
    const afterDelay = session.elapsedSeconds - playback.delaySeconds;
    if (afterDelay < 0) {
      return { continueMotion: true, updatedObjects: new Set(), timeChanged: false };
    }
    if (playback.mode === "loop") {
      effectiveTime = afterDelay % duration;
      continuousTime = effectiveTime;
      session.timeSeconds = effectiveTime;
      session.postEndElapsedSeconds = 0;
    } else if (playback.mode === "ping-pong") {
      const cycle = afterDelay % (duration * 2);
      effectiveTime = cycle <= duration ? cycle : duration * 2 - cycle;
      continuousTime = effectiveTime;
      session.timeSeconds = effectiveTime;
      session.postEndElapsedSeconds = 0;
    } else {
      if (afterDelay >= duration) {
        effectiveTime = duration;
        session.timeSeconds = duration;
        if (playback.endBehavior === "reset") {
          session.playing = false;
          session.postEndElapsedSeconds = 0;
          continueMotion = false;
          resetToBase = true;
        } else if (hasIndefiniteActiveActions(session, options)) {
          session.postEndElapsedSeconds = afterDelay - duration;
          continuousTime = afterDelay;
          continueMotion = true;
        } else {
          session.playing = false;
          session.postEndElapsedSeconds = 0;
          continuousTime = duration;
          continueMotion = false;
        }
      } else {
        effectiveTime = afterDelay;
        continuousTime = afterDelay;
        session.timeSeconds = effectiveTime;
        session.postEndElapsedSeconds = 0;
      }
    }
  }

  if (resetToBase) {
    const updatedObjects = restoreTimelineSessionChannels(session, options);
    return { continueMotion: false, updatedObjects, timeChanged: session.timeSeconds !== prevTime };
  }

  const updatedObjects = applyTimelineSnapshotAtTime(session.timeline, effectiveTime, {
    ...options,
    session,
    continuousTimeSeconds: continuousTime,
    isPlaybackStep: true
  });
  return {
    continueMotion,
    updatedObjects,
    timeChanged: Math.abs(session.timeSeconds - prevTime) > 1e-9
  };
}

export function restoreTimelineSessionChannels(
  session: ActiveTimelineSession,
  options: ApplyTimelineOptions
): Set<Object3D> {
  const updatedObjects = new Set<Object3D>();
  const restoreCamera = !session.yieldedChannels.has(TIMELINE_CAMERA_CHANNEL_KEY);
  if (options.glbClips) {
    for (const cached of session.actionGlbTracks.values()) {
      for (const obj of options.glbClips.restoreTrackTargets(cached.track)) {
        updatedObjects.add(obj);
      }
    }
  }
  disposeTimelineSessionActions(session, options, restoreCamera);

  for (const track of session.timeline.tracks) {
    const channel = getTimelinePropertyChannel(track.property);
    const key = timelineChannelKey(track.nodeId, channel);
    if (session.yieldedChannels.has(key) || options.isChannelBlocked(track.nodeId, channel)) {
      continue;
    }
    const base = options.resolveNodeBase(track.nodeId);
    if (!base) continue;
    restoreSingleChannelToBase(base, track.property, options.materials);
    updatedObjects.add(base.object);
  }
  for (const item of resolveTimelineActionItems(session.timeline, options.snapshot)) {
    if (item.kind !== "node-motion") continue;
    if (item.motion.kind === "explode") {
      for (const part of item.motion.parts) {
        const key = timelineChannelKey(part.nodeId, "position");
        if (session.yieldedChannels.has(key) || options.isChannelBlocked(part.nodeId, "position")) continue;
        const base = options.resolveNodeBase(part.nodeId);
        if (!base) continue;
        restoreChannelToBaseline(base, "position", options.materials);
        updatedObjects.add(base.object);
      }
      continue;
    }
    for (const channel of getActionPrimaryChannels(item)) {
      const key = timelineChannelKey(item.nodeId, channel);
      if (session.yieldedChannels.has(key) || options.isChannelBlocked(item.nodeId, channel)) continue;
      if (
        channel === "position" ||
        channel === "rotation" ||
        channel === "scale" ||
        channel === "material.color" ||
        channel === "material.highlight" ||
        channel === "material.opacity"
      ) {
        const base = options.resolveNodeBase(item.nodeId);
        if (!base) continue;
        restoreChannelToBaseline(base, channel, options.materials);
        updatedObjects.add(base.object);
      }
    }
  }
  for (const object of updatedObjects) {
    object.updateMatrix();
    object.updateWorldMatrix(true, true);
  }
  return updatedObjects;
}

export function yieldTimelineSessionCamera(session: ActiveTimelineSession): boolean {
  if (session.yieldedChannels.has(TIMELINE_CAMERA_CHANNEL_KEY)) return false;
  session.yieldedChannels.add(TIMELINE_CAMERA_CHANNEL_KEY);
  return true;
}

export function yieldTimelineSessionChannels(
  session: ActiveTimelineSession,
  nodeId: string,
  claimedChannels: readonly NodeMotionPropertyChannel[],
  context?: {
    snapshot?: SceneSnapshot | null;
    glbClips?: NodeMotionGlbClipController;
    scanLights?: NodeMotionScanLightController;
    flowIndicators?: NodeMotionFlowIndicatorController;
    uvMotions?: NodeMotionUvController;
    particles?: NodeMotionParticleController;
    resolveNodeObject?: (nodeId: string) => Object3D | undefined;
    resolveGlbClip?: (nodeId: string, motion: GlbClipMotion) => AnimationClip | null;
  }
): { yieldedAny: boolean; remaining: boolean } {
  let yieldedAny = false;
  let remaining = false;
  for (const track of session.timeline.tracks) {
    if (track.keyframes.length === 0) continue;
    const channel = getTimelinePropertyChannel(track.property);
    const key = timelineChannelKey(track.nodeId, channel);
    if (track.nodeId === nodeId && claimedChannels.includes(channel)) {
      if (!session.yieldedChannels.has(key)) {
        session.yieldedChannels.add(key);
        yieldedAny = true;
      }
    } else if (!session.yieldedChannels.has(key)) {
      remaining = true;
    }
  }

  for (const item of resolveTimelineActionItems(session.timeline, context?.snapshot)) {
    if (item.kind === "camera") {
      if (claimedChannels.includes("camera")) {
        if (!session.yieldedChannels.has(TIMELINE_CAMERA_CHANNEL_KEY)) {
          session.yieldedChannels.add(TIMELINE_CAMERA_CHANNEL_KEY);
          yieldedAny = true;
        }
      } else if (!session.yieldedChannels.has(TIMELINE_CAMERA_CHANNEL_KEY)) {
        remaining = true;
      }
      continue;
    }

    if (item.motion.kind === "explode") {
      for (const part of item.motion.parts) {
        const key = timelineChannelKey(part.nodeId, "position");
        if (part.nodeId === nodeId && claimedChannels.includes("position")) {
          if (!session.yieldedChannels.has(key)) {
            session.yieldedChannels.add(key);
            yieldedAny = true;
          }
        } else if (!session.yieldedChannels.has(key)) {
          remaining = true;
        }
      }
      continue;
    }

    if (item.motion.kind === "glb-clip") {
      const cached = session.actionGlbTracks.get(item.actionId);
      if (cached && context?.glbClips) {
        const yieldRes = context.glbClips.yieldChannels(
          cached.track,
          (binding) =>
            isGlbClipTransformChannel(binding.channel) &&
            binding.linkedNodeIds.includes(nodeId) &&
            claimedChannels.includes(binding.channel)
        );
        if (yieldRes.yieldedAny) {
          yieldedAny = true;
          for (const channel of claimedChannels) {
            if (channel === "position" || channel === "rotation" || channel === "scale") {
              session.yieldedChannels.add(timelineChannelKey(nodeId, channel));
            }
          }
          if (!yieldRes.remaining) {
            disposeGlbActionTrack(session, item.actionId, context.glbClips);
          }
        }
        if (yieldRes.remaining) {
          remaining = true;
        }
      } else {
        // Clip not started yet: only yield if this clip actually binds the claimed node & channel!
        const clip = context?.resolveGlbClip?.(item.nodeId, item.motion);
        const ownerObj = context?.resolveNodeObject?.(item.nodeId);
        if (clip && ownerObj && context?.glbClips) {
          const bindings = context.glbClips.inspectBindings(ownerObj, clip);
          for (const binding of bindings) {
            if (!isGlbClipTransformChannel(binding.channel)) continue;
            if (!binding.linkedNodeIds.includes(nodeId) || !claimedChannels.includes(binding.channel)) continue;
            const key = timelineChannelKey(nodeId, binding.channel);
            if (!session.yieldedChannels.has(key)) {
              session.yieldedChannels.add(key);
              yieldedAny = true;
            }
          }
        } else if (item.nodeId === nodeId) {
          for (const channel of claimedChannels) {
            if (channel === "position" || channel === "rotation" || channel === "scale") {
              const key = timelineChannelKey(nodeId, channel);
              if (!session.yieldedChannels.has(key)) {
                session.yieldedChannels.add(key);
                yieldedAny = true;
              }
            }
          }
        }
        remaining = true;
      }
      continue;
    }

    for (const channel of getActionPrimaryChannels(item)) {
      if (item.nodeId === nodeId && doesChannelOverlapClaimed(channel, claimedChannels)) {
        // Record the specifically claimed overlapping channel(s) rather than widening to a whole-node
        // action channel, so a single-slot claim never poisons non-overlapping sibling slots.
        for (const claimed of claimedChannels) {
          if (!doNodeMotionPropertyChannelsOverlap(channel, claimed)) continue;
          const claimedKey = timelineChannelKey(nodeId, claimed);
          if (!session.yieldedChannels.has(claimedKey)) {
            session.yieldedChannels.add(claimedKey);
            yieldedAny = true;
          }
        }
        if (channel === "scan-light") {
          const track = session.actionScanLightTracks.get(item.actionId);
          if (track) {
            context?.scanLights?.disposeTrack(track);
            session.actionScanLightTracks.delete(item.actionId);
            yieldedAny = true;
          }
        } else if (channel === "flow-indicator") {
          const track = session.actionFlowTracks.get(item.actionId);
          if (track) {
            context?.flowIndicators?.disposeTrack(track);
            session.actionFlowTracks.delete(item.actionId);
            yieldedAny = true;
          }
        } else if (isUvMotionPropertyChannel(channel)) {
          const entry = session.actionUvTracks.get(item.actionId);
          if (entry) {
            context?.uvMotions?.disposeTrack(entry.track);
            session.actionUvTracks.delete(item.actionId);
            yieldedAny = true;
          }
        } else if (channel === "particle") {
          const track = session.actionParticleTracks.get(item.actionId);
          if (track) {
            context?.particles?.disposeTrack(track);
            session.actionParticleTracks.delete(item.actionId);
            yieldedAny = true;
          }
        }
      } else if (!isTimelineChannelYielded(session.yieldedChannels, item.nodeId, channel)) {
        remaining = true;
      }
    }
  }

  return { yieldedAny, remaining };
}

export function createActiveTimelineSession(
  timeline: SceneTimeline,
  startTimeSeconds: number,
  playing: boolean,
  snapshot?: SceneSnapshot | null
): ActiveTimelineSession {
  const durationSeconds = getTimelineEffectiveDurationSeconds(timeline, snapshot ?? undefined);
  const clampedStart = Number.isFinite(startTimeSeconds)
    ? Math.min(Math.max(startTimeSeconds, 0), durationSeconds)
    : 0;
  return {
    timeline,
    durationSeconds,
    timeSeconds: clampedStart,
    elapsedSeconds: clampedStart,
    postEndElapsedSeconds: 0,
    playing,
    lastFrameMs: null,
    nodeBases: new Map(),
    yieldedChannels: new Set(),
    startedActionIds: new Set(),
    channelEntryStates: new Map(),
    uvEntryPhases: new Map(),
    cameraBase: null,
    cameraTouched: false,
    actionFlowTracks: new Map(),
    actionUvTracks: new Map(),
    actionScanLightTracks: new Map(),
    actionParticleTracks: new Map(),
    actionGlbTracks: new Map()
  };
}

function restoreSingleChannelToBase(
  base: TimelineRuntimeNodeBase,
  property: "position" | "rotation" | "scale" | "color" | "opacity",
  materials: NodeMotionMaterialController
): void {
  if (property === "position") {
    base.object.position.copy(base.basePosition);
    base.currentAnimatedPosition?.copy(base.basePosition);
  } else if (property === "rotation") {
    base.object.quaternion.copy(base.baseQuaternion);
  } else if (property === "scale") {
    base.object.scale.copy(base.baseScale);
  } else if (property === "color") {
    materials.restoreProperty(base.nodeId, base.object, "color");
  } else if (property === "opacity") {
    materials.restoreProperty(base.nodeId, base.object, "opacity");
  }
}
