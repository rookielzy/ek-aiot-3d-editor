import { readUsableObjectDataField, type UsableDataFieldResult } from "../data-sources/field-reading";
import type { EditorDataService } from "../data-sources/service";
import {
  cloneNodeMotion,
  evaluateNodeMotionDataCondition,
  evaluateNodeMotionDataMapping,
  evaluateNodeMotionFlowColorMapping,
  getNodeMotionDataBindingRef,
  getNodeMotions,
  resolveNodeMotionDataSourceNodeId,
  resolveNodeMotionFlowTarget,
  resolveNodeMotionPathTarget,
  supportsNodeMotion,
  supportsNodeMotionFlowColorTarget,
  type NodeMotionAxis,
  type NodeMotionDataConditionTrigger,
  type NodeMotionDataMappingProperty,
  type PathMotion
} from "../snapshot/node-motion";
import type { SceneSnapshot } from "../snapshot/types";

export interface NodeMotionDataMappingAssignment {
  nodeId: string;
  motionIndex: number;
  property: NodeMotionDataMappingProperty;
  axis?: NodeMotionAxis;
  pathMotion?: PathMotion | null;
  flowMotionId?: string;
  flowMotionIndex?: number | null;
  /** Mapped output value (degrees for rotation, scene units for position, 0-100 percent for path-progress, cycles/s for flow-speed), or null to restore base pose/speed. */
  value: number | null;
  /** Mapped `#rrggbb` color for flow-color, or null to restore base flow indicator color. */
  colorValue?: string | null;
}

export interface NodeMotionDataSink {
  isPresentationMode(): boolean;
  setDataMotionMappings(assignments: readonly NodeMotionDataMappingAssignment[]): void;
  triggerPresentationNode(nodeId: string, motionIndex: number): boolean;
  subscribeProjection?(subscriber: () => void): () => void;
  subscribePresentationMode?(subscriber: () => void): () => void;
}

export interface CoreNodeMotionDataControllerOptions {
  getSnapshot(): SceneSnapshot;
  dataService: EditorDataService;
  subscribeSnapshot?(listener: () => void): () => void;
}

/**
 * Bridges live device readings from EditorDataService into runtime node motion
 * real-time mappings and rising-edge data-condition triggers.
 */
export class CoreNodeMotionDataController {
  readonly #getSnapshot: CoreNodeMotionDataControllerOptions["getSnapshot"];
  readonly #dataService: EditorDataService;
  readonly #unsubscribeData: () => void;
  readonly #unsubscribeSnapshot: (() => void) | null;
  #sink: NodeMotionDataSink | null = null;
  #unsubscribeProjection: (() => void) | null = null;
  #unsubscribePresentation: (() => void) | null = null;
  #wasPresentationMode = false;
  #autoStartedPreview = false;
  #conditionStates = new Map<string, boolean>();
  #disposed = false;

  constructor(options: CoreNodeMotionDataControllerOptions) {
    this.#getSnapshot = options.getSnapshot;
    this.#dataService = options.dataService;
    this.#unsubscribeData = options.dataService.subscribeObjectData(() => this.#sync());
    this.#unsubscribeSnapshot = options.subscribeSnapshot?.(() => this.#sync()) ?? null;
  }

  setSink(sink: NodeMotionDataSink | null): void {
    if (this.#disposed) return;
    this.#unsubscribeProjection?.();
    this.#unsubscribeProjection = null;
    this.#unsubscribePresentation?.();
    this.#unsubscribePresentation = null;
    this.#sink = sink;
    this.#conditionStates.clear();
    if (!sink) {
      this.#wasPresentationMode = false;
      this.#stopAutoStartedPreview();
      return;
    }
    this.#wasPresentationMode = false;
    if (sink.subscribeProjection) {
      this.#unsubscribeProjection = sink.subscribeProjection(() => this.#sync());
    }
    if (sink.subscribePresentationMode) {
      this.#unsubscribePresentation = sink.subscribePresentationMode(() => this.#handlePresentationModeChange());
    }
    this.#handlePresentationModeChange();
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#conditionStates.clear();
    this.#stopAutoStartedPreview();
    try {
      this.#sink?.setDataMotionMappings([]);
    } catch {
      // A disposed runtime already restored its own projection.
    }
    this.#unsubscribeProjection?.();
    this.#unsubscribeProjection = null;
    this.#unsubscribePresentation?.();
    this.#unsubscribePresentation = null;
    this.#sink = null;
    this.#unsubscribeData();
    this.#unsubscribeSnapshot?.();
  }

  #stopAutoStartedPreview(): void {
    if (!this.#autoStartedPreview) return;
    this.#autoStartedPreview = false;
    this.#dataService.stopPreview();
  }

  #handlePresentationModeChange(): void {
    if (this.#disposed) return;
    const presentationMode = Boolean(this.#sink?.isPresentationMode());
    const changed = presentationMode !== this.#wasPresentationMode;
    this.#wasPresentationMode = presentationMode;
    if (changed) {
      this.#conditionStates.clear();
      if (presentationMode) {
        const dataState = this.#dataService.getObjectDataState();
        const snapshot = this.#getSnapshot();
        if (
          !dataState.preview.enabled &&
          this.#dataService.getState().executorAvailable &&
          hasEnabledDataLinkedMotion(snapshot)
        ) {
          this.#autoStartedPreview = true;
          void this.#dataService.startPreview();
        }
      } else {
        this.#stopAutoStartedPreview();
      }
    }
    this.#sync();
  }

  #sync(): void {
    if (this.#disposed || !this.#sink) return;
    const snapshot = this.#getSnapshot();
    const dataState = this.#dataService.getObjectDataState();
    const presentationMode = this.#sink.isPresentationMode();

    if (!dataState.preview.enabled) {
      this.#autoStartedPreview = false;
      this.#conditionStates.clear();
    }

    const assignments: NodeMotionDataMappingAssignment[] = [];
    const activeConditionKeys = new Set<string>();
    const pendingTriggers: { key: string; nodeId: string; motionIndex: number }[] = [];

    for (const node of Object.values(snapshot.nodes)) {
      if (!supportsNodeMotion(node)) continue;
      const motions = getNodeMotions(node);
      for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
        const motion = motions[motionIndex]!;
        if (motion.kind === "data-mapping") {
          if (!presentationMode && !dataState.preview.enabled) {
            continue;
          }
          const reading = dataState.preview.enabled
            ? readMotionField(snapshot, dataState, node.id, motion.sourceNodeId, motion.propertyKey)
            : null;
          if (motion.property === "flow-color") {
            const target = resolveNodeMotionFlowTarget(node, motion.flowMotionId, "flow-color");
            const colorAllowed = Boolean(target && supportsNodeMotionFlowColorTarget(target.motion));
            const colorValue = reading?.ok && colorAllowed
              ? evaluateNodeMotionFlowColorMapping(motion, reading.value)
              : null;
            assignments.push({
              nodeId: node.id,
              motionIndex,
              property: motion.property,
              ...(target?.motion.id !== undefined ? { flowMotionId: target.motion.id } : {}),
              flowMotionIndex: target?.motionIndex ?? null,
              value: null,
              colorValue
            });
            continue;
          }
          const value = reading?.ok && typeof reading.value === "number" && Number.isFinite(reading.value)
            ? evaluateNodeMotionDataMapping(motion, reading.value)
            : null;
          if (motion.property === "flow-speed") {
            const target = resolveNodeMotionFlowTarget(node, motion.flowMotionId, "flow-speed");
            assignments.push({
              nodeId: node.id,
              motionIndex,
              property: motion.property,
              ...(target?.motion.id !== undefined ? { flowMotionId: target.motion.id } : {}),
              flowMotionIndex: target?.motionIndex ?? null,
              value: target ? value : null
            });
          } else if (motion.property === "path-progress") {
            const resolvedPath = resolveNodeMotionPathTarget(node, motion.pathMotionId);
            const pathMotion = resolvedPath ? (cloneNodeMotion(resolvedPath) as PathMotion) : null;
            assignments.push({
              nodeId: node.id,
              motionIndex,
              property: motion.property,
              pathMotion,
              value: pathMotion ? value : null
            });
          } else {
            assignments.push({
              nodeId: node.id,
              motionIndex,
              property: motion.property,
              axis: motion.axis,
              value
            });
          }
          continue;
        }
        if (presentationMode && dataState.preview.enabled && motion.trigger?.kind === "data-condition") {
          const trigger = motion.trigger;
          const key = buildConditionTriggerKey(node.id, motionIndex, trigger);
          activeConditionKeys.add(key);
          const reading = readMotionField(snapshot, dataState, node.id, trigger.sourceNodeId, trigger.propertyKey);
          if (reading.ok) {
            const matched = evaluateNodeMotionDataCondition(trigger, reading.value);
            const previous = this.#conditionStates.get(key);
            if (!matched) {
              this.#conditionStates.set(key, false);
            } else if (previous !== true) {
              pendingTriggers.push({ key, nodeId: node.id, motionIndex });
            }
          }
        }
      }
    }

    for (const key of [...this.#conditionStates.keys()]) {
      if (!activeConditionKeys.has(key)) {
        this.#conditionStates.delete(key);
      }
    }

    try {
      this.#sink.setDataMotionMappings(assignments);
      for (const trigger of pendingTriggers) {
        if (this.#sink.triggerPresentationNode(trigger.nodeId, trigger.motionIndex)) {
          this.#conditionStates.set(trigger.key, true);
        }
      }
    } catch {
      // A disposed runtime ignores updates until another runtime is mounted.
    }
  }
}

function hasEnabledDataLinkedMotion(snapshot: SceneSnapshot): boolean {
  for (const node of Object.values(snapshot.nodes)) {
    if (!supportsNodeMotion(node)) continue;
    for (const motion of getNodeMotions(node)) {
      const ref = getNodeMotionDataBindingRef(motion);
      if (!ref) continue;
      const sourceNodeId = resolveNodeMotionDataSourceNodeId(snapshot, node.id, ref.sourceNodeId);
      if (sourceNodeId && snapshot.dataSources.bindings[sourceNodeId]?.enabled) {
        return true;
      }
    }
  }
  return false;
}

function readMotionField(
  snapshot: SceneSnapshot,
  dataState: ReturnType<EditorDataService["getObjectDataState"]>,
  nodeId: string,
  sourceNodeId: string | undefined,
  propertyKey: string
): UsableDataFieldResult {
  const resolvedSourceId = resolveNodeMotionDataSourceNodeId(snapshot, nodeId, sourceNodeId);
  const binding = resolvedSourceId ? snapshot.dataSources.bindings[resolvedSourceId] : undefined;
  const runtime = resolvedSourceId ? dataState.objects[resolvedSourceId] ?? null : null;
  return readUsableObjectDataField(binding, runtime, propertyKey);
}

function buildConditionTriggerKey(
  nodeId: string,
  motionIndex: number,
  trigger: NodeMotionDataConditionTrigger
): string {
  return JSON.stringify([
    nodeId,
    motionIndex,
    trigger.sourceNodeId ?? null,
    trigger.propertyKey,
    trigger.operator,
    trigger.value,
    trigger.max ?? null
  ]);
}
