import { useCallback, useEffect, useMemo, useState } from "react";
import {
  formatDeviceRealtimeField,
  type DataDeviceRealtimeItem,
  type DataDeviceRealtimeState,
  type Editor,
  type Problem,
  type SceneDataDisplayNode,
  type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import { useDeviceRealtimeSubscriptions } from "./use-device-realtime-subscriptions";

type RealtimeResult = { ok: true; devices: ReadonlyMap<string, DataDeviceRealtimeItem> } | { ok: false; message: string };

const SERVICE_UNAVAILABLE: RealtimeResult = { ok: false, message: "The editor does not provide device requests." };

export function useDataDisplayRealtime(editor: Editor, snapshot: SceneSnapshot) {
  const [browsing, setBrowsing] = useState<{ editor: Editor; connectionId: string } | null>(null);
  const service = editor.getDataService?.();
  const connectionMap = snapshot.dataSources.connections;
  const cards = useMemo(() =>
    Object.values(snapshot.nodes).filter((node): node is SceneDataDisplayNode => node.kind === "data-display"), [snapshot.nodes]);
  const activeConnectionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const card of cards) {
      if (connectionMap[card.source.connectionId]) {
        ids.add(card.source.connectionId);
      }
    }
    if (browsing?.editor === editor && connectionMap[browsing.connectionId]) {
      ids.add(browsing.connectionId);
    }
    return [...ids].sort();
  }, [browsing, cards, connectionMap, editor]);
  const realtimeStates = useDeviceRealtimeSubscriptions(service, activeConnectionIds);

  const browse = useCallback((connectionId: string | null) => {
    setBrowsing(connectionId === null ? null : { editor, connectionId });
  }, [editor]);

  const refresh = useCallback((id: string) => {
    void service?.refreshDeviceRealtime(id);
  }, [service]);

  const getResult = useCallback((id: string): RealtimeResult | undefined => {
    if (!connectionMap[id]) return undefined;
    if (!service) return SERVICE_UNAVAILABLE;
    const state = realtimeStates.get(id) ?? service.getDeviceRealtimeState(id);
    return toRealtimeResult(state);
  }, [connectionMap, realtimeStates, service]);

  useEffect(() => {
    const values = new Map<string, string>();
    const problems = new Map<string, Problem>();
    for (const card of cards) {
      const source = card.source;
      const result = getResult(source.connectionId);
      const value = formatDeviceRealtimeField(
        result?.ok ? result.devices.get(source.deviceId) : undefined, source.fieldKey, { includeUnit: false }
      );
      if (value !== null) values.set(card.id, value);
      const message = result?.ok === false ? result.message
        : connectionMap[source.connectionId] ? undefined : "The card's data source is unavailable.";
      if (message && !problems.has(source.connectionId)) {
        problems.set(source.connectionId, {
          id: `data-display-request:${source.connectionId}`,
          code: "data-display-request",
          severity: "warning",
          source: "data",
          target: { kind: "scene", sceneId: snapshot.scene.id },
          recoverability: "user-action",
          message,
          display: { title: connectionMap[source.connectionId]?.name ?? source.connectionId, detail: message }
        });
      }
    }
    const details = [...problems.values()];
    const sync = () => editor.getRuntime()?.setDataDisplayValues?.(values, details);
    sync();
    return editor.subscribeRuntime(sync);
  }, [cards, connectionMap, editor, getResult, snapshot.scene.id]);

  return { cards, service, getResult, browse, refresh };
}

function toRealtimeResult(state: DataDeviceRealtimeState): RealtimeResult | undefined {
  if (state.status === "ready") {
    return {
      ok: true,
      devices: new Map(state.records.map((device) => [device.deviceId, device]))
    };
  }
  if (state.status === "error" || state.status === "paused") {
    return {
      ok: false,
      message: state.problems[0]?.message ?? "Failed to load realtime device data."
    };
  }
  return undefined;
}

export type DataDisplayRealtimeContext = ReturnType<typeof useDataDisplayRealtime>;
