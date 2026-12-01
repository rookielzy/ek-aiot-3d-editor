import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  NormalBlending,
  Object3D,
  Points,
  Scene,
  ShaderMaterial,
  Vector3
} from "three";
import type { NodeMotionParticlePreset, ParticleMotion } from "../snapshot/node-motion";
import { collectOwnedNodeMeshes, computeOwnedLocalBounds, isHierarchyVisible } from "./node-motion-overlay";
import type { ThreeObjectMap } from "./three-object-map";

const PARTICLE_VERTEX_SHADER = /* glsl */ `
attribute float aAlpha;
attribute float aSize;
uniform float uPointScale;
varying float vAlpha;

void main() {
  vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (aAlpha <= 0.001) {
    gl_PointSize = 0.0;
  } else {
    gl_PointSize = clamp(aSize * (uPointScale / max(-mvPosition.z, 0.1)), 2.0, 96.0);
  }
}
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uSoftness;
varying float vAlpha;

void main() {
  if (vAlpha <= 0.001) discard;
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist = length(centered) * 2.0;
  if (dist > 1.0) discard;
  float edge = 1.0 - smoothstep(max(0.0, 1.0 - uSoftness), 1.0, dist);
  float alpha = edge * vAlpha;
  if (alpha <= 0.001) discard;
  gl_FragColor = vec4(uColor, alpha);
}
`;

interface ParticlePresetProfile {
  readonly baseSize: number;
  readonly endSizeScale: number;
  readonly maxAlpha: number;
  readonly softness: number;
  readonly spreadRadians: number;
  readonly gravityY: number;
  readonly buoyancyFactor: number;
}

const PARTICLE_PRESET_PROFILES: Record<NodeMotionParticlePreset, ParticlePresetProfile> = {
  steam: {
    baseSize: 0.24,
    endSizeScale: 2.2,
    maxAlpha: 0.65,
    softness: 0.55,
    spreadRadians: 0.18,
    gravityY: 0,
    buoyancyFactor: 0.08
  },
  droplets: {
    baseSize: 0.11,
    endSizeScale: 0.85,
    maxAlpha: 0.9,
    softness: 0.12,
    spreadRadians: 0.08,
    gravityY: -0.45,
    buoyancyFactor: 0
  },
  smoke: {
    baseSize: 0.3,
    endSizeScale: 2.6,
    maxAlpha: 0.72,
    softness: 0.6,
    spreadRadians: 0.24,
    gravityY: 0,
    buoyancyFactor: 0.04
  }
};

interface ParticleSlot {
  alive: boolean;
  age: number;
  lifetime: number;
  posX: number;
  posY: number;
  posZ: number;
  velX: number;
  velY: number;
  velZ: number;
  sizeFactor: number;
}

export interface BeginParticleTrackOptions {
  /** When true (edit preview of explicit stop action), pre-populates live particles and stops emission so dissipation is visible. */
  startPrewarmed?: boolean;
}

export interface ActiveParticleTrack {
  readonly nodeId: string;
  readonly motionIndex: number;
  readonly root: Object3D;
  readonly motion: ParticleMotion;
  readonly profile: ParticlePresetProfile;
  readonly localOrigin: Vector3;
  readonly localDirection: Vector3;
  readonly points: Points;
  readonly geometry: BufferGeometry;
  readonly material: ShaderMaterial;
  readonly positions: Float32Array;
  readonly alphas: Float32Array;
  readonly sizes: Float32Array;
  readonly slots: ParticleSlot[];
  rngState: number;
  emitting: boolean;
  initialized: boolean;
  spawnAccumulator: number;
  aliveCount: number;
}

const TEMP_LOCAL_POS = new Vector3();
const TEMP_WORLD_POS = new Vector3();
const TEMP_WORLD_DIR = new Vector3();
const TEMP_TANGENT_A = new Vector3();
const TEMP_TANGENT_B = new Vector3();
const TEMP_VEL = new Vector3();

/**
 * Manages runtime-only Three.js Points particle emitters (steam, droplets, smoke)
 * without mutating authored scene nodes, materials, or durable snapshots.
 */
export class NodeMotionParticleController {
  readonly #scene: Scene;
  readonly #objects: ThreeObjectMap;
  readonly #container: Group;
  readonly #tracks = new Set<ActiveParticleTrack>();

  constructor(scene: Scene, objects: ThreeObjectMap) {
    this.#scene = scene;
    this.#objects = objects;
    this.#container = new Group();
    this.#container.name = "runtime-particle-effects";
    this.#container.userData.runtimeOnly = true;
  }

  beginTrack(
    nodeId: string,
    motionIndex: number,
    root: Object3D,
    motion: ParticleMotion,
    options?: BeginParticleTrackOptions
  ): ActiveParticleTrack {
    const profile = PARTICLE_PRESET_PROFILES[motion.preset];
    const sourceMeshes = collectOwnedNodeMeshes(nodeId, root, this.#objects);
    const localOrigin = new Vector3(0, 0, 0);
    if (sourceMeshes.length > 0) {
      const localBox = computeOwnedLocalBounds(root, sourceMeshes);
      if (!localBox.isEmpty()) {
        localBox.getCenter(localOrigin);
      }
    }

    const localDirection = new Vector3(
      motion.direction[0],
      motion.direction[1],
      motion.direction[2]
    );
    if (localDirection.lengthSq() <= 1e-12) {
      localDirection.set(0, 1, 0);
    } else {
      localDirection.normalize();
    }

    const count = Math.max(1, Math.floor(motion.count));
    const positions = new Float32Array(count * 3);
    const alphas = new Float32Array(count);
    const sizes = new Float32Array(count);

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("aAlpha", new BufferAttribute(alphas, 1));
    geometry.setAttribute("aSize", new BufferAttribute(sizes, 1));

    const material = new ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: new Color(motion.color) },
        uSoftness: { value: profile.softness },
        uPointScale: { value: 300 }
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: NormalBlending
    });

    const points = new Points(geometry, material);
    points.name = `particle:${nodeId}:${motionIndex}`;
    points.frustumCulled = false;
    points.renderOrder = 3;
    points.raycast = () => {};

    const startPrewarmed = Boolean(options?.startPrewarmed);
    const emitting = !startPrewarmed;
    points.userData = {
      runtimeOnly: true,
      runtimeMotionEffect: "particle",
      nodeId,
      motionIndex,
      preset: motion.preset,
      emitting,
      aliveCount: 0,
      count
    };

    const slots: ParticleSlot[] = Array.from({ length: count }, () => ({
      alive: false,
      age: 0,
      lifetime: motion.lifetimeSeconds,
      posX: 0,
      posY: 0,
      posZ: 0,
      velX: 0,
      velY: 0,
      velZ: 0,
      sizeFactor: 1
    }));

    const track: ActiveParticleTrack = {
      nodeId,
      motionIndex,
      root,
      motion,
      profile,
      localOrigin,
      localDirection,
      points,
      geometry,
      material,
      positions,
      alphas,
      sizes,
      slots,
      rngState: hashSeed(`${nodeId}:${motionIndex}:${motion.preset}:${count}:${motion.emissionRange}:${motion.speed}`),
      emitting,
      initialized: false,
      spawnAccumulator: 0,
      aliveCount: 0
    };

    if (startPrewarmed) {
      this.#prewarmTrack(track);
    }

    if (!this.#container.parent) {
      this.#scene.add(this.#container);
    }
    this.#container.add(points);
    this.#tracks.add(track);
    return track;
  }

  setEmitting(track: ActiveParticleTrack, emitting: boolean): void {
    track.emitting = emitting;
    track.points.userData.emitting = emitting;
    if (emitting) {
      track.spawnAccumulator = 0;
      if (track.aliveCount === 0) {
        track.initialized = false;
      }
    }
  }

  setTrackElapsedSeconds(track: ActiveParticleTrack, elapsedSeconds: number, emitting = true): boolean {
    const safeElapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 0;
    const count = track.slots.length;
    track.rngState = hashSeed(
      `${track.nodeId}:${track.motionIndex}:${track.motion.preset}:${count}:${track.motion.emissionRange}:${track.motion.speed}`
    );
    track.initialized = false;
    track.spawnAccumulator = 0;
    track.aliveCount = 0;
    track.emitting = emitting;
    track.points.userData.emitting = emitting;
    for (const slot of track.slots) {
      slot.alive = false;
      slot.age = 0;
    }
    const simWindow = Math.min(safeElapsed, Math.max(track.motion.lifetimeSeconds * 2, 0.25));
    const stepSeconds = 0.05;
    let remaining = simWindow;
    let active = this.applyTrack(track, 0);
    while (remaining > 1e-6) {
      const dt = Math.min(stepSeconds, remaining);
      active = this.applyTrack(track, dt);
      remaining -= dt;
    }
    return active;
  }

  applyTrack(track: ActiveParticleTrack, dtSeconds: number): boolean {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
    const accelY = track.profile.gravityY + track.profile.buoyancyFactor * track.motion.speed;

    track.root.updateWorldMatrix(true, true);
    computeWorldEmissionBasis(track.root, track.localDirection, TEMP_WORLD_DIR, TEMP_TANGENT_A, TEMP_TANGENT_B);

    // 1. Advance existing particles and expire those past lifetime
    for (const slot of track.slots) {
      if (!slot.alive) continue;
      slot.age += dt;
      if (slot.age >= slot.lifetime) {
        slot.alive = false;
        continue;
      }
      if (dt > 0) {
        slot.posX += slot.velX * dt;
        slot.posY += slot.velY * dt + 0.5 * accelY * dt * dt;
        slot.posZ += slot.velZ * dt;
        slot.velY += accelY * dt;
      }
    }

    // 2. Spawn new particles when emitting
    if (track.emitting) {
      if (!track.initialized) {
        track.initialized = true;
        const burst = Math.max(1, Math.min(track.slots.length, Math.ceil(track.slots.length * 0.25)));
        for (let spawned = 0; spawned < burst; spawned += 1) {
          const slot = findDeadSlot(track.slots);
          if (!slot) break;
          spawnParticleSlot(track, slot, 0, accelY);
        }
      } else if (dt > 0) {
        const rate = track.slots.length / track.motion.lifetimeSeconds;
        track.spawnAccumulator += rate * dt;
        const requested = Math.floor(track.spawnAccumulator);
        if (requested > 0) {
          track.spawnAccumulator -= requested;
          const toSpawn = Math.min(requested, track.slots.length);
          for (let index = 0; index < toSpawn; index += 1) {
            const slot = findDeadSlot(track.slots);
            if (!slot) break;
            const ageOffset = toSpawn > 1
              ? (index / toSpawn) * Math.min(dt, track.motion.lifetimeSeconds * 0.9)
              : 0;
            spawnParticleSlot(track, slot, ageOffset, accelY);
          }
        }
      }
    }

    // 3. Upload GPU attributes and sync visibility/metadata
    const aliveCount = syncTrackBuffers(track);
    track.aliveCount = aliveCount;
    track.points.visible = isHierarchyVisible(track.root);
    track.points.userData.emitting = track.emitting;
    track.points.userData.aliveCount = aliveCount;

    return track.emitting || aliveCount > 0;
  }

  disposeTrack(track: ActiveParticleTrack): void {
    if (!this.#tracks.delete(track)) return;
    track.points.removeFromParent();
    track.geometry.dispose();
    track.material.dispose();
    if (this.#tracks.size === 0) {
      this.#container.removeFromParent();
    }
  }

  restoreAll(): void {
    for (const track of [...this.#tracks]) {
      this.disposeTrack(track);
    }
    this.#container.removeFromParent();
  }

  dispose(): void {
    this.restoreAll();
  }

  #prewarmTrack(track: ActiveParticleTrack): void {
    const accelY = track.profile.gravityY + track.profile.buoyancyFactor * track.motion.speed;
    track.root.updateWorldMatrix(true, true);
    computeWorldEmissionBasis(track.root, track.localDirection, TEMP_WORLD_DIR, TEMP_TANGENT_A, TEMP_TANGENT_B);
    const total = track.slots.length;
    for (let index = 0; index < total; index += 1) {
      const slot = track.slots[index]!;
      const initialAge = (0.08 + (index / Math.max(1, total)) * 0.72) * track.motion.lifetimeSeconds;
      spawnParticleSlot(track, slot, initialAge, accelY);
    }
    track.initialized = true;
    track.aliveCount = syncTrackBuffers(track);
    track.points.userData.aliveCount = track.aliveCount;
  }
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

function nextRandom(track: ActiveParticleTrack): number {
  let state = (track.rngState + 0x6d2b79f5) | 0;
  track.rngState = state;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function findDeadSlot(slots: readonly ParticleSlot[]): ParticleSlot | null {
  for (const slot of slots) {
    if (!slot.alive) return slot;
  }
  return null;
}

function computeWorldEmissionBasis(
  root: Object3D,
  localDirection: Vector3,
  outDir: Vector3,
  outTangentA: Vector3,
  outTangentB: Vector3
): void {
  outDir.copy(localDirection).transformDirection(root.matrixWorld);
  if (outDir.lengthSq() <= 1e-12) {
    outDir.set(0, 1, 0);
  } else {
    outDir.normalize();
  }
  if (Math.abs(outDir.y) < 0.9) {
    outTangentA.set(0, 1, 0).cross(outDir).normalize();
  } else {
    outTangentA.set(1, 0, 0).cross(outDir).normalize();
  }
  outTangentB.copy(outDir).cross(outTangentA).normalize();
}

function spawnParticleSlot(
  track: ActiveParticleTrack,
  slot: ParticleSlot,
  ageOffset: number,
  accelY: number
): void {
  const range = track.motion.emissionRange;
  if (range > 0) {
    // Uniform point inside sphere of radius `range`
    const u = nextRandom(track);
    const v = nextRandom(track);
    const w = nextRandom(track);
    const theta = u * Math.PI * 2;
    const cosPhi = 2 * v - 1;
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const r = range * Math.cbrt(w);
    TEMP_LOCAL_POS.set(
      track.localOrigin.x + r * sinPhi * Math.cos(theta),
      track.localOrigin.y + r * cosPhi,
      track.localOrigin.z + r * sinPhi * Math.sin(theta)
    );
  } else {
    TEMP_LOCAL_POS.copy(track.localOrigin);
  }
  TEMP_WORLD_POS.copy(TEMP_LOCAL_POS).applyMatrix4(track.root.matrixWorld);

  const speed = track.motion.speed;
  if (speed > 0) {
    const spreadAngle = track.profile.spreadRadians * Math.sqrt(nextRandom(track));
    const spreadPhi = nextRandom(track) * Math.PI * 2;
    const sinSpread = Math.sin(spreadAngle);
    const cosSpread = Math.cos(spreadAngle);
    TEMP_VEL
      .copy(TEMP_WORLD_DIR)
      .multiplyScalar(cosSpread)
      .addScaledVector(TEMP_TANGENT_A, sinSpread * Math.cos(spreadPhi))
      .addScaledVector(TEMP_TANGENT_B, sinSpread * Math.sin(spreadPhi))
      .normalize()
      .multiplyScalar(speed * (0.85 + 0.3 * nextRandom(track)));
  } else {
    TEMP_VEL.set(0, 0, 0);
  }

  const lifetime = track.motion.lifetimeSeconds * (0.85 + 0.15 * nextRandom(track));
  const clampedAge = Math.max(0, ageOffset);
  if (clampedAge >= lifetime) {
    slot.alive = false;
    return;
  }

  slot.alive = true;
  slot.age = clampedAge;
  slot.lifetime = lifetime;
  slot.sizeFactor = 0.8 + 0.4 * nextRandom(track);
  slot.posX = TEMP_WORLD_POS.x + TEMP_VEL.x * clampedAge;
  slot.posY = TEMP_WORLD_POS.y + TEMP_VEL.y * clampedAge + 0.5 * accelY * clampedAge * clampedAge;
  slot.posZ = TEMP_WORLD_POS.z + TEMP_VEL.z * clampedAge;
  slot.velX = TEMP_VEL.x;
  slot.velY = TEMP_VEL.y + accelY * clampedAge;
  slot.velZ = TEMP_VEL.z;
}

function syncTrackBuffers(track: ActiveParticleTrack): number {
  const { slots, positions, alphas, sizes, profile } = track;
  let aliveCount = 0;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]!;
    const offset = i * 3;
    if (!slot.alive) {
      alphas[i] = 0;
      sizes[i] = 0;
      continue;
    }
    aliveCount += 1;
    positions[offset] = slot.posX;
    positions[offset + 1] = slot.posY;
    positions[offset + 2] = slot.posZ;

    const u = Math.min(Math.max(slot.age / slot.lifetime, 0), 1);
    const fadeIn = Math.min(1, u / 0.15);
    const fadeOut = Math.pow(1 - Math.max(0, (u - 0.15) / 0.85), 1.4);
    alphas[i] = Math.max(0.01, fadeIn * fadeOut * profile.maxAlpha);
    sizes[i] = profile.baseSize * slot.sizeFactor * (1 + (profile.endSizeScale - 1) * u);
  }

  track.geometry.getAttribute("position").needsUpdate = true;
  track.geometry.getAttribute("aAlpha").needsUpdate = true;
  track.geometry.getAttribute("aSize").needsUpdate = true;
  return aliveCount;
}
