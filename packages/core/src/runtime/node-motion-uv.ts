import {
  Color,
  DoubleSide,
  Group,
  Mesh,
  NormalBlending,
  Object3D,
  Scene,
  ShaderMaterial
} from "three";
import {
  evaluateUvMotionPhaseDelta,
  wrapUvMotionPhase,
  type NodeMotionUvAxis,
  type NodeMotionUvDirection,
  type NodeMotionUvPreset,
  type UvMotion
} from "../snapshot/node-motion";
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

export type UvMotionTargetStatus = "ready" | "no-mesh" | "missing-uv";

export interface UvMotionTargetInspection {
  readonly status: UvMotionTargetStatus;
  readonly meshes: readonly Mesh[];
}

export interface ActiveUvMotionTrack {
  readonly nodeId: string;
  readonly motionIndex: number;
  readonly root: Object3D;
  readonly motion: UvMotion;
  readonly group: Group;
  readonly material: ShaderMaterial;
  readonly overlays: readonly { source: Mesh; overlay: Mesh }[];
  phase: number;
}

function uvPresetIndex(preset: NodeMotionUvPreset): number {
  if (preset === "water") return 0;
  if (preset === "arrows") return 1;
  return 2;
}

function uvAxisIndex(axis: NodeMotionUvAxis): number {
  return axis === "u" ? 0 : 1;
}

function resolveUvFlowDirection(direction: NodeMotionUvDirection): number {
  return direction === "reverse" ? -1 : 1;
}

function meshHasVertexUvs(mesh: Mesh): boolean {
  const uv = mesh.geometry.getAttribute("uv");
  return Boolean(uv && uv.itemSize >= 2 && uv.count > 0);
}

/**
 * Manages runtime-only surface overlay meshes for built-in preset UV motions
 * without mutating authored mesh materials, geometries, or durable snapshots.
 */
export class NodeMotionUvController {
  readonly #scene: Scene;
  readonly #objects: ThreeObjectMap;
  readonly #container: Group;
  readonly #tracks = new Set<ActiveUvMotionTrack>();

  constructor(scene: Scene, objects: ThreeObjectMap) {
    this.#scene = scene;
    this.#objects = objects;
    this.#container = new Group();
    this.#container.name = "runtime-uv-motion-effects";
    this.#container.userData.runtimeOnly = true;
  }

  inspectTarget(nodeId: string, root: Object3D): UvMotionTargetInspection {
    const ownedMeshes = collectOwnedNodeMeshes(nodeId, root, this.#objects);
    if (ownedMeshes.length === 0) {
      return { status: "no-mesh", meshes: [] };
    }
    const uvMeshes = ownedMeshes.filter(meshHasVertexUvs);
    if (uvMeshes.length === 0) {
      return { status: "missing-uv", meshes: [] };
    }
    return {
      status: "ready",
      meshes: uvMeshes
    };
  }

  beginTrack(
    nodeId: string,
    motionIndex: number,
    root: Object3D,
    motion: UvMotion
  ): ActiveUvMotionTrack | null {
    const inspection = this.inspectTarget(nodeId, root);
    if (inspection.status !== "ready" || inspection.meshes.length === 0) return null;

    const material = new ShaderMaterial({
      vertexShader: UV_MOTION_VERTEX_SHADER,
      fragmentShader: UV_MOTION_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: new Color(motion.color) },
        uOpacity: { value: motion.opacity },
        uPhase: { value: 0 },
        uRepeatAlong: { value: motion.repeatAlong },
        uRepeatAcross: { value: motion.repeatAcross },
        uFlowDir: { value: resolveUvFlowDirection(motion.direction) },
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
      direction: motion.direction
    };

    const group = new Group();
    group.name = `uv-motion:${nodeId}:${motionIndex}`;
    group.userData = { ...overlayUserData };

    root.updateWorldMatrix(true, true);
    const overlays: { source: Mesh; overlay: Mesh }[] = [];
    for (const source of inspection.meshes) {
      const overlay = new Mesh(source.geometry, material);
      overlay.matrixAutoUpdate = false;
      overlay.matrix.copy(source.matrixWorld);
      overlay.matrixWorldNeedsUpdate = true;
      overlay.visible = isHierarchyVisible(source);
      overlay.frustumCulled = false;
      overlay.renderOrder = 2;
      overlay.raycast = () => {};
      overlay.userData = { ...overlayUserData };
      group.add(overlay);
      overlays.push({ source, overlay });
    }

    if (!this.#container.parent) {
      this.#scene.add(this.#container);
    }
    this.#container.add(group);
    const track: ActiveUvMotionTrack = {
      nodeId,
      motionIndex,
      root,
      motion,
      group,
      material,
      overlays,
      phase: 0
    };
    this.#tracks.add(track);
    return track;
  }

  applyTrack(track: ActiveUvMotionTrack, dtSeconds: number): void {
    const delta = evaluateUvMotionPhaseDelta(dtSeconds, track.motion.speed, track.motion.direction);
    track.phase = wrapUvMotionPhase(track.phase + delta);
    track.material.uniforms.uPhase!.value = track.phase;
    track.root.updateWorldMatrix(true, true);
    for (const entry of track.overlays) {
      entry.overlay.visible = isHierarchyVisible(entry.source);
      entry.overlay.matrix.copy(entry.source.matrixWorld);
      entry.overlay.matrixWorldNeedsUpdate = true;
    }
  }

  disposeTrack(track: ActiveUvMotionTrack): void {
    if (!this.#tracks.delete(track)) return;
    track.group.removeFromParent();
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
    this.#container.removeFromParent();
  }
}
