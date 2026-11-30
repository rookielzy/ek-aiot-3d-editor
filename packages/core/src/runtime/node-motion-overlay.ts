import { Box3, Matrix4, Mesh, Object3D, Vector3 } from "three";
import type { ThreeObjectMap } from "./three-object-map";

const TEMP_CORNER = new Vector3();
const TEMP_TO_ROOT = new Matrix4();
const TEMP_INV_ROOT = new Matrix4();

export function collectOwnedNodeMeshes(nodeId: string, root: Object3D, objects: ThreeObjectMap): Mesh[] {
  const meshes: Mesh[] = [];
  const visit = (object: Object3D): void => {
    if (object.userData?.runtimeOnly) return;
    if (object !== root && objects.getLinkedNodeIds(object).some((linkedId) =>
      linkedId !== nodeId && objects.getTarget(linkedId)?.kind === "object"
    )) {
      return;
    }
    const candidate = object as Mesh;
    if (candidate.isMesh && candidate.geometry) {
      meshes.push(candidate);
    }
    for (const child of object.children) {
      visit(child);
    }
  };
  visit(root);
  return meshes;
}

export function computeOwnedLocalBounds(root: Object3D, meshes: readonly Mesh[]): Box3 {
  root.updateWorldMatrix(true, true);
  TEMP_INV_ROOT.copy(root.matrixWorld).invert();
  const bounds = new Box3();
  for (const mesh of meshes) {
    if (!mesh.geometry.boundingBox) {
      mesh.geometry.computeBoundingBox();
    }
    const geomBox = mesh.geometry.boundingBox;
    if (!geomBox || geomBox.isEmpty()) continue;
    TEMP_TO_ROOT.multiplyMatrices(TEMP_INV_ROOT, mesh.matrixWorld);
    const min = geomBox.min;
    const max = geomBox.max;
    for (let ix = 0; ix < 2; ix += 1) {
      for (let iy = 0; iy < 2; iy += 1) {
        for (let iz = 0; iz < 2; iz += 1) {
          TEMP_CORNER.set(
            ix === 0 ? min.x : max.x,
            iy === 0 ? min.y : max.y,
            iz === 0 ? min.z : max.z
          ).applyMatrix4(TEMP_TO_ROOT);
          bounds.expandByPoint(TEMP_CORNER);
        }
      }
    }
  }
  return bounds;
}

export function isHierarchyVisible(object: Object3D): boolean {
  let cursor: Object3D | null = object;
  while (cursor) {
    if (!cursor.visible) return false;
    cursor = cursor.parent;
  }
  return true;
}
