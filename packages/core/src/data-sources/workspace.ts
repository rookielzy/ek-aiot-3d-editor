import type { SceneSnapshot } from "../snapshot/types";
import type {
  DataConnectionAuth,
  DataConnectionReferenceCounts,
  DataCredentialDescriptor,
  DataQueryReferenceCounts,
  SceneDataSources
} from "./types";

export interface DataQueryListItem {
  id: string;
  connectionId: string;
  name: string;
  method: "GET" | "POST";
  path: string;
  mode: "array" | "single";
  propertyCount: number;
  bindingCount: number;
  referenced: boolean;
}

export interface DataConnectionListItem {
  id: string;
  name: string;
  baseUrl: string;
  authKind: DataConnectionAuth["kind"];
  credentialRef: string | null;
  credentialHeaderName: string | null;
  credentialLabel: string | null;
  credentialAvailable: boolean | null;
  timeoutMs: number;
  headerCount: number;
  queryCount: number;
  bindingCount: number;
  dataDisplayCount: number;
  referenced: boolean;
  missingCredential: boolean;
  queries: DataQueryListItem[];
}

export interface DataSourcesWorkspaceModel {
  connections: DataConnectionListItem[];
  totalCount: number;
  empty: boolean;
  referencedCount: number;
  missingCredentialCount: number;
}

export interface BuildDataSourcesWorkspaceOptions {
  credentials?: readonly DataCredentialDescriptor[];
}

export interface FilterDataConnectionsOptions {
  query?: string;
}

export function buildDataSourcesWorkspaceModel(
  snapshot: Pick<SceneSnapshot, "dataSources"> & Partial<Pick<SceneSnapshot, "nodes">>,
  options: BuildDataSourcesWorkspaceOptions = {}
): DataSourcesWorkspaceModel {
  const credentialsByRef = new Map((options.credentials ?? []).map((credential) => [credential.ref, credential]));
  const connections = Object.values(snapshot.dataSources.connections)
    .map((connection): DataConnectionListItem => {
      const counts = countDataConnectionReferences(snapshot.dataSources, connection.id, snapshot.nodes);
      const credentialRef = connection.auth.kind === "none" ? null : connection.auth.credentialRef;
      const credential = credentialRef ? credentialsByRef.get(credentialRef) : undefined;
      const credentialAvailable = credentialRef ? Boolean(credential?.available) : null;

      return {
        id: connection.id,
        name: connection.name,
        baseUrl: connection.baseUrl,
        authKind: connection.auth.kind,
        credentialRef,
        credentialHeaderName: connection.auth.kind === "api-key" ? connection.auth.headerName : null,
        credentialLabel: credential?.label ?? null,
        credentialAvailable,
        timeoutMs: connection.timeoutMs,
        headerCount: Object.keys(connection.headers).length,
        queryCount: counts.queryCount,
        bindingCount: counts.bindingCount,
        dataDisplayCount: counts.dataDisplayCount,
        referenced: counts.queryCount > 0 || counts.bindingCount > 0 || counts.dataDisplayCount > 0,
        missingCredential: credentialRef !== null && !credentialAvailable,
        queries: buildDataQueryList(snapshot.dataSources, connection.id)
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));

  return {
    connections,
    totalCount: connections.length,
    empty: connections.length === 0,
    referencedCount: connections.filter((connection) => connection.referenced).length,
    missingCredentialCount: connections.filter((connection) => connection.missingCredential).length
  };
}

export function countDataConnectionReferences(
  dataSources: Pick<SceneDataSources, "queries" | "bindings">,
  connectionId: string,
  nodes?: SceneSnapshot["nodes"]
): DataConnectionReferenceCounts {
  const queryIds = new Set(
    Object.values(dataSources.queries)
      .filter((query) => query.connectionId === connectionId)
      .map((query) => query.id)
  );
  const dataDisplayCount = nodes
    ? Object.values(nodes).filter(
        (node) => node.kind === "data-display" && node.source.connectionId === connectionId
      ).length
    : 0;
  return {
    queryCount: queryIds.size,
    bindingCount: Object.values(dataSources.bindings).filter((binding) => queryIds.has(binding.queryId)).length,
    dataDisplayCount
  };
}

export function countDataQueryReferences(
  dataSources: Pick<SceneDataSources, "bindings">,
  queryId: string
): DataQueryReferenceCounts {
  return {
    bindingCount: Object.values(dataSources.bindings).filter((binding) => binding.queryId === queryId).length
  };
}

export function buildDataQueryList(
  dataSources: Pick<SceneDataSources, "queries" | "bindings">,
  connectionId: string
): DataQueryListItem[] {
  return Object.values(dataSources.queries)
    .filter((query) => query.connectionId === connectionId)
    .map((query): DataQueryListItem => {
      const counts = countDataQueryReferences(dataSources, query.id);
      return {
        id: query.id,
        connectionId: query.connectionId,
        name: query.name,
        method: query.method,
        path: query.path,
        mode: query.mapping.mode,
        propertyCount: query.mapping.properties.length,
        bindingCount: counts.bindingCount,
        referenced: counts.bindingCount > 0
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function filterDataConnectionItems(
  connections: readonly DataConnectionListItem[],
  options: FilterDataConnectionsOptions = {}
): DataConnectionListItem[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  if (!query) {
    return [...connections];
  }
  return connections.filter((connection) => [
    connection.name,
    connection.baseUrl,
    connection.credentialRef ?? "",
    connection.credentialHeaderName ?? "",
    connection.credentialLabel ?? "",
    connection.authKind
  ].some((value) => value.toLowerCase().includes(query)));
}
