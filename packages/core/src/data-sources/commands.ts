import type { CreateDataConnectionCommand, DuplicateDataConnectionCommand, DeleteDataConnectionCommand, UpdateDataConnectionCommand } from "../commands/types";
import type { SceneSnapshot } from "../snapshot/types";
import { createUniqueDataConnectionName, isDataConnectionNameTaken } from "./defaults";
import type {
  DataConnectionDraft,
  DataConnectionInput,
  DataConnectionProblem,
  DataDeviceEndpointKind,
  DataDeviceEndpointRequest
} from "./types";
import { validateDataConnectionDraft } from "./validation";
import { countDataConnectionReferences } from "./workspace";

export type DataConnectionCommand =
  | CreateDataConnectionCommand
  | UpdateDataConnectionCommand
  | DuplicateDataConnectionCommand
  | DeleteDataConnectionCommand;

export type DataConnectionCommandBuildResult =
  | { ok: true; command: DataConnectionCommand }
  | { ok: false; problems: DataConnectionProblem[] };

export interface SaveDataConnectionOptions {
  connectionId?: string | null;
}

export function buildSaveDataConnectionCommand(
  snapshot: Pick<SceneSnapshot, "dataSources">,
  draft: DataConnectionInput | DataConnectionDraft,
  options: SaveDataConnectionOptions = {}
): DataConnectionCommandBuildResult {
  const connectionId = options.connectionId ?? null;
  if (connectionId && !snapshot.dataSources.connections[connectionId]) {
    return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  }

  const validation = validateDataConnectionDraft(snapshot, draft, { connectionId });
  if (!validation.ok || !validation.value) {
    return { ok: false, problems: validation.problems };
  }

  if (connectionId) {
    return {
      ok: true,
      command: {
        type: "update-data-connection",
        connectionId,
        connection: validation.value
      }
    };
  }

  const requestedId = "id" in draft && typeof draft.id === "string" ? draft.id.trim() : "";
  if (requestedId && snapshot.dataSources.connections[requestedId]) {
    return {
      ok: false,
      problems: [{
        field: "connection",
        code: "command-failed",
        message: `Connection ${requestedId} already exists.`
      }]
    };
  }

  return {
    ok: true,
    command: {
      type: "create-data-connection",
      connection: {
        ...validation.value,
        ...(requestedId ? { id: requestedId } : {})
      }
    }
  };
}

export function buildDuplicateDataConnectionCommand(
  snapshot: Pick<SceneSnapshot, "dataSources">,
  connectionId: string,
  options: { id?: string; name?: string } = {}
): DataConnectionCommandBuildResult {
  const source = snapshot.dataSources.connections[connectionId];
  if (!source) {
    return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  }

  const requestedName = options.name?.trim();
  if (requestedName && isDataConnectionNameTaken(
    Object.values(snapshot.dataSources.connections),
    requestedName
  )) {
    return {
      ok: false,
      problems: [{
        field: "name",
        code: "name-duplicate",
        message: `Connection name "${requestedName}" is already in use.`
      }]
    };
  }

  const name = requestedName || createUniqueDataConnectionName(
    Object.values(snapshot.dataSources.connections).map((connection) => connection.name),
    `${source.name} copy`
  );
  const id = options.id?.trim();
  if (id && snapshot.dataSources.connections[id]) {
    return {
      ok: false,
      problems: [{
        field: "connection",
        code: "command-failed",
        message: `Connection ${id} already exists.`
      }]
    };
  }

  return {
    ok: true,
    command: {
      type: "duplicate-data-connection",
      connectionId,
      ...(id ? { id } : {}),
      name
    }
  };
}

export function buildSaveDataDeviceEndpointCommand(
  snapshot: Pick<SceneSnapshot, "dataSources">,
  connectionId: string,
  kind: DataDeviceEndpointKind,
  request: DataDeviceEndpointRequest
): DataConnectionCommandBuildResult {
  const connection = snapshot.dataSources.connections[connectionId];
  if (!connection) return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  return buildSaveDataConnectionCommand(snapshot, {
    ...connection,
    deviceEndpoints: { ...connection.deviceEndpoints, [kind]: request }
  }, { connectionId });
}

export function buildDeleteDataConnectionCommand(
  snapshot: Pick<SceneSnapshot, "dataSources"> & Partial<Pick<SceneSnapshot, "nodes">>,
  connectionId: string
): DataConnectionCommandBuildResult {
  if (!snapshot.dataSources.connections[connectionId]) {
    return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  }

  const counts = countDataConnectionReferences(snapshot.dataSources, connectionId, snapshot.nodes);
  if (counts.queryCount > 0 || counts.bindingCount > 0 || counts.dataDisplayCount > 0) {
    return {
      ok: false,
      problems: [{
        field: "connection",
        code: "connection-in-use",
        message: formatConnectionInUseMessage(connectionId, counts)
      }]
    };
  }

  return {
    ok: true,
    command: {
      type: "delete-data-connection",
      connectionId
    }
  };
}

function formatConnectionInUseMessage(
  connectionId: string,
  counts: { queryCount: number; bindingCount: number; dataDisplayCount: number }
): string {
  const parts: string[] = [];
  if (counts.queryCount > 0) {
    parts.push(`${counts.queryCount} queries`);
  }
  if (counts.dataDisplayCount > 0) {
    parts.push(counts.dataDisplayCount === 1 ? "1 data display card" : `${counts.dataDisplayCount} data display cards`);
  }
  if (parts.length === 0) {
    parts.push(`${counts.bindingCount} bindings`);
  }
  return `Connection ${connectionId} is used by ${parts.join(" and ")}.`;
}

function connectionNotFoundProblem(connectionId: string): DataConnectionProblem {
  return {
    field: "connection",
    code: "connection-not-found",
    message: `Connection ${connectionId} does not exist.`
  };
}
