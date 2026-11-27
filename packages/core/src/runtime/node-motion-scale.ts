import { Box3, Matrix4, Quaternion, Vector3, type Mesh, type Object3D } from "three";
import type { NodeMotionScaleOrigin } from "../snapshot/node-motion";
import type { ThreeObjectMap } from "./three-object-map";

const TEMP_BOX = new Box3();

/**
 * Computes the local-space scale anchor point for a node before its own
 * position, rotation, and scale are applied.
 */
export function computeLocalScalePivot(
  nodeId: string,
  root: Object3D,
  origin: NodeMotionScaleOrigin,
  objects: ThreeObjectMap
): Vector3 {
  if (origin === "pivot") {
    return new Vector3(0, 0, 0);
  }
  const localBox = new Box3();
  const visit = (object: Object3D, relativeMatrix: Matrix4): void => {
    if (
      object !== root &&
      objects.getLinkedNodeIds(object).some((linkedId) => {
        if (linkedId === nodeId) return false;
        const target = objects.getTarget(linkedId);
        return target?.kind === "object" && target.object === object;
      })
    ) {
      return;
    }
    const mesh = object as Partial<Mesh>;
    if (mesh.isMesh && mesh.geometry) {
      if (!mesh.geometry.boundingBox) {
        mesh.geometry.computeBoundingBox();
      }
      if (mesh.geometry.boundingBox) {
        TEMP_BOX.copy(mesh.geometry.boundingBox).applyMatrix4(relativeMatrix);
        localBox.union(TEMP_BOX);
      }
    }
    for (const child of object.children) {
      child.updateMatrix();
      const childMatrix = new Matrix4().multiplyMatrices(relativeMatrix, child.matrix);
      visit(child, childMatrix);
    }
  };
  visit(root, new Matrix4());
  if (localBox.isEmpty()) {
    return new Vector3(0, 0, 0);
  }
  if (origin === "center") {
    return localBox.getCenter(new Vector3());
  }
  const centerX = (localBox.min.x + localBox.max.x) * 0.5;
  const centerZ = (localBox.min.z + localBox.max.z) * 0.5;
  if (origin === "bottom") {
    return new Vector3(centerX, localBox.min.y, centerZ);
  }
  return new Vector3(centerX, localBox.max.y, centerZ);
}

/**
 * Computes the pre-rotation local position offset needed to keep `localPivot`
 * fixed when scaling an object uniformly by `scaleFactor` around `baseScale`.
 */
export function computeScaleLocalOffset(
  baseScale: Vector3,
  localPivot: Vector3,
  scaleFactor: number,
  target = new Vector3()
): Vector3 {
  if (scaleFactor === 1 || localPivot.lengthSq() === 0) {
    return target.set(0, 0, 0);
  }
  return target.copy(localPivot).multiply(baseScale).multiplyScalar(1 - scaleFactor);
}

/**
 * Rotates a pre-rotation local scale pivot offset into parent space.
 */
export function rotateScaleLocalOffset(
  localOffset: Vector3,
  rotation: Quaternion,
  target = new Vector3()
): Vector3 {
  if (localOffset.lengthSq() === 0) {
    return target.set(0, 0, 0);
  }
  return target.copy(localOffset).applyQuaternion(rotation);
}
