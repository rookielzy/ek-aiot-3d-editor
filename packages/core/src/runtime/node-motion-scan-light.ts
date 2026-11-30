import {
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  NormalBlending,
  Object3D,
  Scene,
  ShaderMaterial,
  Vector3
} from "three";
import {
  evaluateScanLightBandCenter,
  type NodeMotionAxis,
  type ScanLightMotion
} from "../snapshot/node-motion";
import { collectOwnedNodeMeshes, computeOwnedLocalBounds, isHierarchyVisible } from "./node-motion-overlay";
import type { ThreeObjectMap } from "./three-object-map";

const SCAN_LIGHT_VERTEX_SHADER = /* glsl */ `
uniform mat4 uInvRoot;
uniform vec3 uAxisVec;
varying float vScanCoord;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vec4 localPos = uInvRoot * worldPos;
  vScanCoord = dot(localPos.xyz, uAxisVec);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SCAN_LIGHT_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uMinBound;
uniform float uMaxBound;
uniform float uBandCenter;
uniform float uBandLength;
uniform float uDirection;
uniform float uIntensity;
varying float vScanCoord;

void main() {
  float span = max(uMaxBound - uMinBound, 0.0001);
  float normPos = (vScanCoord - uMinBound) / span;
  float halfBand = max(uBandLength * 0.5, 0.005);
  float dist = abs(normPos - uBandCenter);
  if (dist > halfBand) discard;
  float signedOffset = (normPos - uBandCenter) * uDirection;
  float edgeFactor = signedOffset >= 0.0
    ? 1.0 - smoothstep(0.0, halfBand, signedOffset)
    : 1.0 - smoothstep(0.0, halfBand, -signedOffset) * 0.85;
  float core = exp(-pow(dist / max(halfBand * 0.35, 0.002), 2.0));
  float alpha = clamp((edgeFactor * 0.65 + core * 0.55) * uIntensity, 0.0, 1.0);
  vec3 finalColor = mix(uColor, vec3(1.0), core * 0.25);
  gl_FragColor = vec4(finalColor, alpha);
}
`;

export interface ActiveScanLightTrack {
  readonly nodeId: string;
  readonly motionIndex: number;
  readonly root: Object3D;
  readonly motion: ScanLightMotion;
  readonly group: Group;
  readonly material: ShaderMaterial;
  readonly overlays: readonly { source: Mesh; overlay: Mesh }[];
  readonly minBound: number;
  readonly maxBound: number;
}

/**
 * Manages runtime-only surface scan-light overlay meshes without mutating
 * authored materials or target Object3D children.
 */
export class NodeMotionScanLightController {
  readonly #scene: Scene;
  readonly #objects: ThreeObjectMap;
  readonly #container: Group;
  readonly #tracks = new Set<ActiveScanLightTrack>();

  constructor(scene: Scene, objects: ThreeObjectMap) {
    this.#scene = scene;
    this.#objects = objects;
    this.#container = new Group();
    this.#container.name = "runtime-scan-light-effects";
    this.#container.userData.runtimeOnly = true;
  }

  supportsTarget(nodeId: string, root: Object3D): boolean {
    return collectOwnedNodeMeshes(nodeId, root, this.#objects).length > 0;
  }

  beginTrack(
    nodeId: string,
    motionIndex: number,
    root: Object3D,
    motion: ScanLightMotion
  ): ActiveScanLightTrack | null {
    const sourceMeshes = collectOwnedNodeMeshes(nodeId, root, this.#objects);
    if (sourceMeshes.length === 0) return null;

    const localBox = computeOwnedLocalBounds(root, sourceMeshes);
    if (localBox.isEmpty()) return null;

    const minBound = axisComponent(localBox.min, motion.axis);
    const maxBound = axisComponent(localBox.max, motion.axis);
    const axisVec = createAxisVector(motion.axis);
    const initialCenter = evaluateScanLightBandCenter(0, motion.speed, motion.bandLength, motion.direction);

    root.updateWorldMatrix(true, true);
    const invRoot = root.matrixWorld.clone().invert();

    const material = new ShaderMaterial({
      vertexShader: SCAN_LIGHT_VERTEX_SHADER,
      fragmentShader: SCAN_LIGHT_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: new Color(motion.color) },
        uAxisVec: { value: axisVec },
        uInvRoot: { value: invRoot },
        uMinBound: { value: minBound },
        uMaxBound: { value: maxBound },
        uBandCenter: { value: initialCenter },
        uBandLength: { value: motion.bandLength },
        uDirection: { value: motion.direction === "reverse" ? -1 : 1 },
        uIntensity: { value: 0.95 }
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

    const group = new Group();
    group.name = `scan-light:${nodeId}:${motionIndex}`;
    group.userData = {
      runtimeOnly: true,
      runtimeMotionEffect: "scan-light",
      nodeId,
      motionIndex
    };

    const overlays: { source: Mesh; overlay: Mesh }[] = [];
    for (const source of sourceMeshes) {
      const overlay = new Mesh(source.geometry, material);
      overlay.matrixAutoUpdate = false;
      overlay.matrix.copy(source.matrixWorld);
      overlay.matrixWorldNeedsUpdate = true;
      overlay.frustumCulled = false;
      overlay.renderOrder = 2;
      overlay.raycast = () => {};
      overlay.userData = {
        runtimeOnly: true,
        runtimeMotionEffect: "scan-light",
        nodeId,
        motionIndex
      };
      group.add(overlay);
      overlays.push({ source, overlay });
    }

    if (!this.#container.parent) {
      this.#scene.add(this.#container);
    }
    this.#container.add(group);
    const track: ActiveScanLightTrack = {
      nodeId,
      motionIndex,
      root,
      motion,
      group,
      material,
      overlays,
      minBound,
      maxBound
    };
    this.#tracks.add(track);
    return track;
  }

  applyTrack(track: ActiveScanLightTrack, elapsedMs: number): void {
    const bandCenter = evaluateScanLightBandCenter(
      elapsedMs,
      track.motion.speed,
      track.motion.bandLength,
      track.motion.direction
    );
    track.material.uniforms.uBandCenter!.value = bandCenter;
    track.root.updateWorldMatrix(true, true);
    (track.material.uniforms.uInvRoot!.value as Matrix4).copy(track.root.matrixWorld).invert();
    for (const entry of track.overlays) {
      entry.overlay.visible = isHierarchyVisible(entry.source);
      entry.overlay.matrix.copy(entry.source.matrixWorld);
      entry.overlay.matrixWorldNeedsUpdate = true;
    }
  }

  disposeTrack(track: ActiveScanLightTrack): void {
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

function axisComponent(v: Vector3, axis: NodeMotionAxis): number {
  if (axis === "x") return v.x;
  if (axis === "y") return v.y;
  return v.z;
}

function createAxisVector(axis: NodeMotionAxis): Vector3 {
  if (axis === "x") return new Vector3(1, 0, 0);
  if (axis === "y") return new Vector3(0, 1, 0);
  return new Vector3(0, 0, 1);
}
