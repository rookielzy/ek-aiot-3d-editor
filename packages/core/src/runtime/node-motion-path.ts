import { Matrix4, Quaternion, Vector3 } from "three";
import type { NodeMotionPathForwardAxis, PathWaypoint } from "../snapshot/node-motion";

const UP_Y = new Vector3(0, 1, 0);
const FALLBACK_UP_Z = new Vector3(0, 0, 1);
const TEMP_FORWARD = new Vector3();
const TEMP_RIGHT = new Vector3();
const TEMP_UP = new Vector3();
const TEMP_BASIS = new Matrix4();

const FORWARD_AXIS_OFFSETS: Record<NodeMotionPathForwardAxis, Quaternion> = {
  "+z": new Quaternion(),
  "-z": new Quaternion().setFromAxisAngle(UP_Y, Math.PI),
  "+x": new Quaternion().setFromAxisAngle(UP_Y, -Math.PI / 2),
  "-x": new Quaternion().setFromAxisAngle(UP_Y, Math.PI / 2)
};

/**
 * Computes an upright parent-space orientation quaternion that aligns the node's
 * local `forwardAxis` with `tangent`.
 */
export function computePathOrientationQuaternion(
  tangent: PathWaypoint,
  forwardAxis: NodeMotionPathForwardAxis = "+z",
  target = new Quaternion()
): Quaternion {
  TEMP_FORWARD.set(tangent[0], tangent[1], tangent[2]);
  if (TEMP_FORWARD.lengthSq() <= 1e-12) {
    return target.identity();
  }
  TEMP_FORWARD.normalize();
  const refUp = Math.abs(TEMP_FORWARD.dot(UP_Y)) > 0.9999 ? FALLBACK_UP_Z : UP_Y;
  TEMP_RIGHT.crossVectors(refUp, TEMP_FORWARD).normalize();
  TEMP_UP.crossVectors(TEMP_FORWARD, TEMP_RIGHT).normalize();
  TEMP_BASIS.makeBasis(TEMP_RIGHT, TEMP_UP, TEMP_FORWARD);
  target.setFromRotationMatrix(TEMP_BASIS);
  if (forwardAxis !== "+z") {
    target.multiply(FORWARD_AXIS_OFFSETS[forwardAxis]);
  }
  return target;
}
