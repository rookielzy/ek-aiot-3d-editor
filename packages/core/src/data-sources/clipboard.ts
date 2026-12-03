import type { SceneSnapshot } from "../snapshot/types";
import { isPlainRecord } from "../snapshot/json";
import { findObjectNodeId } from "../snapshot/nodes";
import {
  createDataConnectionId,
  createUniqueDataConnectionName
} from "./defaults";
import type {
  DataConnection,
  NodeDeviceBinding,
  SceneDataSources
} from "./types";

/**
 * Durable data configuration carried by node clipboards. Bindings are keyed by
 * their source node ID (`object` or `imported`); paste remaps each key onto the
 * pasted node ID.
 */
export function collectClipboardDataSourcesForNodes(
  snapshot: Pick<SceneSnapshot, "dataSources">,
  nodeIds: readonly string[]
): SceneDataSources {
  const bindings: Record<string, NodeDeviceBinding> = {};
  const connectionIds = new Set<string>();
  for (const nodeId of nodeIds) {
    const binding = snapshot.dataSources.bindings[nodeId];
    if (!binding) {
      continue;
    }
    bindings[nodeId] = {
      nodeId: binding.nodeId,
      connectionId: binding.connectionId,
      deviceId: binding.deviceId
    };
    connectionIds.add(binding.connectionId);
  }

  return buildClipboardFragment(snapshot, connectionIds, bindings);
}

/**
 * Durable data configuration carried by object-only clipboards. Bindings are
 * keyed by source object ID for transport; paste resolves each key to the
 * pasted object node ID.
 */
export function collectClipboardDataSources(
  snapshot: Pick<SceneSnapshot, "dataSources" | "nodes">,
  objectIds: readonly string[]
): SceneDataSources {
  const bindings: Record<string, NodeDeviceBinding> = {};
  const connectionIds = new Set<string>();
  for (const objectId of objectIds) {
    const nodeId = findObjectNodeId(snapshot, objectId);
    const binding = nodeId ? snapshot.dataSources.bindings[nodeId] : undefined;
    if (!binding) {
      continue;
    }
    bindings[objectId] = {
      nodeId: binding.nodeId,
      connectionId: binding.connectionId,
      deviceId: binding.deviceId
    };
    connectionIds.add(binding.connectionId);
  }

  return buildClipboardFragment(snapshot, connectionIds, bindings);
}

function buildClipboardFragment(
  snapshot: Pick<SceneSnapshot, "dataSources">,
  connectionIds: ReadonlySet<string>,
  bindings: Record<string, NodeDeviceBinding>
): SceneDataSources {
  const connections: Record<string, DataConnection> = {};
  for (const connectionId of connectionIds) {
    const connection = snapshot.dataSources.connections[connectionId];
    if (connection) {
      connections[connectionId] = cloneJson(connection);
    }
  }
  return { connections, bindings };
}

/**
 * Merge a clipboard fragment into the target data sources. Structurally
 * identical target connections (matching URL, auth ref, headers, timeout, and
 * deviceEndpoints) are reused; conflicting definitions receive fresh IDs and
 * unique names. Binding keys are remapped onto the pasted model node IDs.
 */
export function applyClipboardDataSources(
  snapshot: Pick<SceneSnapshot, "dataSources">,
  fragment: SceneDataSources,
  nodeIdMap: Record<string, string>
): SceneDataSources {
  const connections = { ...snapshot.dataSources.connections };
  const bindings = { ...snapshot.dataSources.bindings };
  const connectionIdMap = new Map<string, string>();

  for (const sourceId of Object.keys(fragment.connections).sort()) {
    assertSafeId(sourceId, "connection");
    const source = fragment.connections[sourceId];
    if (!isPlainRecord(source)) {
      throw new Error(`Clipboard connection ${sourceId} is invalid.`);
    }
    const existingById = connections[sourceId];
    if (existingById && connectionStructuresEqual(existingById, source)) {
      connectionIdMap.set(sourceId, sourceId);
      continue;
    }
    const existingByStructure = Object.values(connections)
      .sort((left, right) => left.id.localeCompare(right.id))
      .find((candidate) => connectionStructuresEqual(candidate, source));
    if (existingByStructure) {
      connectionIdMap.set(sourceId, existingByStructure.id);
      continue;
    }
    const id = existingById ? createDataConnectionId(connections) : sourceId;
    const name = uniqueConnectionName(connections, source.name);
    connections[id] = { ...cloneJson(source), id, name };
    connectionIdMap.set(sourceId, id);
  }

  for (const [sourceKey, binding] of Object.entries(fragment.bindings)) {
    assertSafeId(sourceKey, "binding");
    const nodeId = nodeIdMap[sourceKey];
    if (!nodeId) {
      continue;
    }
    const connectionId = connectionIdMap.get(binding.connectionId);
    if (!connectionId) {
      throw new Error(`Clipboard binding ${sourceKey} references an unknown connection.`);
    }
    bindings[nodeId] = {
      nodeId,
      connectionId,
      deviceId: binding.deviceId
    };
  }

  return { connections, bindings };
}

function uniqueConnectionName(
  connections: Record<string, DataConnection>,
  desiredName: string
): string {
  return createUniqueDataConnectionName(
    Object.values(connections).map((connection) => connection.name),
    desiredName
  );
}

function connectionStructuresEqual(left: DataConnection, right: DataConnection): boolean {
  return structuresEqual(
    {
      baseUrl: left.baseUrl,
      auth: left.auth,
      headers: left.headers,
      timeoutMs: left.timeoutMs,
      deviceEndpoints: normalizeDeviceEndpoints(left.deviceEndpoints)
    },
    {
      baseUrl: right.baseUrl,
      auth: right.auth,
      headers: right.headers,
      timeoutMs: right.timeoutMs,
      deviceEndpoints: normalizeDeviceEndpoints(right.deviceEndpoints)
    }
  );
}

function normalizeDeviceEndpoints(
  endpoints: DataConnection["deviceEndpoints"]
): Record<string, unknown> {
  if (!endpoints) {
    return {};
  }
  const normalized: Record<string, unknown> = {};
  if (endpoints.deviceList !== undefined) {
    normalized.deviceList = endpoints.deviceList;
  }
  if (endpoints.deviceRealtime !== undefined) {
    normalized.deviceRealtime = endpoints.deviceRealtime;
  }
  return normalized;
}

function structuresEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) &&
      left.length === right.length &&
      left.every((entry, index) => structuresEqual(entry, right[index]));
  }
  if (isPlainRecord(left) && isPlainRecord(right)) {
    const leftKeys = Object.keys(left);
    if (leftKeys.length !== Object.keys(right).length) {
      return false;
    }
    return leftKeys.every((key) =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      structuresEqual(left[key], right[key])
    );
  }
  return false;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assertSafeId(id: string, kind: "connection" | "binding"): void {
  if (!id || id === "__proto__" || id === "constructor" || id === "prototype") {
    throw new Error(`Clipboard ${kind} id is invalid.`);
  }
}
