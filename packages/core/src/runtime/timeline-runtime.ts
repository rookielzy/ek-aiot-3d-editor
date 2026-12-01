import { Euler, Quaternion, Vector3, type Object3D } from "three";
import {
  evaluateTimelineAtTime,
  getTimelineEffectiveDurationSeconds,
  getTimelinePropertyChannel,
  type SceneTimeline
} from "../snapshot/timeline";
import type { NodeMotionPlayback, NodeMotionPropertyChannel } from "../snapshot/node-motion";
import type { NodeMotionMaterialController } from "./node-motion-material";

const DEG_TO_RAD = Math.PI / 180;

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
  currentScaleLocalOffset?: Vector3;
}

export interface ActiveTimelineSession {
  timeline: SceneTimeline;
  durationSeconds: number;
  timeSeconds: number;
  elapsedSeconds: number;
  playing: boolean;
  lastFrameMs: number | null;
  nodeBases: Map<string, TimelineRuntimeNodeBase>;
  yieldedChannels: Set<string>;
}

export interface ApplyTimelineOptions {
  materials: NodeMotionMaterialController;
  resolveNodeBase(nodeId: string): TimelineRuntimeNodeBase | null;
  isChannelBlocked(nodeId: string, channel: NodeMotionPropertyChannel): boolean;
  yieldedChannels?: ReadonlySet<string>;
  resetUncontrolledTrackedChannels?: boolean;
}

export function timelineChannelKey(nodeId: string, channel: NodeMotionPropertyChannel): string {
  return `${nodeId}\0${channel}`;
}

export function resolveTimelinePlayback(timeline: SceneTimeline): NodeMotionPlayback {
  return timeline.playback
    ? { ...timeline.playback }
    : { mode: "once", delaySeconds: 0, endBehavior: "hold" };
}

export function applyTimelineSnapshotAtTime(
  timeline: SceneTimeline,
  timeSeconds: number,
  options: ApplyTimelineOptions
): Set<Object3D> {
  const updatedObjects = new Set<Object3D>();
  const evaluated = evaluateTimelineAtTime(timeline, timeSeconds);

  // Track which nodes & channels are explicitly driven by tracks in this timeline.
  const evaluatedByNode = new Map<string, Map<string, ReturnType<typeof evaluated.get>>>();
  for (const track of timeline.tracks) {
    const channel = getTimelinePropertyChannel(track.property);
    const channelKey = timelineChannelKey(track.nodeId, channel);
    if (options.yieldedChannels?.has(channelKey) || options.isChannelBlocked(track.nodeId, channel)) {
      continue;
    }
    const base = options.resolveNodeBase(track.nodeId);
    if (!base) continue;

    const value = evaluated.get(track.id);
    if (!value) {
      if (options.resetUncontrolledTrackedChannels) {
        restoreSingleChannelToBase(base, track.property, options.materials);
        updatedObjects.add(base.object);
      }
      continue;
    }

    let nodeMap = evaluatedByNode.get(track.nodeId);
    if (!nodeMap) {
      nodeMap = new Map();
      evaluatedByNode.set(track.nodeId, nodeMap);
    }
    nodeMap.set(track.property, value);
  }

  for (const [nodeId, props] of evaluatedByNode) {
    const base = options.resolveNodeBase(nodeId);
    if (!base) continue;

    const pos = props.get("position");
    if (pos && pos.property === "position") {
      base.object.position.set(pos.value[0], pos.value[1], pos.value[2]);
      base.currentAnimatedPosition?.set(pos.value[0], pos.value[1], pos.value[2]);
      updatedObjects.add(base.object);
    }

    const rot = props.get("rotation");
    if (rot && rot.property === "rotation") {
      const euler = new Euler(
        rot.value[0] * DEG_TO_RAD,
        rot.value[1] * DEG_TO_RAD,
        rot.value[2] * DEG_TO_RAD,
        "XYZ"
      );
      base.object.quaternion.setFromEuler(euler);
      if ("currentAxisRotation" in base) {
        base.currentAxisRotation = null;
      }
      updatedObjects.add(base.object);
    }

    const scale = props.get("scale");
    if (scale && scale.property === "scale") {
      base.object.scale.set(scale.value[0], scale.value[1], scale.value[2]);
      if ("currentScaleFactor" in base) {
        const bx = Math.abs(base.baseScale.x) > 1e-6 ? scale.value[0] / base.baseScale.x : scale.value[0];
        const by = Math.abs(base.baseScale.y) > 1e-6 ? scale.value[1] / base.baseScale.y : scale.value[1];
        const bz = Math.abs(base.baseScale.z) > 1e-6 ? scale.value[2] / base.baseScale.z : scale.value[2];
        base.currentScaleFactor = (bx + by + bz) / 3;
      }
      base.currentScaleLocalOffset?.set(0, 0, 0);
      updatedObjects.add(base.object);
    }

    const color = props.get("color");
    if (color && color.property === "color") {
      if (options.materials.setPropertyValue(nodeId, base.object, "color", color.value)) {
        updatedObjects.add(base.object);
      }
    }

    const opacity = props.get("opacity");
    if (opacity && opacity.property === "opacity") {
      if (options.materials.setPropertyValue(nodeId, base.object, "opacity", opacity.value)) {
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
  let continueMotion = true;
  let resetToBase = false;

  if (isPreview) {
    effectiveTime = Math.min(session.timeSeconds + deltaSeconds, duration);
    session.timeSeconds = effectiveTime;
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
      session.timeSeconds = effectiveTime;
    } else if (playback.mode === "ping-pong") {
      const cycle = afterDelay % (duration * 2);
      effectiveTime = cycle <= duration ? cycle : duration * 2 - cycle;
      session.timeSeconds = effectiveTime;
    } else {
      if (afterDelay >= duration) {
        effectiveTime = duration;
        session.timeSeconds = duration;
        session.playing = false;
        continueMotion = false;
        resetToBase = playback.endBehavior === "reset";
      } else {
        effectiveTime = afterDelay;
        session.timeSeconds = effectiveTime;
      }
    }
  }

  if (resetToBase) {
    const updatedObjects = restoreTimelineSessionChannels(session, options);
    return { continueMotion: false, updatedObjects, timeChanged: session.timeSeconds !== prevTime };
  }

  const updatedObjects = applyTimelineSnapshotAtTime(session.timeline, effectiveTime, options);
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
  for (const object of updatedObjects) {
    object.updateMatrix();
    object.updateWorldMatrix(true, true);
  }
  return updatedObjects;
}

export function yieldTimelineSessionChannels(
  session: ActiveTimelineSession,
  nodeId: string,
  claimedChannels: readonly NodeMotionPropertyChannel[]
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
  return { yieldedAny, remaining };
}

export function createActiveTimelineSession(
  timeline: SceneTimeline,
  startTimeSeconds: number,
  playing: boolean
): ActiveTimelineSession {
  const durationSeconds = getTimelineEffectiveDurationSeconds(timeline);
  const clampedStart = Number.isFinite(startTimeSeconds)
    ? Math.min(Math.max(startTimeSeconds, 0), durationSeconds)
    : 0;
  return {
    timeline,
    durationSeconds,
    timeSeconds: clampedStart,
    elapsedSeconds: clampedStart,
    playing,
    lastFrameMs: null,
    nodeBases: new Map(),
    yieldedChannels: new Set()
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
