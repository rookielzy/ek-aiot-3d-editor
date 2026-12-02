import {
  Color,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  Object3D,
  RepeatWrapping,
  Scene,
  ShaderMaterial
} from "three";
import {
  evaluateUvMotionPhaseDelta,
  resolveNodeMotionUvTextureSlot,
  resolveNodeUvMaterialSlot,
  wrapUvMotionPhase,
  type NodeMotionUvAxis,
  type NodeMotionUvDirection,
  type NodeMotionUvPreset,
  type NodeMotionUvTextureSlot,
  type UvMotion
} from "../snapshot/node-motion";
import type { SceneSnapshot } from "../snapshot/types";
import type { FlowIndicatorLiveOverrides } from "./node-motion-flow";
import { resolveMaterialSlotTarget } from "./material-slot-resolver";
import {
  getMaterialTextureSlot,
  NodeMotionMaterialController,
  type ClonedMaterialTextureBinding
} from "./node-motion-material";
import { collectOwnedNodeMeshes, isHierarchyVisible } from "./node-motion-overlay";
import type { ThreeObjectMap } from "./three-object-map";

const UV_MOTION_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const UV_MOTION_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uPhase;
uniform float uRepeatAlong;
uniform float uRepeatAcross;
uniform float uFlowDir;
uniform int uAxisMode;
uniform int uPreset;
varying vec2 vUv;

void main() {
  const float TWO_PI = 6.28318530718;
  float flowCoord = uAxisMode == 0 ? vUv.x : vUv.y;
  float crossCoord = uAxisMode == 0 ? vUv.y : vUv.x;
  float directedFlow = uFlowDir * flowCoord;
  float directedPhase = uFlowDir * uPhase;
  float flowTiled = directedFlow * uRepeatAlong - directedPhase;
  float cellAlong = fract(flowTiled);
  float crossTiled = crossCoord * uRepeatAcross;
  float cellAcross = fract(crossTiled);
  float c = abs(cellAcross * 2.0 - 1.0);

  float patternMask = 0.0;
  float highlightMix = 0.0;

  if (uPreset == 0) {
    // Water ripples: directional wave crests bowing forward along flow axis with transparent gaps.
    float rippleShift = 0.10 * cos(crossTiled * TWO_PI);
    float w1 = fract(flowTiled + rippleShift);
    float crest1 = smoothstep(0.32, 0.68, w1) * (1.0 - smoothstep(0.68, 0.80, w1));
    float w2 = fract(flowTiled + 0.5 - rippleShift);
    float crest2 = smoothstep(0.38, 0.68, w2) * (1.0 - smoothstep(0.68, 0.78, w2)) * 0.75;
    float combined = clamp(max(crest1, crest2), 0.0, 1.0);
    patternMask = combined;
    highlightMix = combined * combined * combined * 0.45;
  } else if (uPreset == 1) {
    // Flow arrows: crisp chevrons aligned to the selected UV flow axis and direction with transparent gaps.
    float chevronCenter = 0.76 - 0.42 * c;
    float dist = abs(cellAlong - chevronCenter);
    float halfWidth = 0.13;
    float aa = 0.035;
    float chevronMask = (1.0 - smoothstep(halfWidth - aa, halfWidth + aa, dist))
      * (1.0 - smoothstep(0.82, 0.94, c));
    float core = 1.0 - smoothstep(0.0, halfWidth * 0.6, dist);
    patternMask = chevronMask;
    highlightMix = core * chevronMask * 0.25;
  } else {
    // Glowing stripes: directional luminous dashes with bright leading head and transparent gaps.
    float laneMask = 1.0 - smoothstep(0.34, 0.52, c);
    float head = smoothstep(0.18, 0.74, cellAlong) * (1.0 - smoothstep(0.74, 0.84, cellAlong));
    float core = (1.0 - smoothstep(0.0, 0.28, c))
      * smoothstep(0.56, 0.76, cellAlong)
      * (1.0 - smoothstep(0.76, 0.84, cellAlong));
    patternMask = head * laneMask;
    highlightMix = core * 0.55;
  }

  float alpha = clamp(patternMask * uOpacity, 0.0, 1.0);
  if (alpha <= 0.004) discard;
  vec3 color = mix(uColor, vec3(1.0), highlightMix);
  gl_FragColor = vec4(color, alpha);
}
`;

export type UvMotionTargetStatus = "ready" | "no-mesh" | "missing-uv" | "missing-texture" | "material-slot-unresolved";

export interface UvMotionMeshTarget {
  readonly mesh: Mesh;
  readonly materialIndex?: number;
}

export interface UvMotionTargetInspection {
  readonly status: UvMotionTargetStatus;
  readonly targets: readonly UvMotionMeshTarget[];
}

export type UvMotionLiveOverrides = FlowIndicatorLiveOverrides;

export function normalizeUvMotionLiveOverrides(
  overrides: UvMotionLiveOverrides | undefined
): { speed: number | null; color: string | null } {
  return {
    speed: normalizeOverrideSpeed(overrides?.speed),
    color: normalizeOverrideColor(overrides?.color)
  };
}

export function canUvMotionHandoffPhase(existing: UvMotion, next: UvMotion): boolean {
  return (
    existing.source === "texture" &&
    next.source === "texture" &&
    resolveNodeMotionUvTextureSlot(existing) === resolveNodeMotionUvTextureSlot(next) &&
    existing.axis === next.axis
  );
}

function normalizeOverrideSpeed(speed: number | null | undefined): number | null {
  return typeof speed === "number" && Number.isFinite(speed) ? speed : null;
}

function normalizeOverrideColor(color: string | null | undefined): string | null {
  return typeof color === "string" && color.length > 0 ? color : null;
}

export interface ActivePresetUvMotionTrack {
  readonly source: "preset";
  readonly nodeId: string;
  readonly motionIndex: number;
  readonly root: Object3D;
  readonly motion: UvMotion;
  readonly group: Group;
  readonly material: ShaderMaterial;
  readonly hiddenMaterial?: Material;
  readonly overlays: readonly { source: Mesh; overlay: Mesh }[];
  phase: number;
  overrideSpeed: number | null;
  overrideColor: string | null;
  effectiveSpeed: number;
  effectiveColor: string;
  flowDir: number;
}

export interface ActiveTextureUvMotionTrack {
  readonly source: "texture";
  readonly nodeId: string;
  readonly motionIndex: number;
  readonly root: Object3D;
  readonly motion: UvMotion;
  readonly textureSlot: NodeMotionUvTextureSlot;
  snapshot: SceneSnapshot | null;
  bindings: ClonedMaterialTextureBinding[];
  phase: number;
  paused: boolean;
  overrideSpeed: number | null;
  effectiveSpeed: number;
}

export type ActiveUvMotionTrack = ActivePresetUvMotionTrack | ActiveTextureUvMotionTrack;

function uvPresetIndex(preset: NodeMotionUvPreset): number {
  if (preset === "water") return 0;
  if (preset === "arrows") return 1;
  return 2;
}

function uvAxisIndex(axis: NodeMotionUvAxis): number {
  return axis === "u" ? 0 : 1;
}

function resolveUvFlowDirection(
  speed: number,
  direction: NodeMotionUvDirection,
  currentFlowDir?: number
): number {
  const baseSign = direction === "reverse" ? -1 : 1;
  if (speed < 0) return -baseSign;
  if (speed > 0) return baseSign;
  return currentFlowDir ?? baseSign;
}

function meshHasVertexUvs(mesh: Mesh): boolean {
  const uv = mesh.geometry.getAttribute("uv");
  return Boolean(uv && uv.itemSize >= 2 && uv.count > 0);
}

function configureTextureTrackBindings(track: ActiveTextureUvMotionTrack): void {
  const along = track.motion.repeatAlong;
  const across = track.motion.repeatAcross;
  const repeatScaleX = track.motion.axis === "u" ? along : across;
  const repeatScaleY = track.motion.axis === "u" ? across : along;
  for (const binding of track.bindings) {
    const tex = binding.texture;
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
    tex.repeat.set(
      binding.baseRepeat.x * repeatScaleX,
      binding.baseRepeat.y * repeatScaleY
    );
  }
  applyTextureTrackOffset(track);
}

function applyTextureTrackOffset(track: ActiveTextureUvMotionTrack): void {
  // Three.js evaluates sampledUv = repeat * uv + offset, so shifting the texture visually
  // along +U/+V ("forward") requires subtracting phase from offset, matching preset shaders.
  for (const binding of track.bindings) {
    const tex = binding.texture;
    if (track.motion.axis === "u") {
      tex.offset.set(
        wrapUvMotionPhase(binding.baseOffset.x - track.phase),
        binding.baseOffset.y
      );
    } else {
      tex.offset.set(
        binding.baseOffset.x,
        wrapUvMotionPhase(binding.baseOffset.y - track.phase)
      );
    }
    tex.updateMatrix();
  }
}

/**
 * Manages runtime-only surface overlay meshes for built-in preset UV motions
 * and isolated cloned-material/texture transforms for node-texture UV scrolling
 * without mutating authored mesh materials, shared textures, or durable snapshots.
 */
export class NodeMotionUvController {
  readonly #scene: Scene;
  readonly #objects: ThreeObjectMap;
  readonly #materials: NodeMotionMaterialController;
  readonly #container: Group;
  readonly #tracks = new Set<ActiveUvMotionTrack>();

  constructor(scene: Scene, objects: ThreeObjectMap, materials: NodeMotionMaterialController) {
    this.#scene = scene;
    this.#objects = objects;
    this.#materials = materials;
    this.#container = new Group();
    this.#container.name = "runtime-uv-motion-effects";
    this.#container.userData.runtimeOnly = true;
  }

  inspectTarget(
    nodeId: string,
    root: Object3D,
    motion?: Pick<UvMotion, "source" | "textureSlot" | "materialSlotKey">,
    snapshot?: SceneSnapshot | null
  ): UvMotionTargetInspection {
    const ownedMeshes = collectOwnedNodeMeshes(nodeId, root, this.#objects);
    let candidateTargets: UvMotionMeshTarget[];
    if (motion?.materialSlotKey) {
      if (!snapshot) {
        return { status: "material-slot-unresolved", targets: [] };
      }
      const slotOption = resolveNodeUvMaterialSlot(snapshot, nodeId, motion.materialSlotKey);
      if (!slotOption) {
        return { status: "material-slot-unresolved", targets: [] };
      }
      const runtimeTargets = [...this.#objects.targetEntries()].map(([, entry]) => entry);
      const resolution = resolveMaterialSlotTarget(
        snapshot,
        { kind: "material-slot", objectId: slotOption.ownerObjectId, slotId: motion.materialSlotKey },
        runtimeTargets
      );
      if (resolution.status !== "resolved" || !ownedMeshes.includes(resolution.mesh)) {
        return { status: "material-slot-unresolved", targets: [] };
      }
      candidateTargets = [{
        mesh: resolution.mesh,
        ...(resolution.materialIndex !== undefined ? { materialIndex: resolution.materialIndex } : {})
      }];
    } else {
      if (ownedMeshes.length === 0) {
        return { status: "no-mesh", targets: [] };
      }
      candidateTargets = ownedMeshes.map((mesh) => ({ mesh }));
    }

    const uvTargets = candidateTargets.filter((target) => meshHasVertexUvs(target.mesh));
    if (uvTargets.length === 0) {
      return { status: "missing-uv", targets: [] };
    }
    if (motion?.source === "texture") {
      const textureSlot = resolveNodeMotionUvTextureSlot(motion);
      const texturedTargets = uvTargets.filter((target) => {
        const authoredMaterials = this.#materials.readAuthoredMaterials(target.mesh);
        return target.materialIndex !== undefined
          ? Boolean(authoredMaterials[target.materialIndex] && getMaterialTextureSlot(authoredMaterials[target.materialIndex]!, textureSlot) !== null)
          : authoredMaterials.some((material) => getMaterialTextureSlot(material, textureSlot) !== null);
      });
      if (texturedTargets.length === 0) {
        return { status: "missing-texture", targets: [] };
      }
      return { status: "ready", targets: texturedTargets };
    }
    return { status: "ready", targets: uvTargets };
  }

  beginTrack(
    nodeId: string,
    motionIndex: number,
    root: Object3D,
    motion: UvMotion,
    options?: {
      initialPhase?: number;
      snapshot?: SceneSnapshot | null;
      overrides?: UvMotionLiveOverrides;
    }
  ): ActiveUvMotionTrack | null {
    const snapshot = options?.snapshot ?? null;
    const inspection = this.inspectTarget(nodeId, root, motion, snapshot);
    if (inspection.status !== "ready" || inspection.targets.length === 0) return null;

    const overrideSpeed = normalizeOverrideSpeed(options?.overrides?.speed);
    const effectiveSpeed = overrideSpeed ?? motion.speed;

    if (motion.source === "texture") {
      const textureSlot = resolveNodeMotionUvTextureSlot(motion);
      const bindings = this.#acquireTextureBindings(inspection.targets, textureSlot);
      if (bindings.length === 0) return null;
      const track: ActiveTextureUvMotionTrack = {
        source: "texture",
        nodeId,
        motionIndex,
        root,
        motion,
        textureSlot,
        snapshot,
        bindings,
        phase: wrapUvMotionPhase(options?.initialPhase ?? 0),
        paused: false,
        overrideSpeed,
        effectiveSpeed
      };
      configureTextureTrackBindings(track);
      this.#tracks.add(track);
      return track;
    }

    const overrideColor = normalizeOverrideColor(options?.overrides?.color);
    const effectiveColor = overrideColor ?? motion.color;
    const flowDir = resolveUvFlowDirection(effectiveSpeed, motion.direction);
    const initialPhase = wrapUvMotionPhase(options?.initialPhase ?? 0);

    const material = new ShaderMaterial({
      vertexShader: UV_MOTION_VERTEX_SHADER,
      fragmentShader: UV_MOTION_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: new Color(effectiveColor) },
        uOpacity: { value: motion.opacity },
        uPhase: { value: initialPhase },
        uRepeatAlong: { value: motion.repeatAlong },
        uRepeatAcross: { value: motion.repeatAcross },
        uFlowDir: { value: flowDir },
        uAxisMode: { value: uvAxisIndex(motion.axis) },
        uPreset: { value: uvPresetIndex(motion.preset) }
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: NormalBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: DoubleSide
    });

    const overlayUserData = {
      runtimeOnly: true,
      runtimeMotionEffect: "uv-motion",
      nodeId,
      motionIndex,
      source: motion.source,
      preset: motion.preset,
      axis: motion.axis,
      direction: motion.direction,
      ...(motion.materialSlotKey ? { materialSlotKey: motion.materialSlotKey } : {})
    };

    const group = new Group();
    group.name = `uv-motion:${nodeId}:${motionIndex}`;
    group.userData = { ...overlayUserData };

    root.updateWorldMatrix(true, true);
    let hiddenMaterial: Material | undefined;
    const overlays: { source: Mesh; overlay: Mesh }[] = [];
    for (const target of inspection.targets) {
      const source = target.mesh;
      let overlayMaterial: Material | Material[] = material;
      if (target.materialIndex !== undefined) {
        const authoredCount = this.#materials.readAuthoredMaterials(source).length;
        if (authoredCount > 0 && target.materialIndex < authoredCount) {
          hiddenMaterial ??= new MeshBasicMaterial({ visible: false });
          const slotMaterials: Material[] = Array.from({ length: authoredCount }, () => hiddenMaterial!);
          slotMaterials[target.materialIndex] = material;
          overlayMaterial = slotMaterials;
        }
      }
      const overlay = new Mesh(source.geometry, overlayMaterial);
      overlay.matrixAutoUpdate = false;
      overlay.matrix.copy(source.matrixWorld);
      overlay.matrixWorldNeedsUpdate = true;
      overlay.visible = isHierarchyVisible(source);
      overlay.frustumCulled = false;
      overlay.renderOrder = 2;
      overlay.raycast = () => {};
      overlay.userData = {
        ...overlayUserData,
        ...(target.materialIndex !== undefined ? { materialIndex: target.materialIndex } : {})
      };
      group.add(overlay);
      overlays.push({ source, overlay });
    }

    if (!this.#container.parent) {
      this.#scene.add(this.#container);
    }
    this.#container.add(group);
    const track: ActivePresetUvMotionTrack = {
      source: "preset",
      nodeId,
      motionIndex,
      root,
      motion,
      group,
      material,
      ...(hiddenMaterial ? { hiddenMaterial } : {}),
      overlays,
      phase: initialPhase,
      overrideSpeed,
      overrideColor,
      effectiveSpeed,
      effectiveColor,
      flowDir
    };
    this.#tracks.add(track);
    return track;
  }

  updateOverrides(track: ActiveUvMotionTrack, overrides: UvMotionLiveOverrides): void {
    if (overrides.speed !== undefined) {
      track.overrideSpeed = normalizeOverrideSpeed(overrides.speed);
      track.effectiveSpeed = track.overrideSpeed ?? track.motion.speed;
    }
    if (track.source === "preset") {
      if (overrides.color !== undefined) {
        track.overrideColor = normalizeOverrideColor(overrides.color);
        track.effectiveColor = track.overrideColor ?? track.motion.color;
        (track.material.uniforms.uColor!.value as Color).set(track.effectiveColor);
      }
      track.flowDir = resolveUvFlowDirection(
        track.effectiveSpeed,
        track.motion.direction,
        track.overrideSpeed === null ? undefined : track.flowDir
      );
      track.material.uniforms.uFlowDir!.value = track.flowDir;
    }
  }

  applyTrack(track: ActiveUvMotionTrack, dtSeconds: number): boolean {
    if (track.source === "texture" && track.paused) return false;
    const delta = evaluateUvMotionPhaseDelta(dtSeconds, track.effectiveSpeed, track.motion.direction);
    this.setTrackPhase(track, track.phase + delta);
    return true;
  }

  setTrackPhase(track: ActiveUvMotionTrack, phase: number): void {
    track.phase = wrapUvMotionPhase(phase);
    if (track.source === "texture") {
      applyTextureTrackOffset(track);
      return;
    }
    track.material.uniforms.uPhase!.value = track.phase;
    track.material.uniforms.uFlowDir!.value = track.flowDir;
    track.root.updateWorldMatrix(true, true);
    for (const entry of track.overlays) {
      entry.overlay.visible = isHierarchyVisible(entry.source);
      entry.overlay.matrix.copy(entry.source.matrixWorld);
      entry.overlay.matrixWorldNeedsUpdate = true;
    }
  }

  setTrackElapsedSeconds(track: ActiveUvMotionTrack, elapsedSeconds: number, initialPhase = 0): void {
    const safeElapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 0;
    const delta = evaluateUvMotionPhaseDelta(safeElapsed, track.effectiveSpeed, track.motion.direction);
    this.setTrackPhase(track, initialPhase + delta);
  }

  isTrackPaused(track: ActiveUvMotionTrack): boolean {
    return track.source === "texture" && track.paused;
  }

  setTrackPaused(track: ActiveUvMotionTrack, paused: boolean): boolean {
    if (track.source !== "texture") return false;
    track.paused = paused;
    return true;
  }

  getHandoffPhase(existing: ActiveUvMotionTrack, nextMotion: UvMotion): number {
    if (existing.source === "texture" && canUvMotionHandoffPhase(existing.motion, nextMotion)) {
      return existing.phase;
    }
    return 0;
  }

  suspendTextureTracks(): void {
    for (const track of this.#tracks) {
      if (track.source === "texture") {
        this.#releaseTrackBindings(track);
      }
    }
  }

  rebindTextureTracks(snapshot?: SceneSnapshot | null): void {
    for (const track of this.#tracks) {
      if (track.source !== "texture") continue;
      if (snapshot !== undefined) {
        track.snapshot = snapshot;
      }
      this.#releaseTrackBindings(track);
      const inspection = this.inspectTarget(track.nodeId, track.root, track.motion, track.snapshot);
      if (inspection.status !== "ready" || inspection.targets.length === 0) {
        track.bindings = [];
        continue;
      }
      track.bindings = this.#acquireTextureBindings(inspection.targets, track.textureSlot);
      if (track.bindings.length > 0) {
        configureTextureTrackBindings(track);
      }
    }
  }

  disposeTrack(track: ActiveUvMotionTrack): void {
    if (!this.#tracks.delete(track)) return;
    if (track.source === "texture") {
      this.#releaseTrackBindings(track);
      return;
    }
    track.group.removeFromParent();
    track.material.dispose();
    track.hiddenMaterial?.dispose();
    let hasPresetTracks = false;
    for (const remaining of this.#tracks) {
      if (remaining.source === "preset") {
        hasPresetTracks = true;
        break;
      }
    }
    if (!hasPresetTracks) {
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
    this.#container.removeFromParent();
  }

  #releaseTrackBindings(track: ActiveTextureUvMotionTrack): void {
    for (const binding of track.bindings) {
      this.#materials.releaseClonedTextureSlot(binding);
    }
    track.bindings = [];
  }

  #acquireTextureBindings(
    targets: readonly UvMotionMeshTarget[],
    textureSlot: NodeMotionUvTextureSlot
  ): ClonedMaterialTextureBinding[] {
    const bindings: ClonedMaterialTextureBinding[] = [];
    for (const target of targets) {
      if (target.materialIndex !== undefined) {
        const binding = this.#materials.acquireClonedTextureSlot(target.mesh, target.materialIndex, textureSlot);
        if (binding) {
          bindings.push(binding);
        }
        continue;
      }
      const authoredMaterials = this.#materials.readAuthoredMaterials(target.mesh);
      for (let materialIndex = 0; materialIndex < authoredMaterials.length; materialIndex += 1) {
        const binding = this.#materials.acquireClonedTextureSlot(target.mesh, materialIndex, textureSlot);
        if (binding) {
          bindings.push(binding);
        }
      }
    }
    return bindings;
  }
}
