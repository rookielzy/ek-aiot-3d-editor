import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildDeleteNodeDeviceBindingCommand,
  buildSaveNodeDeviceBindingCommand,
  getNodeDeviceBinding,
  hasStandardDeviceEndpoints,
  type DataBindingProblem,
  type DataDeviceListItem
} from "@ek-aiot/3d-editor-core";
import { useDeviceEndpoint } from "../hooks/use-device-endpoint";
import type { ResolvedWorkbenchContext } from "../hooks/use-workbench";
import type { WorkbenchI18n } from "../i18n/workbench-i18n";
import { Button } from "./ui/Button";
import { DeviceSelect } from "./ui/DeviceSelect";
import { WorkbenchSelect } from "./ui/WorkbenchSelect";

export interface DataBindingFormProps {
  context: ResolvedWorkbenchContext;
  nodeId: string;
  active?: boolean;
  onOpenDataSources?(): void;
}

export function DataBindingForm({
  context,
  nodeId,
  active = true,
  onOpenDataSources
}: DataBindingFormProps) {
  const t = context.i18n.t;
  const service = context.editor.getDataService?.();
  const node = context.snapshot.nodes[nodeId] ?? null;
  const binding = getNodeDeviceBinding(context.snapshot, nodeId);

  const allConnections = Object.values(context.snapshot.dataSources.connections);
  const readyConnections = useMemo(
    () => allConnections
      .filter(hasStandardDeviceEndpoints)
      .sort((left, right) => left.name.localeCompare(right.name)),
    [context.snapshot.dataSources.connections]
  );

  const savedConnection = binding ? context.snapshot.dataSources.connections[binding.connectionId] ?? null : null;
  const savedConnectionReady = savedConnection ? hasStandardDeviceEndpoints(savedConnection) : false;

  const [selectedConnectionId, setSelectedConnectionId] = useState<string>(
    () => (binding && savedConnectionReady ? binding.connectionId : "")
  );
  const [listRefresh, setListRefresh] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [knownDeviceNames, setKnownDeviceNames] = useState<Record<string, string>>({});

  const lastSyncedRef = useRef<{ nodeId: string; connectionId: string | null }>({
    nodeId,
    connectionId: binding?.connectionId ?? null
  });

  useEffect(() => {
    const nextConnectionId = binding?.connectionId ?? null;
    const prev = lastSyncedRef.current;
    if (prev.nodeId !== nodeId) {
      lastSyncedRef.current = { nodeId, connectionId: nextConnectionId };
      setSelectedConnectionId(nextConnectionId && savedConnectionReady ? nextConnectionId : "");
      setStatusMessage(null);
      setErrorMessage(null);
      return;
    }
    if (prev.connectionId !== nextConnectionId) {
      lastSyncedRef.current = { nodeId, connectionId: nextConnectionId };
      if (nextConnectionId && savedConnectionReady) {
        setSelectedConnectionId(nextConnectionId);
      }
      return;
    }
    if (!selectedConnectionId && nextConnectionId && savedConnectionReady) {
      setSelectedConnectionId(nextConnectionId);
    }
  }, [nodeId, binding?.connectionId, savedConnectionReady, selectedConnectionId]);

  const activeConnection = readyConnections.find((connection) => connection.id === selectedConnectionId);
  const effectiveConnectionId = activeConnection?.id ?? "";
  const list = useDeviceEndpoint(service, active ? activeConnection : undefined, "deviceList", listRefresh);

  useEffect(() => {
    if (!activeConnection || !list?.ok || list.records.length === 0) return;
    setKnownDeviceNames((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const device of list.records) {
        const key = deviceNameCacheKey(activeConnection.id, device.deviceId);
        if (next[key] !== device.deviceName) {
          next[key] = device.deviceName;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [activeConnection?.id, list]);

  const activeBoundDevice: DataDeviceListItem | null =
    binding && activeConnection && binding.connectionId === activeConnection.id && list?.ok
      ? list.records.find((device) => device.deviceId === binding.deviceId) ?? null
      : null;

  const savedDeviceName = binding
    ? activeBoundDevice?.deviceName ?? knownDeviceNames[deviceNameCacheKey(binding.connectionId, binding.deviceId)] ?? null
    : null;

  const savedDeviceMissingInList = Boolean(
    binding &&
    activeConnection &&
    binding.connectionId === activeConnection.id &&
    list?.ok &&
    !activeBoundDevice
  );

  const unresolvedImportedNode = Boolean(
    node && node.kind === "imported" && node.remap?.status === "unresolved"
  );

  const switchingSourceBeforePick = Boolean(
    binding && activeConnection && binding.connectionId !== activeConnection.id
  );

  function handleSelectDevice(device: DataDeviceListItem): void {
    if (!activeConnection) return;
    if (binding && binding.connectionId === activeConnection.id && binding.deviceId === device.deviceId) {
      return;
    }
    const hadBinding = Boolean(binding);
    const built = buildSaveNodeDeviceBindingCommand(context.snapshot, {
      nodeId,
      connectionId: activeConnection.id,
      deviceId: device.deviceId
    });
    if (!built.ok) {
      setStatusMessage(null);
      setErrorMessage(formatBindingProblem(t, built.problems[0]!));
      return;
    }
    const result = context.dispatch(built.command);
    if (!result.ok) {
      setStatusMessage(null);
      setErrorMessage(t("dataBinding.problem.commandFailed", { detail: result.error ?? "" }));
      return;
    }
    setErrorMessage(null);
    setStatusMessage(t(hadBinding ? "dataBinding.form.status.updated" : "dataBinding.form.status.saved"));
  }

  function handleUnbind(): void {
    if (!binding) return;
    const built = buildDeleteNodeDeviceBindingCommand(context.snapshot, nodeId);
    if (!built.ok) {
      setStatusMessage(null);
      setErrorMessage(formatBindingProblem(t, built.problems[0]!));
      return;
    }
    const result = context.dispatch(built.command);
    if (!result.ok) {
      setStatusMessage(null);
      setErrorMessage(t("dataBinding.problem.commandFailed", { detail: result.error ?? "" }));
      return;
    }
    setErrorMessage(null);
    setStatusMessage(t("dataBinding.form.status.removed"));
  }

  return (
    <div className="ek-workbench__binding-form">
      <p className="ek-workbench__binding-description">{t("dataBinding.section.description")}</p>

      {binding ? (
        <section
          className="ek-workbench__binding-summary"
          aria-label={t("dataBinding.form.current.label")}
        >
          <div className="ek-workbench__binding-summary-header">
            <strong>{t("dataBinding.form.current.label")}</strong>
            <Button onClick={handleUnbind}>{t("dataBinding.form.unbind")}</Button>
          </div>
          <dl className="ek-workbench__binding-summary-facts">
            <div>
              <dt>{t("dataBinding.form.current.source")}</dt>
              <dd>{savedConnection?.name ?? binding.connectionId}</dd>
            </div>
            {savedDeviceName ? (
              <div>
                <dt>{t("dataBinding.form.current.device")}</dt>
                <dd>{savedDeviceName}</dd>
              </div>
            ) : null}
            <div>
              <dt>{t("dataBinding.form.current.deviceId")}</dt>
              <dd>{binding.deviceId}</dd>
            </div>
          </dl>

          {!savedConnection ? (
            <div className="ek-workbench__binding-notice" role="status">
              <p>{t("dataBinding.notice.connectionMissing", { connectionId: binding.connectionId })}</p>
              {onOpenDataSources ? (
                <div className="ek-workbench__binding-notice-actions">
                  <Button onClick={onOpenDataSources}>{t("dataBinding.actions.openDataSources")}</Button>
                </div>
              ) : null}
            </div>
          ) : !savedConnectionReady ? (
            <div className="ek-workbench__binding-notice" role="status">
              <p>{t("dataBinding.notice.endpointsIncomplete", { name: savedConnection.name })}</p>
              {onOpenDataSources ? (
                <div className="ek-workbench__binding-notice-actions">
                  <Button onClick={onOpenDataSources}>{t("dataBinding.actions.openDataSources")}</Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {savedDeviceMissingInList ? (
            <div className="ek-workbench__binding-notice" role="status">
              <p>{t("dataBinding.notice.missingInList", { deviceId: binding.deviceId })}</p>
              <div className="ek-workbench__binding-notice-actions">
                <Button onClick={() => setListRefresh((count) => count + 1)}>
                  {t("dataBinding.form.device.retry")}
                </Button>
              </div>
            </div>
          ) : null}

          {unresolvedImportedNode ? (
            <div className="ek-workbench__binding-notice" role="status">
              <p>{t("dataBinding.notice.unresolvedNode")}</p>
            </div>
          ) : null}
        </section>
      ) : null}

      {readyConnections.length === 0 ? (
        <div className="ek-workbench__binding-empty">
          <strong>{t("dataBinding.noReadySources.title")}</strong>
          <p>{t(allConnections.length === 0 ? "dataBinding.noReadySources.empty" : "dataBinding.noReadySources.incomplete")}</p>
          {onOpenDataSources ? (
            <Button onClick={onOpenDataSources}>{t("dataBinding.actions.openDataSources")}</Button>
          ) : null}
        </div>
      ) : (
        <>
          <label className="ek-workbench__field">
            <span>{t("dataBinding.form.source")}</span>
            <WorkbenchSelect
              aria-label={t("dataBinding.form.source")}
              value={effectiveConnectionId}
              options={[
                { value: "", label: t("dataBinding.form.source.placeholder") },
                ...readyConnections.map((connection) => ({ value: connection.id, label: connection.name }))
              ]}
              onChange={(nextId) => {
                setSelectedConnectionId(nextId);
                setErrorMessage(null);
              }}
            />
          </label>

          {switchingSourceBeforePick && activeConnection ? (
            <p className="ek-workbench__binding-hint" role="status">
              {t("dataBinding.form.device.switchHint", { source: activeConnection.name })}
            </p>
          ) : null}

          {activeConnection ? (
            <div className="ek-workbench__binding-device-group">
              <div className="ek-workbench__binding-device-header">
                <span>{t("dataBinding.form.device")}</span>
                <Button
                  disabled={list === undefined}
                  onClick={() => setListRefresh((count) => count + 1)}
                >
                  {t("dataBinding.form.device.refresh")}
                </Button>
              </div>

              {list === undefined ? (
                <p className="ek-workbench__binding-hint" role="status">
                  {t("dataBinding.form.device.loading")}
                </p>
              ) : !list.ok ? (
                <div className="ek-workbench__binding-notice" data-tone="error" role="alert">
                  <p>{t("dataBinding.form.device.loadFailed", { detail: list.message })}</p>
                  <div className="ek-workbench__binding-notice-actions">
                    <Button onClick={() => setListRefresh((count) => count + 1)}>
                      {t("dataBinding.form.device.retry")}
                    </Button>
                  </div>
                </div>
              ) : list.records.length === 0 ? (
                <p className="ek-workbench__binding-hint" role="status">
                  {t("dataBinding.form.device.listEmpty")}
                </p>
              ) : (
                <DeviceSelect
                  key={activeConnection.id}
                  items={list.records}
                  value={activeBoundDevice}
                  label={t("dataBinding.form.device.search")}
                  empty={t("dataBinding.form.device.empty")}
                  onSelect={handleSelectDevice}
                />
              )}
            </div>
          ) : null}
        </>
      )}

      {errorMessage ? (
        <p className="ek-workbench__data-error" role="alert">{errorMessage}</p>
      ) : null}
      {statusMessage ? (
        <p className="ek-workbench__binding-hint" role="status">{statusMessage}</p>
      ) : null}
    </div>
  );
}

function deviceNameCacheKey(connectionId: string, deviceId: string): string {
  return `${connectionId}\0${deviceId}`;
}

function formatBindingProblem(t: WorkbenchI18n["t"], problem: DataBindingProblem): string {
  switch (problem.code) {
    case "target-not-found":
      return t("dataBinding.problem.targetNotFound");
    case "target-unsupported":
      return t("dataBinding.problem.targetUnsupported");
    case "connection-not-found":
      return t("dataBinding.problem.connectionNotFound");
    case "connection-endpoints-incomplete":
      return t("dataBinding.problem.connectionEndpointsIncomplete");
    case "device-required":
      return t("dataBinding.problem.deviceRequired");
    case "binding-not-found":
      return t("dataBinding.problem.bindingNotFound");
    case "binding-invalid":
    default:
      return t("dataBinding.problem.bindingInvalid");
  }
}
