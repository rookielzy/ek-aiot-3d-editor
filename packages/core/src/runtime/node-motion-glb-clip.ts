import {
  AnimationClip,
  AnimationMixer,
  LoopOnce,
  PropertyBinding,
  Quaternion,
  Vector3,
  type AnimationAction,
  type KeyframeTrack,
  type Mesh,
  type Object3D
} from "three";
import {
  evaluateGlbClipFrame,
  resolveNodeMotionPlayback,
  type GlbClipMotion
} from "../snapshot/node-motion";
import type { ThreeObjectMap } from "./three-object-map";

export type GlbClipTransformChannel = "position" | "rotation" | "scale";
export type GlbClipTrackChannel = GlbClipTransformChannel | "morph" | "other";

export interface GlbClipBoundTrack {
  track: KeyframeTrack;
  targetObject: Object3D;
  channel: GlbClipTrackChannel;
  linkedNodeIds: string[];
}

export interface SavedGlbClipObjectState {
  object: Object3D;
  position: Vector3;
  quaternion: Quaternion;
  scale: Vector3;
  morphTargetInfluences: number[] | null;
}

export interface GlbClipObjectHandoff {
  position?: Vector3;
  rotation?: Quaternion;
  scale?: Vector3;
}

export interface ActiveGlbClipTrack {
  nodeId: string;
  motionIndex: number;
  ownerRoot: Object3D;
  clip: AnimationClip;
  motion: GlbClipMotion;
  bindings: GlbClipBoundTrack[];
  yieldedKeys: Set<string>;
  mixer: AnimationMixer | null;
  action: AnimationAction | null;
  handoffs: Map<Object3D, GlbClipObjectHandoff>;
  lastRawSamples: Map<Object3D, { position: Vector3; quaternion: Quaternion; scale: Vector3 }>;
}

export interface BeginGlbClipTrackOptions {
  nodeId: string;
  motionIndex: number;
  ownerRoot: Object3D;
  clip: AnimationClip;
  motion: GlbClipMotion;
  isBlockedChannel(targetObject: Object3D, linkedNodeIds: readonly string[], channel: GlbClipTrackChannel): boolean;
  isHandoffChannel(targetObject: Object3D, linkedNodeIds: readonly string[], channel: GlbClipTrackChannel): boolean;
  getExistingBase(linkedNodeIds: readonly string[]): {
    basePosition: Vector3;
    baseQuaternion: Quaternion;
    baseScale: Vector3;
  } | undefined;
}

const IDENTITY_QUATERNION = new Quaternion();
const TEMP_HANDOFF_QUAT = new Quaternion();

export function mapGlbTrackPropertyToChannel(propertyName: string): GlbClipTrackChannel {
  if (propertyName === "position") return "position";
  if (propertyName === "quaternion" || propertyName === "rotation") return "rotation";
  if (propertyName === "scale") return "scale";
  if (propertyName === "morphTargetInfluences") return "morph";
  return "other";
}

export function isGlbClipTransformChannel(channel: GlbClipTrackChannel): channel is GlbClipTransformChannel {
  return channel === "position" || channel === "rotation" || channel === "scale";
}

export function glbClipBindingKey(targetObject: Object3D, channel: GlbClipTrackChannel): string {
  return `${targetObject.uuid}\0${channel}`;
}

export function inspectGlbClipBindings(
  ownerRoot: Object3D,
  clip: AnimationClip,
  objects: ThreeObjectMap
): GlbClipBoundTrack[] {
  const bindings: GlbClipBoundTrack[] = [];
  for (const track of clip.tracks) {
    const parsed = PropertyBinding.parseTrackName(track.name);
    const resolved = parsed.nodeName
      ? (PropertyBinding.findNode(ownerRoot, parsed.nodeName) as Object3D | null)
      : ownerRoot;
    if (!resolved || !isObject3D(resolved)) continue;
    bindings.push({
      track,
      targetObject: resolved,
      channel: mapGlbTrackPropertyToChannel(parsed.propertyName),
      linkedNodeIds: objects.getLinkedNodeIds(resolved)
    });
  }
  return bindings;
}

export class NodeMotionGlbClipController {
  #objects: ThreeObjectMap;
  #originalStates = new Map<Object3D, SavedGlbClipObjectState>();
  #mixers = new Set<{ mixer: AnimationMixer; root: Object3D }>();

  constructor(objects: ThreeObjectMap) {
    this.#objects = objects;
  }

  getOriginalState(object: Object3D): SavedGlbClipObjectState | undefined {
    return this.#originalStates.get(object);
  }

  inspectBindings(ownerRoot: Object3D, clip: AnimationClip): GlbClipBoundTrack[] {
    return inspectGlbClipBindings(ownerRoot, clip, this.#objects);
  }

  beginTrack(options: BeginGlbClipTrackOptions): ActiveGlbClipTrack | null {
    const bindings = this.inspectBindings(options.ownerRoot, options.clip);
    const yieldedKeys = new Set<string>();
    for (const binding of bindings) {
      if (options.isBlockedChannel(binding.targetObject, binding.linkedNodeIds, binding.channel)) {
        yieldedKeys.add(glbClipBindingKey(binding.targetObject, binding.channel));
      }
    }

    const activeBindings = bindings.filter(
      (binding) => !yieldedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
    );
    if (bindings.length > 0 && activeBindings.length === 0) {
      return null;
    }

    for (const binding of activeBindings) {
      this.#captureOriginalState(binding.targetObject, options.getExistingBase(binding.linkedNodeIds));
    }

    const activeTracks = activeBindings.map((binding) => binding.track);
    const built = this.#createMixerAndAction(options.ownerRoot, options.clip, activeTracks);
    const handoffs = new Map<Object3D, GlbClipObjectHandoff>();

    const handoffTargets = activeBindings.filter(
      (binding) =>
        isGlbClipTransformChannel(binding.channel) &&
        options.isHandoffChannel(binding.targetObject, binding.linkedNodeIds, binding.channel)
    );

    if (built && handoffTargets.length > 0) {
      const liveSnapshots = captureLiveObjectStates(activeBindings);
      // Sample t=0 with a disposable scratch mixer so the real track mixer starts
      // with a clean PropertyMixer cache on its first frame.
      const scratch = createClipMixerAction(options.ownerRoot, options.clip, activeTracks);
      if (scratch) {
        scratch.action.time = 0;
        scratch.mixer.update(0);

        for (const binding of handoffTargets) {
          const live = liveSnapshots.get(binding.targetObject);
          if (!live) continue;
          const entry = handoffs.get(binding.targetObject) ?? {};
          let changed = false;
          if (binding.channel === "position" && !entry.position) {
            const offset = live.position.clone().sub(binding.targetObject.position);
            if (offset.lengthSq() > 1e-10) {
              entry.position = offset;
              changed = true;
            }
          } else if (binding.channel === "rotation" && !entry.rotation) {
            const delta = live.quaternion.clone().multiply(binding.targetObject.quaternion.clone().invert());
            if (delta.w < 0) {
              delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
            }
            if (Math.abs(delta.w) < 1 - 1e-7) {
              entry.rotation = delta;
              changed = true;
            }
          } else if (binding.channel === "scale" && !entry.scale) {
            const offset = live.scale.clone().sub(binding.targetObject.scale);
            if (offset.lengthSq() > 1e-10) {
              entry.scale = offset;
              changed = true;
            }
          }
          if (changed) {
            handoffs.set(binding.targetObject, entry);
          }
        }

        scratch.mixer.uncacheRoot(options.ownerRoot);
        restoreLiveObjectStates(liveSnapshots);
      }
    }

    return {
      nodeId: options.nodeId,
      motionIndex: options.motionIndex,
      ownerRoot: options.ownerRoot,
      clip: options.clip,
      motion: options.motion,
      bindings,
      yieldedKeys,
      mixer: built?.mixer ?? null,
      action: built?.action ?? null,
      handoffs,
      lastRawSamples: new Map()
    };
  }

  yieldChannels(
    track: ActiveGlbClipTrack,
    shouldYield: (binding: GlbClipBoundTrack) => boolean
  ): { yieldedAny: boolean; remaining: boolean } {
    let yieldedAny = false;
    for (const binding of track.bindings) {
      const key = glbClipBindingKey(binding.targetObject, binding.channel);
      if (track.yieldedKeys.has(key)) continue;
      if (!shouldYield(binding)) continue;
      track.yieldedKeys.add(key);
      const handoff = track.handoffs.get(binding.targetObject);
      if (handoff) {
        if (binding.channel === "position") delete handoff.position;
        if (binding.channel === "rotation") delete handoff.rotation;
        if (binding.channel === "scale") delete handoff.scale;
        if (!handoff.position && !handoff.rotation && !handoff.scale) {
          track.handoffs.delete(binding.targetObject);
          track.lastRawSamples.delete(binding.targetObject);
        }
      }
      yieldedAny = true;
    }

    const remainingBindings = track.bindings.filter(
      (binding) => !track.yieldedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
    );
    if (!yieldedAny) {
      return { yieldedAny: false, remaining: track.bindings.length === 0 || remainingBindings.length > 0 };
    }

    this.disposeTrack(track);
    if (remainingBindings.length === 0) {
      return { yieldedAny: true, remaining: false };
    }

    const rebuilt = this.#createMixerAndAction(
      track.ownerRoot,
      track.clip,
      remainingBindings.map((binding) => binding.track)
    );
    track.mixer = rebuilt?.mixer ?? null;
    track.action = rebuilt?.action ?? null;
    return { yieldedAny: true, remaining: true };
  }

  applyFrame(
    track: ActiveGlbClipTrack,
    elapsedMs: number
  ): { active: boolean; updatedObjects: Set<Object3D>; ownedBindings: GlbClipBoundTrack[] } {
    const playback = resolveNodeMotionPlayback(track.motion);
    const frame = evaluateGlbClipFrame(
      elapsedMs,
      track.clip.duration,
      track.motion.speed,
      playback,
      track.motion.repetitions
    );
    const updatedObjects = new Set<Object3D>();
    const ownedBindings = track.bindings.filter(
      (binding) => !track.yieldedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
    );

    if (frame.inDelay) {
      return { active: true, updatedObjects, ownedBindings };
    }

    if (frame.resetToBase) {
      for (const binding of ownedBindings) {
        const saved = this.#originalStates.get(binding.targetObject);
        if (!saved) continue;
        if (binding.channel === "position") {
          binding.targetObject.position.copy(saved.position);
        } else if (binding.channel === "rotation") {
          binding.targetObject.quaternion.copy(saved.quaternion);
        } else if (binding.channel === "scale") {
          binding.targetObject.scale.copy(saved.scale);
        } else if (binding.channel === "morph") {
          restoreMorphInfluences(binding.targetObject, saved.morphTargetInfluences);
        }
        updatedObjects.add(binding.targetObject);
      }
      return { active: false, updatedObjects, ownedBindings };
    }

    if (track.mixer && track.action) {
      // Restore any raw samples from the previous frame before mixer.update(0) so
      // PropertyMixer's unchanged-value optimization never leaves a stale handoff offset behind.
      for (const [object, raw] of track.lastRawSamples) {
        const handoff = track.handoffs.get(object);
        if (!handoff) continue;
        if (handoff.position) object.position.copy(raw.position);
        if (handoff.rotation) object.quaternion.copy(raw.quaternion);
        if (handoff.scale) object.scale.copy(raw.scale);
      }

      track.action.enabled = true;
      track.action.paused = false;
      track.action.setEffectiveWeight(1);
      track.action.time = frame.clipTimeSeconds;
      track.mixer.update(0);

      if (track.handoffs.size > 0 && frame.inFirstLeg && frame.handoffProgress < 1) {
        const remaining = 1 - frame.handoffProgress;
        for (const [object, handoff] of track.handoffs) {
          track.lastRawSamples.set(object, {
            position: object.position.clone(),
            quaternion: object.quaternion.clone(),
            scale: object.scale.clone()
          });
          if (handoff.position) {
            object.position.addScaledVector(handoff.position, remaining);
          }
          if (handoff.rotation) {
            TEMP_HANDOFF_QUAT.copy(IDENTITY_QUATERNION).slerp(handoff.rotation, remaining);
            object.quaternion.premultiply(TEMP_HANDOFF_QUAT);
          }
          if (handoff.scale) {
            object.scale.addScaledVector(handoff.scale, remaining);
          }
        }
      } else {
        track.lastRawSamples.clear();
      }

      for (const binding of ownedBindings) {
        updatedObjects.add(binding.targetObject);
      }
    }

    return { active: frame.active, updatedObjects, ownedBindings };
  }

  restoreTrackTargets(track: ActiveGlbClipTrack): Set<Object3D> {
    const updatedObjects = new Set<Object3D>();
    for (const binding of track.bindings) {
      if (track.yieldedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))) continue;
      const saved = this.#originalStates.get(binding.targetObject);
      if (!saved) continue;
      if (binding.channel === "position") {
        binding.targetObject.position.copy(saved.position);
      } else if (binding.channel === "rotation") {
        binding.targetObject.quaternion.copy(saved.quaternion);
      } else if (binding.channel === "scale") {
        binding.targetObject.scale.copy(saved.scale);
      } else if (binding.channel === "morph") {
        restoreMorphInfluences(binding.targetObject, saved.morphTargetInfluences);
      }
      updatedObjects.add(binding.targetObject);
    }
    return updatedObjects;
  }

  disposeTrack(track: ActiveGlbClipTrack): void {
    if (!track.mixer) return;
    // Three.js uncacheRoot restores each PropertyMixer's original state; snapshot
    // and re-apply the live pose so yielding/evicting a clip preserves handoff continuity.
    const liveSnapshots = captureLiveObjectStates(track.bindings);
    track.mixer.uncacheRoot(track.ownerRoot);
    restoreLiveObjectStates(liveSnapshots);
    for (const entry of this.#mixers) {
      if (entry.mixer === track.mixer) {
        this.#mixers.delete(entry);
        break;
      }
    }
    track.mixer = null;
    track.action = null;
  }

  restoreAll(): void {
    for (const entry of this.#mixers) {
      entry.mixer.uncacheRoot(entry.root);
    }
    this.#mixers.clear();

    for (const saved of this.#originalStates.values()) {
      saved.object.position.copy(saved.position);
      saved.object.quaternion.copy(saved.quaternion);
      saved.object.scale.copy(saved.scale);
      restoreMorphInfluences(saved.object, saved.morphTargetInfluences);
      saved.object.updateMatrix();
      saved.object.updateWorldMatrix(true, true);
    }
    this.#originalStates.clear();
  }

  #captureOriginalState(
    object: Object3D,
    existingBase?: { basePosition: Vector3; baseQuaternion: Quaternion; baseScale: Vector3 }
  ): SavedGlbClipObjectState {
    const existing = this.#originalStates.get(object);
    if (existing) return existing;
    const saved: SavedGlbClipObjectState = {
      object,
      position: (existingBase?.basePosition ?? object.position).clone(),
      quaternion: (existingBase?.baseQuaternion ?? object.quaternion).clone(),
      scale: (existingBase?.baseScale ?? object.scale).clone(),
      morphTargetInfluences: readMorphInfluences(object)
    };
    this.#originalStates.set(object, saved);
    return saved;
  }

  #createMixerAndAction(
    ownerRoot: Object3D,
    clip: AnimationClip,
    tracks: KeyframeTrack[]
  ): { mixer: AnimationMixer; action: AnimationAction } | null {
    const created = createClipMixerAction(ownerRoot, clip, tracks);
    if (!created) return null;
    this.#mixers.add({ mixer: created.mixer, root: ownerRoot });
    return created;
  }
}

function createClipMixerAction(
  ownerRoot: Object3D,
  clip: AnimationClip,
  tracks: KeyframeTrack[]
): { mixer: AnimationMixer; action: AnimationAction } | null {
  if (tracks.length === 0) return null;
  const filteredClip = new AnimationClip(clip.name, clip.duration, tracks);
  const mixer = new AnimationMixer(ownerRoot);
  const action = mixer.clipAction(filteredClip);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  return { mixer, action };
}

function captureLiveObjectStates(bindings: readonly GlbClipBoundTrack[]): Map<Object3D, SavedGlbClipObjectState> {
  const snapshots = new Map<Object3D, SavedGlbClipObjectState>();
  for (const binding of bindings) {
    if (!snapshots.has(binding.targetObject)) {
      snapshots.set(binding.targetObject, {
        object: binding.targetObject,
        position: binding.targetObject.position.clone(),
        quaternion: binding.targetObject.quaternion.clone(),
        scale: binding.targetObject.scale.clone(),
        morphTargetInfluences: readMorphInfluences(binding.targetObject)
      });
    }
  }
  return snapshots;
}

function restoreLiveObjectStates(snapshots: ReadonlyMap<Object3D, SavedGlbClipObjectState>): void {
  for (const [object, live] of snapshots) {
    object.position.copy(live.position);
    object.quaternion.copy(live.quaternion);
    object.scale.copy(live.scale);
    restoreMorphInfluences(object, live.morphTargetInfluences);
  }
}

function isObject3D(value: unknown): value is Object3D {
  return Boolean(value && typeof value === "object" && "isObject3D" in value && (value as Object3D).isObject3D);
}

function readMorphInfluences(object: Object3D): number[] | null {
  const influences = (object as Mesh).morphTargetInfluences;
  return Array.isArray(influences) ? [...influences] : null;
}

function restoreMorphInfluences(object: Object3D, saved: number[] | null): void {
  if (!saved) return;
  const target = (object as Mesh).morphTargetInfluences;
  if (!Array.isArray(target)) return;
  for (let index = 0; index < Math.min(target.length, saved.length); index += 1) {
    target[index] = saved[index]!;
  }
}
