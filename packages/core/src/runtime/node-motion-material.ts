import { Color, Material, Mesh, Object3D } from "three";
import type { MaterialTransitionMotion, NodeMotionMaterialProperty } from "../snapshot/node-motion";
import type { ThreeObjectMap } from "./three-object-map";

interface ColorCapableMaterial extends Material {
  color: Color;
}

interface EmissiveCapableMaterial extends Material {
  emissive: Color;
  emissiveIntensity: number;
}

interface MaterialSlotRecord {
  material: Material;
  baseColor: Color | null;
  baseEmissive: Color | null;
  baseEmissiveIntensity: number | null;
  baseOpacity: number;
  baseTransparent: boolean;
}

interface MeshMotionMaterialRecord {
  authoredMaterial: Material | Material[];
  ownedMaterials: Material[];
  slots: MaterialSlotRecord[];
}

export type ActiveMaterialMotionTrack =
  | {
    property: "color";
    targetColor: Color;
    slots: { slot: MaterialSlotRecord; startColor: Color }[];
  }
  | {
    property: "highlight";
    targetEmissive: Color;
    targetEmissiveIntensity: number;
    slots: { slot: MaterialSlotRecord; startEmissive: Color; startEmissiveIntensity: number }[];
  }
  | {
    property: "opacity";
    targetOpacity: number;
    slots: { slot: MaterialSlotRecord; startOpacity: number }[];
  };

export interface ApplyMaterialTrackOptions {
  resetToBase: boolean;
  useBaseAsStart: boolean;
}

/**
 * Manages runtime-only material clones for node motion material transitions.
 * Clones are owned per preview or presentation session so authored and shared
 * GLB materials are never mutated in place and are restored cleanly on stop.
 */
export class NodeMotionMaterialController {
  readonly #objects: ThreeObjectMap;
  readonly #records = new Map<Mesh, MeshMotionMaterialRecord>();

  constructor(objects: ThreeObjectMap) {
    this.#objects = objects;
  }

  supportsProperty(nodeId: string, root: Object3D, property: NodeMotionMaterialProperty): boolean {
    const meshes = this.#collectMeshes(nodeId, root);
    for (const mesh of meshes) {
      const materials = toMaterialArray(this.#records.get(mesh)?.authoredMaterial ?? mesh.material);
      if (materials.some((material) => materialSupportsProperty(material, property))) {
        return true;
      }
    }
    return false;
  }

  beginTrack(
    nodeId: string,
    root: Object3D,
    motion: MaterialTransitionMotion
  ): ActiveMaterialMotionTrack | null {
    const meshes = this.#collectMeshes(nodeId, root);

    if (motion.property === "color") {
      if (!motion.color) return null;
      const slots: { slot: MaterialSlotRecord; startColor: Color }[] = [];
      for (const mesh of meshes) {
        const record = this.#ensureClonedRecord(mesh, "color");
        if (!record) continue;
        for (const slot of record.slots) {
          if (isColorCapable(slot.material)) {
            slots.push({ slot, startColor: slot.material.color.clone() });
          }
        }
      }
      return slots.length > 0 ? { property: "color", targetColor: new Color(motion.color), slots } : null;
    }

    if (motion.property === "highlight") {
      if (!motion.color) return null;
      const slots: { slot: MaterialSlotRecord; startEmissive: Color; startEmissiveIntensity: number }[] = [];
      for (const mesh of meshes) {
        const record = this.#ensureClonedRecord(mesh, "highlight");
        if (!record) continue;
        for (const slot of record.slots) {
          if (isEmissiveCapable(slot.material)) {
            slots.push({
              slot,
              startEmissive: slot.material.emissive.clone(),
              startEmissiveIntensity: slot.material.emissiveIntensity
            });
          }
        }
      }
      return slots.length > 0
        ? {
          property: "highlight",
          targetEmissive: new Color(motion.color),
          targetEmissiveIntensity: motion.emissiveIntensity ?? 1,
          slots
        }
        : null;
    }

    if (motion.opacity === undefined) return null;
    const slots: { slot: MaterialSlotRecord; startOpacity: number }[] = [];
    for (const mesh of meshes) {
      const record = this.#ensureClonedRecord(mesh, "opacity");
      if (!record) continue;
      for (const slot of record.slots) {
        if (typeof slot.material.opacity === "number") {
          slots.push({ slot, startOpacity: slot.material.opacity });
        }
      }
    }
    return slots.length > 0 ? { property: "opacity", targetOpacity: motion.opacity, slots } : null;
  }

  applyTrack(track: ActiveMaterialMotionTrack, progress: number, options: ApplyMaterialTrackOptions): void {
    const t = Math.min(Math.max(progress, 0), 1);
    if (track.property === "color") {
      for (const entry of track.slots) {
        const material = entry.slot.material;
        if (!isColorCapable(material)) continue;
        if (options.resetToBase && entry.slot.baseColor) {
          material.color.copy(entry.slot.baseColor);
          continue;
        }
        const from = options.useBaseAsStart && entry.slot.baseColor ? entry.slot.baseColor : entry.startColor;
        material.color.copy(from).lerp(track.targetColor, t);
      }
      return;
    }

    if (track.property === "highlight") {
      for (const entry of track.slots) {
        const material = entry.slot.material;
        if (!isEmissiveCapable(material)) continue;
        if (options.resetToBase && entry.slot.baseEmissive && entry.slot.baseEmissiveIntensity !== null) {
          material.emissive.copy(entry.slot.baseEmissive);
          material.emissiveIntensity = entry.slot.baseEmissiveIntensity;
          continue;
        }
        const fromColor = options.useBaseAsStart && entry.slot.baseEmissive ? entry.slot.baseEmissive : entry.startEmissive;
        const fromIntensity = options.useBaseAsStart && entry.slot.baseEmissiveIntensity !== null
          ? entry.slot.baseEmissiveIntensity
          : entry.startEmissiveIntensity;
        material.emissive.copy(fromColor).lerp(track.targetEmissive, t);
        material.emissiveIntensity = fromIntensity + (track.targetEmissiveIntensity - fromIntensity) * t;
      }
      return;
    }

    for (const entry of track.slots) {
      const material = entry.slot.material;
      const fromOpacity = options.useBaseAsStart ? entry.slot.baseOpacity : entry.startOpacity;
      const nextOpacity = options.resetToBase
        ? entry.slot.baseOpacity
        : fromOpacity + (track.targetOpacity - fromOpacity) * t;
      const nextTransparent = options.resetToBase
        ? entry.slot.baseTransparent
        : entry.slot.baseTransparent || nextOpacity < 1;
      material.opacity = nextOpacity;
      if (material.transparent !== nextTransparent) {
        material.transparent = nextTransparent;
        material.needsUpdate = true;
      }
    }
  }

  setPropertyValue(
    nodeId: string,
    root: Object3D,
    property: "color" | "opacity",
    value: string | number
  ): boolean {
    const meshes = this.#collectMeshes(nodeId, root);
    let applied = false;
    if (property === "color") {
      if (typeof value !== "string") return false;
      const targetColor = new Color(value);
      for (const mesh of meshes) {
        const record = this.#ensureClonedRecord(mesh, "color");
        if (!record) continue;
        for (const slot of record.slots) {
          if (isColorCapable(slot.material)) {
            slot.material.color.copy(targetColor);
            applied = true;
          }
        }
      }
      return applied;
    }

    if (typeof value !== "number" || !Number.isFinite(value)) return false;
    const nextOpacity = Math.min(Math.max(value, 0), 1);
    for (const mesh of meshes) {
      const record = this.#ensureClonedRecord(mesh, "opacity");
      if (!record) continue;
      for (const slot of record.slots) {
        if (typeof slot.material.opacity === "number") {
          const nextTransparent = slot.baseTransparent || nextOpacity < 1;
          slot.material.opacity = nextOpacity;
          if (slot.material.transparent !== nextTransparent) {
            slot.material.transparent = nextTransparent;
            slot.material.needsUpdate = true;
          }
          applied = true;
        }
      }
    }
    return applied;
  }

  restoreProperty(nodeId: string, root: Object3D, property: NodeMotionMaterialProperty): void {
    const meshes = this.#collectMeshes(nodeId, root);
    for (const mesh of meshes) {
      const record = this.#records.get(mesh);
      if (!record) continue;
      for (const slot of record.slots) {
        if (property === "color" && isColorCapable(slot.material) && slot.baseColor) {
          slot.material.color.copy(slot.baseColor);
        } else if (property === "highlight" && isEmissiveCapable(slot.material) && slot.baseEmissive && slot.baseEmissiveIntensity !== null) {
          slot.material.emissive.copy(slot.baseEmissive);
          slot.material.emissiveIntensity = slot.baseEmissiveIntensity;
        } else if (property === "opacity" && typeof slot.material.opacity === "number") {
          slot.material.opacity = slot.baseOpacity;
          if (slot.material.transparent !== slot.baseTransparent) {
            slot.material.transparent = slot.baseTransparent;
            slot.material.needsUpdate = true;
          }
        }
      }
    }
  }

  readLiveMaterialState(
    nodeId: string,
    root: Object3D
  ): { color?: string; highlightColor?: string; highlightIntensity?: number; opacity?: number } | null {
    const meshes = this.#collectMeshes(nodeId, root);
    let color: string | undefined;
    let highlightColor: string | undefined;
    let highlightIntensity: number | undefined;
    let opacity: number | undefined;
    for (const mesh of meshes) {
      const materials = toMaterialArray(mesh.material);
      for (const material of materials) {
        if (color === undefined && isColorCapable(material)) {
          color = `#${material.color.getHexString()}`;
        }
        if (highlightColor === undefined && isEmissiveCapable(material)) {
          highlightColor = `#${material.emissive.getHexString()}`;
          highlightIntensity = material.emissiveIntensity;
        }
        if (opacity === undefined && typeof material.opacity === "number") {
          opacity = material.opacity;
        }
      }
    }
    if (color === undefined && highlightColor === undefined && opacity === undefined) {
      return null;
    }
    return {
      ...(color !== undefined ? { color } : {}),
      ...(highlightColor !== undefined ? { highlightColor, highlightIntensity } : {}),
      ...(opacity !== undefined ? { opacity } : {})
    };
  }

  setHighlightValue(nodeId: string, root: Object3D, color: string, emissiveIntensity: number): boolean {
    const meshes = this.#collectMeshes(nodeId, root);
    const targetColor = new Color(color);
    let applied = false;
    for (const mesh of meshes) {
      const record = this.#ensureClonedRecord(mesh, "highlight");
      if (!record) continue;
      for (const slot of record.slots) {
        if (isEmissiveCapable(slot.material)) {
          slot.material.emissive.copy(targetColor);
          slot.material.emissiveIntensity = emissiveIntensity;
          applied = true;
        }
      }
    }
    return applied;
  }

  readAuthoredMaterialDefaults(nodeId: string, root: Object3D): { color?: string; opacity?: number } | null {
    const meshes = this.#collectMeshes(nodeId, root);
    let color: string | undefined;
    let opacity: number | undefined;
    for (const mesh of meshes) {
      const materials = toMaterialArray(this.#records.get(mesh)?.authoredMaterial ?? mesh.material);
      for (const material of materials) {
        if (color === undefined && isColorCapable(material)) {
          color = `#${material.color.getHexString()}`;
        }
        if (opacity === undefined && typeof material.opacity === "number") {
          opacity = material.opacity;
        }
        if (color !== undefined && opacity !== undefined) {
          return { color, opacity };
        }
      }
    }
    if (color === undefined && opacity === undefined) return null;
    return { ...(color !== undefined ? { color } : {}), ...(opacity !== undefined ? { opacity } : {}) };
  }

  restoreAll(): void {
    for (const [mesh, record] of [...this.#records]) {
      mesh.material = record.authoredMaterial;
      for (const material of record.ownedMaterials) {
        material.dispose();
      }
      this.#records.delete(mesh);
    }
  }

  #ensureClonedRecord(mesh: Mesh, property: NodeMotionMaterialProperty): MeshMotionMaterialRecord | null {
    const existing = this.#records.get(mesh);
    if (existing) {
      return existing;
    }
    const authoredMaterial = mesh.material;
    const sources = toMaterialArray(authoredMaterial);
    if (!sources.some((material) => materialSupportsProperty(material, property))) {
      return null;
    }
    const ownedMaterials: Material[] = [];
    const slots: MaterialSlotRecord[] = [];
    for (const source of sources) {
      const clone = source.clone();
      ownedMaterials.push(clone);
      slots.push({
        material: clone,
        baseColor: isColorCapable(source) ? source.color.clone() : null,
        baseEmissive: isEmissiveCapable(source) ? source.emissive.clone() : null,
        baseEmissiveIntensity: isEmissiveCapable(source) ? source.emissiveIntensity : null,
        baseOpacity: source.opacity,
        baseTransparent: source.transparent
      });
    }
    mesh.material = Array.isArray(authoredMaterial) ? ownedMaterials : ownedMaterials[0]!;
    const record: MeshMotionMaterialRecord = {
      authoredMaterial,
      ownedMaterials,
      slots
    };
    this.#records.set(mesh, record);
    return record;
  }

  #collectMeshes(nodeId: string, root: Object3D): Mesh[] {
    const meshes: Mesh[] = [];
    const visit = (object: Object3D): void => {
      if (object !== root && this.#objects.getLinkedNodeIds(object).some((linkedId) =>
        linkedId !== nodeId && this.#objects.getTarget(linkedId)?.kind === "object"
      )) {
        return;
      }
      if (isMeshWithMaterial(object)) {
        meshes.push(object);
      }
      for (const child of object.children) {
        visit(child);
      }
    };
    visit(root);
    return meshes;
  }
}

function isMeshWithMaterial(object: Object3D): object is Mesh {
  return Boolean((object as Mesh).isMesh && "material" in object && (object as Mesh).material);
}

function toMaterialArray(material: Material | Material[]): Material[] {
  return Array.isArray(material) ? material : [material];
}

function isColorCapable(material: Material): material is ColorCapableMaterial {
  const candidate = material as Partial<ColorCapableMaterial>;
  return Boolean(candidate.color && (candidate.color as Color).isColor);
}

function isEmissiveCapable(material: Material): material is EmissiveCapableMaterial {
  const candidate = material as Partial<EmissiveCapableMaterial>;
  return Boolean(
    candidate.emissive &&
    (candidate.emissive as Color).isColor &&
    typeof candidate.emissiveIntensity === "number"
  );
}

function materialSupportsProperty(material: Material, property: NodeMotionMaterialProperty): boolean {
  if (property === "color") return isColorCapable(material);
  if (property === "highlight") return isEmissiveCapable(material);
  return typeof material.opacity === "number";
}
