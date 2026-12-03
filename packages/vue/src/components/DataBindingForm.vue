<template>
  <div class="ek-workbench__binding-form">
    <p class="ek-workbench__binding-description">{{ t("dataBinding.section.description") }}</p>

    <section
      v-if="binding"
      class="ek-workbench__binding-summary"
      :aria-label="t('dataBinding.form.current.label')"
    >
      <div class="ek-workbench__binding-summary-header">
        <strong>{{ t("dataBinding.form.current.label") }}</strong>
        <Button @click="handleUnbind">{{ t("dataBinding.form.unbind") }}</Button>
      </div>
      <dl class="ek-workbench__binding-summary-facts">
        <div>
          <dt>{{ t("dataBinding.form.current.source") }}</dt>
          <dd>{{ savedConnection?.name ?? binding.connectionId }}</dd>
        </div>
        <div v-if="savedDeviceName">
          <dt>{{ t("dataBinding.form.current.device") }}</dt>
          <dd>{{ savedDeviceName }}</dd>
        </div>
        <div>
          <dt>{{ t("dataBinding.form.current.deviceId") }}</dt>
          <dd>{{ binding.deviceId }}</dd>
        </div>
      </dl>

      <div v-if="!savedConnection" class="ek-workbench__binding-notice" role="status">
        <p>{{ t("dataBinding.notice.connectionMissing", { connectionId: binding.connectionId }) }}</p>
        <div class="ek-workbench__binding-notice-actions">
          <Button @click="emit('openDataSources')">{{ t("dataBinding.actions.openDataSources") }}</Button>
        </div>
      </div>
      <div v-else-if="!savedConnectionReady" class="ek-workbench__binding-notice" role="status">
        <p>{{ t("dataBinding.notice.endpointsIncomplete", { name: savedConnection.name }) }}</p>
        <div class="ek-workbench__binding-notice-actions">
          <Button @click="emit('openDataSources')">{{ t("dataBinding.actions.openDataSources") }}</Button>
        </div>
      </div>

      <div v-if="savedDeviceMissingInList" class="ek-workbench__binding-notice" role="status">
        <p>{{ t("dataBinding.notice.missingInList", { deviceId: binding.deviceId }) }}</p>
        <div class="ek-workbench__binding-notice-actions">
          <Button @click="listRefresh++">{{ t("dataBinding.form.device.retry") }}</Button>
        </div>
      </div>

      <div v-if="unresolvedImportedNode" class="ek-workbench__binding-notice" role="status">
        <p>{{ t("dataBinding.notice.unresolvedNode") }}</p>
      </div>
    </section>

    <div v-if="readyConnections.length === 0" class="ek-workbench__binding-empty">
      <strong>{{ t("dataBinding.noReadySources.title") }}</strong>
      <p>{{ t(allConnections.length === 0 ? "dataBinding.noReadySources.empty" : "dataBinding.noReadySources.incomplete") }}</p>
      <Button @click="emit('openDataSources')">{{ t("dataBinding.actions.openDataSources") }}</Button>
    </div>

    <template v-else>
      <label class="ek-workbench__field">
        <span>{{ t("dataBinding.form.source") }}</span>
        <InspectorSelect
          :aria-label="t('dataBinding.form.source')"
          :value="effectiveConnectionId"
          :options="sourceOptions"
          :i18n="context.i18n"
          :on-commit="selectConnection"
        />
      </label>

      <p v-if="switchingSourceBeforePick && activeConnection" class="ek-workbench__binding-hint" role="status">
        {{ t("dataBinding.form.device.switchHint", { source: activeConnection.name }) }}
      </p>

      <div v-if="activeConnection" class="ek-workbench__binding-device-group">
        <div class="ek-workbench__binding-device-header">
          <span>{{ t("dataBinding.form.device") }}</span>
          <Button :disabled="list === undefined" @click="listRefresh++">
            {{ t("dataBinding.form.device.refresh") }}
          </Button>
        </div>

        <p v-if="list === undefined" class="ek-workbench__binding-hint" role="status">
          {{ t("dataBinding.form.device.loading") }}
        </p>
        <div v-else-if="!list.ok" class="ek-workbench__binding-notice" data-tone="error" role="alert">
          <p>{{ t("dataBinding.form.device.loadFailed", { detail: list.message }) }}</p>
          <div class="ek-workbench__binding-notice-actions">
            <Button @click="listRefresh++">{{ t("dataBinding.form.device.retry") }}</Button>
          </div>
        </div>
        <p v-else-if="list.records.length === 0" class="ek-workbench__binding-hint" role="status">
          {{ t("dataBinding.form.device.listEmpty") }}
        </p>
        <DeviceSelect
          v-else
          :key="activeConnection.id"
          :items="list.records"
          :value="activeBoundDevice"
          :label="t('dataBinding.form.device.search')"
          :empty="t('dataBinding.form.device.empty')"
          @select="handleSelectDevice"
        />
      </div>
    </template>

    <p v-if="errorMessage" class="ek-workbench__data-error" role="alert">{{ errorMessage }}</p>
    <p v-if="statusMessage" class="ek-workbench__binding-hint" role="status">{{ statusMessage }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  buildDeleteNodeDeviceBindingCommand,
  buildSaveNodeDeviceBindingCommand,
  getNodeDeviceBinding,
  hasStandardDeviceEndpoints,
  type DataBindingProblem,
  type DataDeviceListItem
} from "@ek-aiot/3d-editor-core";
import { useDeviceEndpoint } from "../composables/use-device-endpoint";
import type { ResolvedWorkbenchContext } from "../composables/use-workbench";
import type { WorkbenchMessageValues } from "../i18n/workbench-i18n";
import InspectorSelect from "./InspectorSelect.vue";
import Button from "./ui/Button.vue";
import DeviceSelect from "./ui/DeviceSelect.vue";

const props = withDefaults(defineProps<{
  context: ResolvedWorkbenchContext;
  nodeId: string;
  active?: boolean;
}>(), { active: true });

const emit = defineEmits<{
  openDataSources: [];
}>();

const t = (message: Parameters<ResolvedWorkbenchContext["i18n"]["t"]>[0], values?: WorkbenchMessageValues) =>
  props.context.i18n.t(message, values);

const service = computed(() => props.context.editor.getDataService?.());
const revision = computed(() => {
  void props.context.dataServiceState;
  return `${service.value?.getAuthRevision() ?? 0}:${service.value?.getDeviceReadRevision?.() ?? 0}`;
});

const node = computed(() => props.context.snapshot.nodes[props.nodeId] ?? null);
const binding = computed(() => getNodeDeviceBinding(props.context.snapshot, props.nodeId));
const allConnections = computed(() => Object.values(props.context.snapshot.dataSources.connections));
const readyConnections = computed(() =>
  allConnections.value
    .filter(hasStandardDeviceEndpoints)
    .sort((left, right) => left.name.localeCompare(right.name))
);
const savedConnection = computed(() =>
  binding.value ? props.context.snapshot.dataSources.connections[binding.value.connectionId] ?? null : null
);
const savedConnectionReady = computed(() =>
  savedConnection.value ? hasStandardDeviceEndpoints(savedConnection.value) : false
);

const selectedConnectionId = ref<string>(
  binding.value && savedConnectionReady.value ? binding.value.connectionId : ""
);
const listRefresh = ref(0);
const statusMessage = ref<string | null>(null);
const errorMessage = ref<string | null>(null);
const knownDeviceNames = ref<Record<string, string>>({});

let lastSynced = {
  nodeId: props.nodeId,
  connectionId: binding.value?.connectionId ?? null
};

watch(
  [() => props.nodeId, () => binding.value?.connectionId ?? null, savedConnectionReady, selectedConnectionId],
  ([nextNodeId, nextConnectionId, ready, currentSelected]) => {
    if (lastSynced.nodeId !== nextNodeId) {
      lastSynced = { nodeId: nextNodeId, connectionId: nextConnectionId };
      selectedConnectionId.value = nextConnectionId && ready ? nextConnectionId : "";
      statusMessage.value = null;
      errorMessage.value = null;
      return;
    }
    if (lastSynced.connectionId !== nextConnectionId) {
      lastSynced = { nodeId: nextNodeId, connectionId: nextConnectionId };
      if (nextConnectionId && ready) {
        selectedConnectionId.value = nextConnectionId;
      }
      return;
    }
    if (!currentSelected && nextConnectionId && ready) {
      selectedConnectionId.value = nextConnectionId;
    }
  }
);

const activeConnection = computed(() =>
  readyConnections.value.find((connection) => connection.id === selectedConnectionId.value)
);
const effectiveConnectionId = computed(() => activeConnection.value?.id ?? "");
const sourceOptions = computed(() => [
  { value: "", label: t("dataBinding.form.source.placeholder") },
  ...readyConnections.value.map((connection) => ({ value: connection.id, label: connection.name }))
]);

const list = useDeviceEndpoint(
  { service, revision },
  () => (props.active ? activeConnection.value : undefined),
  "deviceList",
  () => listRefresh.value
);

watch([() => activeConnection.value?.id, list], ([connectionId, nextList]) => {
  if (!connectionId || !nextList?.ok || nextList.records.length === 0) return;
  let changed = false;
  const next = { ...knownDeviceNames.value };
  for (const device of nextList.records) {
    const key = deviceNameCacheKey(connectionId, device.deviceId);
    if (next[key] !== device.deviceName) {
      next[key] = device.deviceName;
      changed = true;
    }
  }
  if (changed) {
    knownDeviceNames.value = next;
  }
}, { immediate: true });

const activeBoundDevice = computed<DataDeviceListItem | null>(() => {
  const currentBinding = binding.value;
  const connection = activeConnection.value;
  const currentList = list.value;
  if (currentBinding && connection && currentBinding.connectionId === connection.id && currentList?.ok) {
    return currentList.records.find((device) => device.deviceId === currentBinding.deviceId) ?? null;
  }
  return null;
});

const savedDeviceName = computed(() => {
  const currentBinding = binding.value;
  if (!currentBinding) return null;
  return activeBoundDevice.value?.deviceName
    ?? knownDeviceNames.value[deviceNameCacheKey(currentBinding.connectionId, currentBinding.deviceId)]
    ?? null;
});

const savedDeviceMissingInList = computed(() => Boolean(
  binding.value
  && activeConnection.value
  && binding.value.connectionId === activeConnection.value.id
  && list.value?.ok
  && !activeBoundDevice.value
));

const unresolvedImportedNode = computed(() => Boolean(
  node.value && node.value.kind === "imported" && node.value.remap?.status === "unresolved"
));

const switchingSourceBeforePick = computed(() => Boolean(
  binding.value && activeConnection.value && binding.value.connectionId !== activeConnection.value.id
));

function selectConnection(nextId: string): boolean {
  selectedConnectionId.value = nextId;
  errorMessage.value = null;
  return true;
}

function handleSelectDevice(device: DataDeviceListItem): void {
  const connection = activeConnection.value;
  if (!connection) return;
  const currentBinding = binding.value;
  if (currentBinding && currentBinding.connectionId === connection.id && currentBinding.deviceId === device.deviceId) {
    return;
  }
  const hadBinding = Boolean(currentBinding);
  const built = buildSaveNodeDeviceBindingCommand(props.context.snapshot, {
    nodeId: props.nodeId,
    connectionId: connection.id,
    deviceId: device.deviceId
  });
  if (!built.ok) {
    statusMessage.value = null;
    errorMessage.value = formatBindingProblem(built.problems[0]!);
    return;
  }
  const result = props.context.dispatch(built.command);
  if (!result.ok) {
    statusMessage.value = null;
    errorMessage.value = t("dataBinding.problem.commandFailed", { detail: result.error ?? "" });
    return;
  }
  errorMessage.value = null;
  statusMessage.value = t(hadBinding ? "dataBinding.form.status.updated" : "dataBinding.form.status.saved");
}

function handleUnbind(): void {
  if (!binding.value) return;
  const built = buildDeleteNodeDeviceBindingCommand(props.context.snapshot, props.nodeId);
  if (!built.ok) {
    statusMessage.value = null;
    errorMessage.value = formatBindingProblem(built.problems[0]!);
    return;
  }
  const result = props.context.dispatch(built.command);
  if (!result.ok) {
    statusMessage.value = null;
    errorMessage.value = t("dataBinding.problem.commandFailed", { detail: result.error ?? "" });
    return;
  }
  errorMessage.value = null;
  statusMessage.value = t("dataBinding.form.status.removed");
}

function deviceNameCacheKey(connectionId: string, deviceId: string): string {
  return `${connectionId}\0${deviceId}`;
}

function formatBindingProblem(problem: DataBindingProblem): string {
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
</script>
