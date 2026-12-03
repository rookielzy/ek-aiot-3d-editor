import { computed, onScopeDispose, ref, shallowReactive, watch, watchEffect } from "vue";
import {
  formatDeviceRealtimeField,
  type DataDeviceRealtimeItem,
  type DataDeviceRealtimeState,
  type Problem,
  type SceneDataDisplayNode
} from "@ek-aiot/3d-editor-core";
import type { UseWorkbenchResult } from "./use-workbench";

type RealtimeResult = { ok: true; devices: ReadonlyMap<string, DataDeviceRealtimeItem> } | { ok: false; message: string };

const SERVICE_UNAVAILABLE: RealtimeResult = { ok: false, message: "The editor does not provide device requests." };

export function useDataDisplayRealtime(workbench: Pick<UseWorkbenchResult, "editor" | "snapshot" | "runtime" | "dataServiceState">) {
  const service = computed(() => workbench.editor.getDataService?.());
  const revision = ref("");
  watch([service, workbench.dataServiceState], ([currentService]) => {
    revision.value = `${currentService?.getAuthRevision() ?? 0}:${currentService?.getDeviceReadRevision?.() ?? 0}`;
  }, { immediate: true });
  const cards = computed(() => Object.values(workbench.snapshot.value.nodes)
    .filter((node): node is SceneDataDisplayNode => node.kind === "data-display"));
  const browsing = ref<string | null>(null);
  const realtimeStates = shallowReactive(new Map<string, DataDeviceRealtimeState>());
  const subscriptions = new Map<string, () => void>();

  const activeConnectionIds = computed(() => {
    const connections = workbench.snapshot.value.dataSources.connections;
    const ids = new Set<string>();
    for (const card of cards.value) {
      if (connections[card.source.connectionId]) {
        ids.add(card.source.connectionId);
      }
    }
    if (browsing.value && connections[browsing.value]) {
      ids.add(browsing.value);
    }
    return [...ids].sort();
  });

  watch([service, activeConnectionIds], ([currentService, ids], [previousService]) => {
    if (currentService !== previousService) {
      for (const unsubscribe of subscriptions.values()) {
        unsubscribe();
      }
      subscriptions.clear();
      realtimeStates.clear();
    }
    if (!currentService) {
      return;
    }
    const nextIds = new Set(ids);
    for (const [id, unsubscribe] of [...subscriptions.entries()]) {
      if (!nextIds.has(id)) {
        unsubscribe();
        subscriptions.delete(id);
        realtimeStates.delete(id);
      }
    }
    for (const id of ids) {
      if (subscriptions.has(id)) {
        continue;
      }
      const unsubscribe = currentService.subscribeDeviceRealtime(id, (nextState) => {
        realtimeStates.set(id, nextState);
      });
      subscriptions.set(id, unsubscribe);
    }
  }, { immediate: true });

  onScopeDispose(() => {
    for (const unsubscribe of subscriptions.values()) {
      unsubscribe();
    }
    subscriptions.clear();
    realtimeStates.clear();
  });

  function getResult(id: string): RealtimeResult | undefined {
    if (!workbench.snapshot.value.dataSources.connections[id]) return undefined;
    const currentService = service.value;
    if (!currentService) return SERVICE_UNAVAILABLE;
    const state = realtimeStates.get(id) ?? currentService.getDeviceRealtimeState(id);
    return toRealtimeResult(state);
  }

  watchEffect(() => {
    const runtime = workbench.runtime.value;
    if (!runtime?.setDataDisplayValues) return;
    const values = new Map<string, string>();
    const problems = new Map<string, Problem>();
    const snapshot = workbench.snapshot.value;
    for (const card of cards.value) {
      const source = card.source;
      const result = getResult(source.connectionId);
      const value = formatDeviceRealtimeField(
        result?.ok ? result.devices.get(source.deviceId) : undefined, source.fieldKey, { includeUnit: false }
      );
      if (value !== null) values.set(card.id, value);
      const connection = snapshot.dataSources.connections[source.connectionId];
      const message = result?.ok === false ? result.message : connection ? undefined : "The card's data source is unavailable.";
      if (message && !problems.has(source.connectionId)) {
        problems.set(source.connectionId, {
          id: `data-display-request:${source.connectionId}`,
          code: "data-display-request",
          severity: "warning",
          source: "data",
          target: { kind: "scene", sceneId: snapshot.scene.id },
          recoverability: "user-action",
          message,
          display: { title: connection?.name ?? source.connectionId, detail: message }
        });
      }
    }
    runtime.setDataDisplayValues(values, [...problems.values()]);
  });

  return {
    cards,
    service,
    revision,
    getResult,
    browse: (id: string | null) => { browsing.value = id; },
    refresh: (id: string) => { void service.value?.refreshDeviceRealtime(id); }
  };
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
