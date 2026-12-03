import { useEffect, useMemo, useRef, useState } from "react";
import type { DataDeviceRealtimeState, EditorDataService } from "@ek-aiot/3d-editor-core";

export function useDeviceRealtimeSubscriptions(
  service: EditorDataService | null | undefined,
  connectionIds: readonly string[]
): ReadonlyMap<string, DataDeviceRealtimeState> {
  const activeKey = connectionIds.join("\0");
  const [realtimeStates, setRealtimeStates] = useState<ReadonlyMap<string, {
    service: EditorDataService;
    state: DataDeviceRealtimeState;
  }>>(() => new Map());
  const subscriptionsRef = useRef(new Map<string, () => void>());
  const serviceRef = useRef<EditorDataService | null | undefined>(undefined);

  useEffect(() => {
    const subscriptions = subscriptionsRef.current;
    if (serviceRef.current !== service) {
      for (const unsubscribe of subscriptions.values()) {
        unsubscribe();
      }
      subscriptions.clear();
      serviceRef.current = service;
      setRealtimeStates(new Map());
    }
    if (!service) {
      return;
    }
    const activeIds = activeKey ? activeKey.split("\0") : [];
    const nextIds = new Set(activeIds);
    for (const [connectionId, unsubscribe] of [...subscriptions.entries()]) {
      if (!nextIds.has(connectionId)) {
        unsubscribe();
        subscriptions.delete(connectionId);
        setRealtimeStates((previous) => {
          if (!previous.has(connectionId)) return previous;
          const next = new Map(previous);
          next.delete(connectionId);
          return next;
        });
      }
    }
    for (const connectionId of activeIds) {
      if (subscriptions.has(connectionId)) {
        continue;
      }
      const unsubscribe = service.subscribeDeviceRealtime(connectionId, (nextState) => {
        setRealtimeStates((previous) => {
          const existing = previous.get(connectionId);
          if (existing && existing.service === service && existing.state === nextState) {
            return previous;
          }
          const next = new Map(previous);
          next.set(connectionId, { service, state: nextState });
          return next;
        });
      });
      subscriptions.set(connectionId, unsubscribe);
    }
  }, [activeKey, service]);

  useEffect(() => () => {
    for (const unsubscribe of subscriptionsRef.current.values()) {
      unsubscribe();
    }
    subscriptionsRef.current.clear();
    serviceRef.current = undefined;
  }, []);

  return useMemo(() => {
    const states = new Map<string, DataDeviceRealtimeState>();
    if (!service) {
      return states;
    }
    for (const [connectionId, entry] of realtimeStates) {
      if (entry.service === service) {
        states.set(connectionId, entry.state);
      }
    }
    return states;
  }, [realtimeStates, service]);
}
