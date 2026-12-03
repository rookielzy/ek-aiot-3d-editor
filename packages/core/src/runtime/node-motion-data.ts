import { isBindableDeviceNode } from "../data-sources/bindings";
import { DATA_DEVICE_RUNNING_STATUS_KEY } from "../data-sources/device-response";
import type { EditorDataService } from "../data-sources/service";
import type { DataParameterValue } from "../data-sources/types";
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

type StandardMotionFieldReading =
  | { ok: true; value: DataParameterValue }
  | { ok: false };

/**
 * Bridges standard `deviceRealtime` readings from EditorDataService into
 * presentation-mode node motion real-time mappings and rising-edge
 * data-condition triggers, sharing per-connection requests with data display
 * cards and degrading safely on missing, null, or mismatched values.
 */
export class CoreNodeMotionDataController {
  readonly #getSnapshot: CoreNodeMotionDataControllerOptions["getSnapshot"];
  readonly #dataService: EditorDataService;
  readonly #unsubscribeSnapshot: (() => void) | null;
  readonly #channelUnsubscribes = new Map<string, () => void>();
  #sink: NodeMotionDataSink | null = null;
  #unsubscribeProjection: (() => void) | null = null;
  #unsubscribePresentation: (() => void) | null = null;
  #reconcilingChannels = false;
  #wasPresentationMode = false;
  #conditionStates = new Map<string, boolean>();
  #disposed = false;

  constructor(options: CoreNodeMotionDataControllerOptions) {
    this.#getSnapshot = options.getSnapshot;
    this.#dataService = options.dataService;
    this.#unsubscribeSnapshot = options.subscribeSnapshot?.(() => this.#handleSnapshotChange()) ?? null;
  }

  setSink(sink: NodeMotionDataSink | null): void {
    if (this.#disposed) return;
    const previousSink = this.#sink;
    this.#unsubscribeProjection?.();
    this.#unsubscribeProjection = null;
    this.#unsubscribePresentation?.();
    this.#unsubscribePresentation = null;
    this.#clearChannelSubscriptions();
    this.#conditionStates.clear();
    this.#sink = sink;
    this.#wasPresentationMode = false;
    if (!sink) {
      if (previousSink) {
        try {
          previousSink.setDataMotionMappings([]);
        } catch {
          // A disposed runtime already restored its own projection.
        }
      }
      return;
    }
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
    this.#clearChannelSubscriptions();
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
    this.#unsubscribeSnapshot?.();
  }

  #handleSnapshotChange(): void {
    if (this.#disposed || !this.#sink) return;
    if (!this.#sink.isPresentationMode()) {
      this.#clearChannelSubscriptions();
      return;
    }
    this.#reconcileChannelSubscriptions(this.#getSnapshot());
    this.#sync();
  }

  #handlePresentationModeChange(): void {
    if (this.#disposed) return;
    const presentationMode = Boolean(this.#sink?.isPresentationMode());
    const changed = presentationMode !== this.#wasPresentationMode;
    this.#wasPresentationMode = presentationMode;
    if (changed) {
      this.#conditionStates.clear();
    }
    if (presentationMode) {
      this.#reconcileChannelSubscriptions(this.#getSnapshot());
    } else {
      this.#clearChannelSubscriptions();
    }
    this.#sync();
  }

  #reconcileChannelSubscriptions(snapshot: SceneSnapshot): void {
    const desired = collectPresentationMotionConnectionIds(snapshot);
    this.#reconcilingChannels = true;
    try {
      for (const [connectionId, unsubscribe] of [...this.#channelUnsubscribes.entries()]) {
        if (!desired.has(connectionId)) {
          this.#channelUnsubscribes.delete(connectionId);
          unsubscribe();
        }
      }
      for (const connectionId of desired) {
        if (this.#channelUnsubscribes.has(connectionId)) continue;
        const unsubscribe = this.#dataService.subscribeDeviceRealtime(connectionId, () => {
          if (!this.#reconcilingChannels) {
            this.#sync();
          }
        });
        this.#channelUnsubscribes.set(connectionId, unsubscribe);
      }
    } finally {
      this.#reconcilingChannels = false;
    }
  }

  #clearChannelSubscriptions(): void {
    for (const [connectionId, unsubscribe] of [...this.#channelUnsubscribes.entries()]) {
      this.#channelUnsubscribes.delete(connectionId);
      unsubscribe();
    }
  }

  #sync(): void {
    if (this.#disposed || !this.#sink) return;
    const presentationMode = this.#sink.isPresentationMode();
    if (!presentationMode) {
      this.#conditionStates.clear();
      try {
        this.#sink.setDataMotionMappings([]);
      } catch {
        // A disposed runtime ignores updates until another runtime is mounted.
      }
      return;
    }

    const snapshot = this.#getSnapshot();
    const assignments: NodeMotionDataMappingAssignment[] = [];
    const activeConditionKeys = new Set<string>();
    const pendingTriggers: Array<{ key: string; nodeId: string; motionIndex: number }> = [];

    for (const node of Object.values(snapshot.nodes)) {
      if (!supportsNodeMotion(node)) continue;
      const motions = getNodeMotions(node);
      for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
        const motion = motions[motionIndex]!;
        if (motion.kind === "data-mapping") {
          const reading = readStandardMotionField(
            snapshot,
            this.#dataService,
            node.id,
            motion.sourceNodeId,
            motion.propertyKey
          );
          if (motion.property === "flow-color") {
            const target = resolveNodeMotionFlowTarget(node, motion.flowMotionId, "flow-color");
            const colorAllowed = Boolean(target && supportsNodeMotionFlowColorTarget(target.motion));
            const colorValue = reading.ok && colorAllowed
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
          const value = reading.ok && typeof reading.value === "number" && Number.isFinite(reading.value)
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
        if (motion.trigger?.kind === "data-condition") {
          const trigger = motion.trigger;
          const key = buildConditionTriggerKey(node.id, motionIndex, trigger);
          activeConditionKeys.add(key);
          const reading = readStandardMotionField(
            snapshot,
            this.#dataService,
            node.id,
            trigger.sourceNodeId,
            trigger.propertyKey
          );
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

function collectPresentationMotionConnectionIds(snapshot: SceneSnapshot): Set<string> {
  const connectionIds = new Set<string>();
  for (const node of Object.values(snapshot.nodes)) {
    if (!supportsNodeMotion(node)) continue;
    for (const motion of getNodeMotions(node)) {
      const ref = getNodeMotionDataBindingRef(motion);
      if (!ref) continue;
      const sourceNodeId = resolveNodeMotionDataSourceNodeId(snapshot, node.id, ref.sourceNodeId);
      if (!sourceNodeId) continue;
      const sourceNode = snapshot.nodes[sourceNodeId];
      if (!isBindableDeviceNode(sourceNode)) continue;
      if (sourceNode.kind === "imported" && sourceNode.remap?.status === "unresolved") continue;
      const binding = snapshot.dataSources.bindings[sourceNodeId];
      if (!binding) continue;
      const connection = snapshot.dataSources.connections[binding.connectionId];
      if (!connection?.deviceEndpoints?.deviceRealtime) continue;
      connectionIds.add(binding.connectionId);
    }
  }
  return connectionIds;
}

function readStandardMotionField(
  snapshot: SceneSnapshot,
  dataService: EditorDataService,
  nodeId: string,
  sourceNodeId: string | undefined,
  propertyKey: string
): StandardMotionFieldReading {
  if (!propertyKey) return { ok: false };
  const resolvedSourceId = resolveNodeMotionDataSourceNodeId(snapshot, nodeId, sourceNodeId);
  if (!resolvedSourceId) return { ok: false };
  const sourceNode = snapshot.nodes[resolvedSourceId];
  if (!isBindableDeviceNode(sourceNode)) return { ok: false };
  if (sourceNode.kind === "imported" && sourceNode.remap?.status === "unresolved") return { ok: false };
  const binding = snapshot.dataSources.bindings[resolvedSourceId];
  if (!binding) return { ok: false };
  const deviceState = dataService.getDeviceRealtime(binding.connectionId, binding.deviceId);
  if (deviceState.status !== "ready" || !deviceState.device) {
    return { ok: false };
  }
  const device = deviceState.device;
  if (propertyKey === DATA_DEVICE_RUNNING_STATUS_KEY) {
    if (!Number.isInteger(device.runningStatus)) return { ok: false };
    return { ok: true, value: device.runningStatus };
  }
  const field = device.data.find((entry) => entry.key === propertyKey);
  if (!field || field.value === null || field.value === undefined) {
    return { ok: false };
  }
  if (field.valueType === "number") {
    return typeof field.value === "number" && Number.isFinite(field.value)
      ? { ok: true, value: field.value }
      : { ok: false };
  }
  if (field.valueType === "boolean") {
    return typeof field.value === "boolean" ? { ok: true, value: field.value } : { ok: false };
  }
  if (field.valueType === "string") {
    return typeof field.value === "string" ? { ok: true, value: field.value } : { ok: false };
  }
  return { ok: false };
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
