import {
  Box3,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector3
} from "three";
import {
  evaluateFlowIndicatorPhaseDelta,
  type FlowIndicatorMotion,
  type NodeMotionAxis,
  type NodeMotionFlowDirection,
  type NodeMotionFlowShape
} from "../snapshot/node-motion";
import { collectOwnedNodeMeshes, computeOwnedLocalBounds, isHierarchyVisible } from "./node-motion-overlay";
import type { ThreeObjectMap } from "./three-object-map";

const FLOW_INDICATOR_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FLOW_INDICATOR_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uBgColor;
uniform float uPhase;
uniform float uRepeat;
uniform float uLanes;
uniform float uArrowDir;
uniform int uShapeMode;
varying vec2 vUv;

void main() {
  float flowCoord;
  float crossCoord;
  if (uShapeMode == 0) {
    // linear-plane: flow along uv.x (+axis), single centered chevron lane across uv.y
    flowCoord = vUv.x;
    crossCoord = vUv.y * 2.0 - 1.0;
  } else if (uShapeMode == 1) {
    // linear-cylinder: flow along uv.y (+axis), repeating chevron lanes around circumference uv.x
    flowCoord = vUv.y;
    crossCoord = fract(vUv.x * uLanes) * 2.0 - 1.0;
  } else {
    // circular-cylinder: flow around circumference uv.x, repeating chevron lanes along length uv.y
    flowCoord = vUv.x;
    crossCoord = fract(vUv.y * uLanes) * 2.0 - 1.0;
  }

  float directedFlow = uArrowDir * flowCoord;
  float directedPhase = uArrowDir * uPhase;
  float cell = fract(directedFlow * uRepeat - directedPhase);
  float c = abs(crossCoord);

  // Crisp chevron pointing toward +directedFlow (tip at c=0, wings sweeping back toward c=1)
  float chevronCenter = 0.72 - 0.40 * c;
  float dist = abs(cell - chevronCenter);
  float halfWidth = 0.14;
  float aa = 0.03;
  float chevronMask = (1.0 - smoothstep(halfWidth - aa, halfWidth + aa, dist))
    * (1.0 - smoothstep(0.84, 0.96, c));

  // Subtle translucent strip backing so chevrons pop on both light and dark surfaces
  float bgAlpha = 0.24;
  float fgAlpha = 0.96;
  float alpha = mix(bgAlpha, fgAlpha, chevronMask);
  vec3 color = mix(uBgColor, uColor, chevronMask);
  gl_FragColor = vec4(color, alpha);
}
`;

export interface FlowIndicatorLiveOverrides {
  speed?: number | null;
  color?: string | null;
}

export interface ActiveFlowIndicatorTrack {
  readonly nodeId: string;
  readonly motionIndex: number;
  readonly root: Object3D;
  readonly motion: FlowIndicatorMotion;
  readonly mesh: Mesh;
  readonly geometry: BufferGeometry;
  readonly material: ShaderMaterial;
  readonly localMatrix: Matrix4;
  phase: number;
  overrideSpeed: number | null;
  overrideColor: string | null;
  effectiveSpeed: number;
  effectiveColor: string;
}

function shapeModeIndex(shape: NodeMotionFlowShape): number {
  if (shape === "linear-plane") return 0;
  if (shape === "linear-cylinder") return 1;
  return 2;
}

function resolveArrowDirection(speed: number, direction: NodeMotionFlowDirection): number {
  const baseSign = direction === "reverse" ? -1 : 1;
  if (speed < 0) return -baseSign;
  return baseSign;
}

/**
 * Manages runtime-only directional flow-indicator overlays (linear plane,
 * linear cylinder, circular cylinder) with smooth live speed and color updates.
 */
export class NodeMotionFlowIndicatorController {
  readonly #scene: Scene;
  readonly #objects: ThreeObjectMap;
  readonly #container: Group;
  readonly #tracks = new Set<ActiveFlowIndicatorTrack>();

  constructor(scene: Scene, objects: ThreeObjectMap) {
    this.#scene = scene;
    this.#objects = objects;
    this.#container = new Group();
    this.#container.name = "runtime-flow-indicator-effects";
    this.#container.userData.runtimeOnly = true;
  }

  supportsTarget(nodeId: string, root: Object3D): boolean {
    return collectOwnedNodeMeshes(nodeId, root, this.#objects).length > 0;
  }

  beginTrack(
    nodeId: string,
    motionIndex: number,
    root: Object3D,
    motion: FlowIndicatorMotion,
    initialOverrides?: FlowIndicatorLiveOverrides
  ): ActiveFlowIndicatorTrack | null {
    const sourceMeshes = collectOwnedNodeMeshes(nodeId, root, this.#objects);
    if (sourceMeshes.length === 0) return null;

    const localBox = computeOwnedLocalBounds(root, sourceMeshes);
    if (localBox.isEmpty()) return null;

    const placement = buildFlowIndicatorGeometry(localBox, motion.shape, motion.axis);
    const overrideSpeed = typeof initialOverrides?.speed === "number" && Number.isFinite(initialOverrides.speed)
      ? initialOverrides.speed
      : null;
    const overrideColor = typeof initialOverrides?.color === "string" && initialOverrides.color.length > 0
      ? initialOverrides.color
      : null;
    const effectiveSpeed = overrideSpeed ?? motion.speed;
    const effectiveColor = overrideColor ?? motion.color;

    const material = new ShaderMaterial({
      vertexShader: FLOW_INDICATOR_VERTEX_SHADER,
      fragmentShader: FLOW_INDICATOR_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: new Color(effectiveColor) },
        uBgColor: { value: new Color("#0f172a") },
        uPhase: { value: 0 },
        uRepeat: { value: placement.repeat },
        uLanes: { value: placement.lanes },
        uArrowDir: { value: resolveArrowDirection(effectiveSpeed, motion.direction) },
        uShapeMode: { value: shapeModeIndex(motion.shape) }
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: NormalBlending,
      side: DoubleSide
    });

    const mesh = new Mesh(placement.geometry, material);
    mesh.name = `flow-indicator:${nodeId}:${motionIndex}`;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.raycast = () => {};
    mesh.userData = {
      runtimeOnly: true,
      runtimeMotionEffect: "flow-indicator",
      nodeId,
      motionIndex,
      shape: motion.shape,
      axis: motion.axis,
      direction: motion.direction
    };

    root.updateWorldMatrix(true, true);
    mesh.matrix.multiplyMatrices(root.matrixWorld, placement.localMatrix);
    mesh.matrixWorldNeedsUpdate = true;

    if (!this.#container.parent) {
      this.#scene.add(this.#container);
    }
    this.#container.add(mesh);
    const track: ActiveFlowIndicatorTrack = {
      nodeId,
      motionIndex,
      root,
      motion,
      mesh,
      geometry: placement.geometry,
      material,
      localMatrix: placement.localMatrix,
      phase: 0,
      overrideSpeed,
      overrideColor,
      effectiveSpeed,
      effectiveColor
    };
    this.#tracks.add(track);
    return track;
  }

  updateOverrides(track: ActiveFlowIndicatorTrack, overrides: FlowIndicatorLiveOverrides): void {
    if (overrides.speed !== undefined) {
      track.overrideSpeed = typeof overrides.speed === "number" && Number.isFinite(overrides.speed)
        ? overrides.speed
        : null;
    }
    if (overrides.color !== undefined) {
      track.overrideColor = typeof overrides.color === "string" && overrides.color.length > 0
        ? overrides.color
        : null;
    }
    track.effectiveSpeed = track.overrideSpeed ?? track.motion.speed;
    track.effectiveColor = track.overrideColor ?? track.motion.color;
    (track.material.uniforms.uColor!.value as Color).set(track.effectiveColor);
    track.material.uniforms.uArrowDir!.value = resolveArrowDirection(track.effectiveSpeed, track.motion.direction);
  }

  applyTrack(track: ActiveFlowIndicatorTrack, dtSeconds: number): void {
    const delta = evaluateFlowIndicatorPhaseDelta(dtSeconds, track.effectiveSpeed, track.motion.direction);
    track.phase += delta;
    track.material.uniforms.uPhase!.value = track.phase;
    track.material.uniforms.uArrowDir!.value = resolveArrowDirection(track.effectiveSpeed, track.motion.direction);
    track.root.updateWorldMatrix(true, true);
    track.mesh.visible = isHierarchyVisible(track.root);
    track.mesh.matrix.multiplyMatrices(track.root.matrixWorld, track.localMatrix);
    track.mesh.matrixWorldNeedsUpdate = true;
  }

  setTrackElapsedSeconds(track: ActiveFlowIndicatorTrack, elapsedSeconds: number): void {
    const safeElapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 0;
    track.phase = evaluateFlowIndicatorPhaseDelta(safeElapsed, track.effectiveSpeed, track.motion.direction);
    track.material.uniforms.uPhase!.value = track.phase;
    track.material.uniforms.uArrowDir!.value = resolveArrowDirection(track.effectiveSpeed, track.motion.direction);
    track.root.updateWorldMatrix(true, true);
    track.mesh.visible = isHierarchyVisible(track.root);
    track.mesh.matrix.multiplyMatrices(track.root.matrixWorld, track.localMatrix);
    track.mesh.matrixWorldNeedsUpdate = true;
  }

  disposeTrack(track: ActiveFlowIndicatorTrack): void {
    if (!this.#tracks.delete(track)) return;
    track.mesh.removeFromParent();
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
    this.#container.removeFromParent();
  }
}

interface FlowPlacement {
  geometry: BufferGeometry;
  localMatrix: Matrix4;
  repeat: number;
  lanes: number;
}

function buildFlowIndicatorGeometry(
  bounds: Box3,
  shape: NodeMotionFlowShape,
  axis: NodeMotionAxis
): FlowPlacement {
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const minDim = Math.max(0.05, Math.min(size.x || 0.2, size.y || 0.2, size.z || 0.2));
  const lift = Math.max(0.025, minDim * 0.04);

  if (shape === "linear-plane") {
    const geometry = new PlaneGeometry(1, 1);
    const localMatrix = new Matrix4();
    const basis = new Matrix4();
    let length: number;
    let width: number;
    const position = center.clone();

    if (axis === "x") {
      length = Math.max(size.x, 0.2);
      width = Math.max(size.z * 0.85, 0.15);
      position.y = bounds.max.y + lift;
      // Local +X -> +X, +Y -> -Z, +Z -> +Y (upward facing)
      basis.makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0));
    } else if (axis === "z") {
      length = Math.max(size.z, 0.2);
      width = Math.max(size.x * 0.85, 0.15);
      position.y = bounds.max.y + lift;
      // Local +X -> +Z, +Y -> +X, +Z -> +Y (upward facing)
      basis.makeBasis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0));
    } else {
      length = Math.max(size.y, 0.2);
      width = Math.max(size.x * 0.85, 0.15);
      position.z = bounds.max.z + lift;
      // Local +X -> +Y, +Y -> -X, +Z -> +Z (front facing)
      basis.makeBasis(new Vector3(0, 1, 0), new Vector3(-1, 0, 0), new Vector3(0, 0, 1));
    }

    const quaternion = new Quaternion().setFromRotationMatrix(basis);
    localMatrix.compose(position, quaternion, new Vector3(length, width, 1));
    const repeat = Math.max(2, Math.min(12, Math.round(length / Math.max(width * 0.7, 0.2))));
    return { geometry, localMatrix, repeat, lanes: 1 };
  }

  // Cylinder sleeve (linear-cylinder or circular-cylinder)
  let length: number;
  let crossA: number;
  let crossB: number;
  const quaternion = new Quaternion();

  if (axis === "x") {
    length = Math.max(size.x, 0.2);
    crossA = size.y;
    crossB = size.z;
    // Cylinder local +Y -> +X via -90 deg around Z
    quaternion.setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2);
  } else if (axis === "z") {
    length = Math.max(size.z, 0.2);
    crossA = size.x;
    crossB = size.y;
    // Cylinder local +Y -> +Z via +90 deg around X
    quaternion.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  } else {
    length = Math.max(size.y, 0.2);
    crossA = size.x;
    crossB = size.z;
    // Cylinder local +Y -> +Y (identity)
  }

  const radius = Math.max(crossA, crossB, 0.2) * 0.5 + lift;
  const geometry = new CylinderGeometry(radius, radius, length, 32, 1, true);
  const localMatrix = new Matrix4().compose(center, quaternion, new Vector3(1, 1, 1));

  if (shape === "linear-cylinder") {
    const repeat = Math.max(2, Math.min(12, Math.round(length / Math.max(radius * 1.4, 0.2))));
    return { geometry, localMatrix, repeat, lanes: 4 };
  }

  // circular-cylinder: integer repeats around circumference for seamless wrap
  const lanes = Math.max(1, Math.min(6, Math.round(length / Math.max(radius * 1.2, 0.2))));
  return { geometry, localMatrix, repeat: 6, lanes };
}
