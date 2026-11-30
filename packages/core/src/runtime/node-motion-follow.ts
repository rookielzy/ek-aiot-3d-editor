import { Matrix4, Quaternion, Vector3, type Object3D } from "three";
import type {
  FollowOffset,
  NodeMotionFollowAxes,
  NodeMotionLookAtAxis,
  NodeMotionPathForwardAxis
} from "../snapshot/node-motion";
import { computePathOrientationQuaternion } from "./node-motion-path";

const LOCAL_AXES: Record<"x" | "y" | "z", Vector3> = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1)
};

const FORWARD_VECTORS: Record<NodeMotionPathForwardAxis, Vector3> = {
  "+z": new Vector3(0, 0, 1),
  "-z": new Vector3(0, 0, -1),
  "+x": new Vector3(1, 0, 0),
  "-x": new Vector3(-1, 0, 0)
};

const TEMP_TARGET_WORLD = new Vector3();
const TEMP_NODE_WORLD = new Vector3();
const TEMP_BASE_WORLD = new Vector3();
const TEMP_TARGET_PARENT = new Vector3();
const TEMP_NODE_PARENT = new Vector3();
const TEMP_DIR_PARENT = new Vector3();
const TEMP_DIR_LOCAL = new Vector3();
const TEMP_FWD_PROJ = new Vector3();
const TEMP_DIR_PROJ = new Vector3();
const TEMP_CROSS = new Vector3();
const TEMP_INV_PARENT = new Matrix4();
const TEMP_INV_BASE_QUAT = new Quaternion();
const TEMP_DELTA_QUAT = new Quaternion();

/**
 * Computes frame-rate-independent exponential smoothing factor in [0, 1].
 * damping === 0 snaps immediately (alpha = 1); damping > 0 smoothly approaches
 * the target with time constant `damping` seconds.
 */
export function computeDampingAlpha(dtSeconds: number, damping: number): number {
  if (!Number.isFinite(damping) || damping <= 0) {
    return 1;
  }
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
    return 0;
  }
  return 1 - Math.exp(-dtSeconds / damping);
}

/**
 * Computes the desired parent-local position for a node following `targetObject`
 * on the selected world axes with a configured relative offset.
 */
export function computeFollowLocalPosition(
  targetObject: Object3D,
  baseLocalPosition: Vector3,
  parentObject: Object3D | null,
  axes: NodeMotionFollowAxes,
  offset: FollowOffset,
  out = new Vector3()
): Vector3 {
  targetObject.getWorldPosition(TEMP_TARGET_WORLD);
  if (parentObject) {
    parentObject.updateWorldMatrix(true, false);
  }
  TEMP_BASE_WORLD.copy(baseLocalPosition);
  if (parentObject) {
    TEMP_BASE_WORLD.applyMatrix4(parentObject.matrixWorld);
  }
  out.set(
    axes.includes("x") ? TEMP_TARGET_WORLD.x + offset[0] : TEMP_BASE_WORLD.x,
    axes.includes("y") ? TEMP_TARGET_WORLD.y + offset[1] : TEMP_BASE_WORLD.y,
    axes.includes("z") ? TEMP_TARGET_WORLD.z + offset[2] : TEMP_BASE_WORLD.z
  );
  if (parentObject) {
    TEMP_INV_PARENT.copy(parentObject.matrixWorld).invert();
    out.applyMatrix4(TEMP_INV_PARENT);
  }
  return out;
}

/**
 * Computes the desired parent-local orientation quaternion that points the node's
 * local `forwardAxis` toward `targetObject`, optionally restricted to a single
 * local rotation axis (`x`, `y`, or `z`). Returns null when the direction is
 * degenerate (e.g., target coincides with node or lies on the restricted axis).
 */
export function computeLookAtLocalQuaternion(
  nodeObject: Object3D,
  targetObject: Object3D,
  baseLocalQuaternion: Quaternion,
  parentObject: Object3D | null,
  axis: NodeMotionLookAtAxis,
  forwardAxis: NodeMotionPathForwardAxis = "+z",
  out = new Quaternion()
): Quaternion | null {
  nodeObject.getWorldPosition(TEMP_NODE_WORLD);
  targetObject.getWorldPosition(TEMP_TARGET_WORLD);

  if (parentObject) {
    parentObject.updateWorldMatrix(true, false);
    TEMP_INV_PARENT.copy(parentObject.matrixWorld).invert();
    TEMP_NODE_PARENT.copy(TEMP_NODE_WORLD).applyMatrix4(TEMP_INV_PARENT);
    TEMP_TARGET_PARENT.copy(TEMP_TARGET_WORLD).applyMatrix4(TEMP_INV_PARENT);
  } else {
    TEMP_NODE_PARENT.copy(TEMP_NODE_WORLD);
    TEMP_TARGET_PARENT.copy(TEMP_TARGET_WORLD);
  }

  TEMP_DIR_PARENT.subVectors(TEMP_TARGET_PARENT, TEMP_NODE_PARENT);
  if (TEMP_DIR_PARENT.lengthSq() <= 1e-10) {
    return null;
  }

  if (axis === "all") {
    return computePathOrientationQuaternion(
      [TEMP_DIR_PARENT.x, TEMP_DIR_PARENT.y, TEMP_DIR_PARENT.z],
      forwardAxis,
      out
    );
  }

  TEMP_INV_BASE_QUAT.copy(baseLocalQuaternion).invert();
  TEMP_DIR_LOCAL.copy(TEMP_DIR_PARENT).applyQuaternion(TEMP_INV_BASE_QUAT);

  const rotAxis = LOCAL_AXES[axis];
  const forwardVec = FORWARD_VECTORS[forwardAxis];

  TEMP_FWD_PROJ.copy(forwardVec).addScaledVector(rotAxis, -forwardVec.dot(rotAxis));
  if (TEMP_FWD_PROJ.lengthSq() <= 1e-10) {
    return null;
  }
  TEMP_FWD_PROJ.normalize();

  TEMP_DIR_PROJ.copy(TEMP_DIR_LOCAL).addScaledVector(rotAxis, -TEMP_DIR_LOCAL.dot(rotAxis));
  if (TEMP_DIR_PROJ.lengthSq() <= 1e-10) {
    return null;
  }
  TEMP_DIR_PROJ.normalize();

  const cos = Math.min(1, Math.max(-1, TEMP_FWD_PROJ.dot(TEMP_DIR_PROJ)));
  TEMP_CROSS.crossVectors(TEMP_FWD_PROJ, TEMP_DIR_PROJ);
  const sin = rotAxis.dot(TEMP_CROSS);
  const angle = Math.atan2(sin, cos);

  TEMP_DELTA_QUAT.setFromAxisAngle(rotAxis, angle);
  return out.copy(baseLocalQuaternion).multiply(TEMP_DELTA_QUAT);
}
