import type { NodeId, SceneDataDisplayNode, SceneSnapshot } from "../snapshot/types";
import type { DataConnectionId, NodeDeviceBinding } from "./types";

export interface DataBindingReference {
  nodeId: NodeId;
  nodeName: string;
  nodeKind: "object" | "imported" | "unknown";
  ownerObjectId?: string;
  connectionId: DataConnectionId;
  deviceId: string;
}

export interface DataDisplayReference {
  nodeId: NodeId;
  name: string;
  deviceId: string;
  fieldKey: string | null;
}

export interface DataConnectionReferenceModel {
  connectionId: DataConnectionId;
  bindings: readonly DataBindingReference[];
  dataDisplays: readonly DataDisplayReference[];
}

type BindingSnapshot = Pick<SceneSnapshot, "dataSources">;
type ReferenceSnapshot = Pick<SceneSnapshot, "dataSources" | "nodes">;

/** Look up the durable device binding for one model node, if any. */
export function getNodeDeviceBinding(
  snapshot: BindingSnapshot,
  nodeId: NodeId
): NodeDeviceBinding | null {
  return snapshot.dataSources.bindings[nodeId] ?? null;
}

/** List every durable node device binding in deterministic node-ID order. */
export function listNodeDeviceBindings(
  snapshot: BindingSnapshot
): NodeDeviceBinding[] {
  return Object.values(snapshot.dataSources.bindings)
    .sort((left, right) => left.nodeId.localeCompare(right.nodeId));
}

/** Reverse-lookup all model node IDs currently bound to one data source device. */
export function findBoundNodeIdsByDevice(
  snapshot: BindingSnapshot,
  connectionId: DataConnectionId,
  deviceId: string
): NodeId[] {
  return Object.values(snapshot.dataSources.bindings)
    .filter((binding) => binding.connectionId === connectionId && binding.deviceId === deviceId)
    .map((binding) => binding.nodeId)
    .sort((left, right) => left.localeCompare(right));
}

/** Reverse references for one connection: its bound model nodes and data display cards. */
export function buildDataConnectionReferenceModel(
  snapshot: ReferenceSnapshot,
  connectionId: DataConnectionId
): DataConnectionReferenceModel {
  const bindings = Object.values(snapshot.dataSources.bindings)
    .filter((binding) => binding.connectionId === connectionId)
    .sort((left, right) => left.nodeId.localeCompare(right.nodeId))
    .map((binding) => toBindingReference(snapshot, binding));
  const dataDisplays = Object.values(snapshot.nodes)
    .filter((node): node is SceneDataDisplayNode => node.kind === "data-display" && node.source.connectionId === connectionId)
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((node): DataDisplayReference => ({
      nodeId: node.id,
      name: node.name,
      deviceId: node.source.deviceId,
      fieldKey: node.source.fieldKey
    }));

  return {
    connectionId,
    bindings,
    dataDisplays
  };
}

function toBindingReference(snapshot: ReferenceSnapshot, binding: NodeDeviceBinding): DataBindingReference {
  const node = snapshot.nodes[binding.nodeId];
  if (node?.kind === "object") {
    return {
      nodeId: binding.nodeId,
      nodeName: node.name,
      nodeKind: "object",
      connectionId: binding.connectionId,
      deviceId: binding.deviceId
    };
  }
  if (node?.kind === "imported") {
    return {
      nodeId: binding.nodeId,
      nodeName: node.name,
      nodeKind: "imported",
      ownerObjectId: node.ownerObjectId,
      connectionId: binding.connectionId,
      deviceId: binding.deviceId
    };
  }
  return {
    nodeId: binding.nodeId,
    nodeName: binding.nodeId,
    nodeKind: "unknown",
    connectionId: binding.connectionId,
    deviceId: binding.deviceId
  };
}
