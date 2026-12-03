<template>
  <section ref="panelRef" class="ek-workbench__data-sources" :aria-label="t('dataSources.panel.label')">
    <div class="ek-workbench__section-header">
      <h2>{{ t("dataSources.panel.label") }}</h2>
      <span>{{ t("dataSources.panel.count", { visibleCount: visibleConnections.length, totalCount: workspace.totalCount }) }}</span>
    </div>

    <div class="ek-workbench__data-controls">
      <button type="button" @click="startNewConnection($event)">{{ t("dataSources.new") }}</button>
      <label class="ek-workbench__field ek-workbench__field--search">
        <span>{{ t("dataSources.search.label") }}</span>
        <input
          type="search"
          :aria-label="t('dataSources.search.label')"
          :placeholder="t('dataSources.search.placeholder')"
          :value="search"
          @input="search = ($event.target as HTMLInputElement).value"
        />
      </label>
    </div>

    <p v-if="status" class="ek-workbench__data-status" role="status">{{ status }}</p>

    <p v-if="workspace.empty" class="ek-workbench__data-empty">
      <strong>{{ t("dataSources.empty.title") }}</strong>
      <span>{{ t("dataSources.empty.description") }}</span>
    </p>
    <p v-else-if="visibleConnections.length === 0" class="ek-workbench__data-empty">
      {{ t("dataSources.noMatches") }}
    </p>

    <ul v-else class="ek-workbench__data-list" :aria-label="t('dataSources.list.label')">
      <li v-for="connection in visibleConnections" :key="connection.id" class="ek-workbench__data-row">
        <article :aria-label="t('dataSources.list.rowLabel', { name: connection.name })">
          <header>
            <strong>{{ connection.name }}</strong>
            <span :data-tone="connection.referenced ? 'active' : 'neutral'">
              {{ connection.referenced ? t("dataSources.list.referenced") : t("dataSources.list.unreferenced") }}
            </span>
          </header>
          <code>{{ connection.baseUrl }}</code>
          <p>{{ authLabel(connection) }}</p>
          <p v-if="connection.credentialHeaderName">
            {{ t("dataSources.list.authHeader", { name: connection.credentialHeaderName }) }}
          </p>
          <p v-if="connection.credentialRef">
            {{ connection.credentialAvailable
              ? t("dataSources.list.credential", { label: connection.credentialLabel ?? connection.credentialRef })
              : t("dataSources.list.credentialMissing") }}
          </p>
          <p>{{ t("dataSources.list.timeout", { seconds: connection.timeoutMs / 1000 }) }}</p>
          <p v-if="connection.headerCount > 0">{{ t("dataSources.list.headers", { count: connection.headerCount }) }}</p>
          <p>{{ boundObjectsLabel(connection.bindingCount) }}</p>
          <p v-if="connection.dataDisplayCount > 0">{{ dataDisplaysLabel(connection.dataDisplayCount) }}</p>
          <p v-if="(boundNodeNames.get(connection.id)?.length ?? 0) > 0">
            {{ t("dataSources.list.appliedTo", { names: (boundNodeNames.get(connection.id) ?? []).join(", ") }) }}
          </p>

          <div class="ek-workbench__data-row-actions">
            <button type="button" :aria-label="t('dataSources.actions.editAria', { name: connection.name })" @click="startEditConnection(connection.id, $event)">
              {{ t("dataSources.actions.edit") }}
            </button>
            <button type="button" :aria-label="t('dataSources.actions.duplicateAria', { name: connection.name })" @click="duplicateConnection(connection.id, $event)">
              {{ t("dataSources.actions.duplicate") }}
            </button>
            <button type="button" :aria-label="t('dataSources.actions.deleteAria', { name: connection.name })" :title="connection.referenced ? referencedReason(connection) : undefined" @click="deleteConnection(connection, $event)" :disabled="connection.referenced">
              {{ t("dataSources.actions.delete") }}
            </button>
          </div>
          <p v-if="connection.referenced" class="ek-workbench__request-hint">{{ referencedReason(connection) }}</p>

          <div class="ek-workbench__data-row-actions">
            <button
              v-for="kind in DATA_DEVICE_ENDPOINT_KINDS"
              :key="kind"
              type="button"
              :aria-label="t(`dataSources.endpoints.${kind}Aria`, { name: connection.name })"
              @click="startTester(connection.id, kind, $event)"
            >{{ t(`dataSources.endpoints.${kind}`) }}</button>
          </div>
        </article>
      </li>
    </ul>

    <DataConnectionForm
      v-if="connectionForm"
      ref="connectionFormRef"
      :context="context"
      :connection-id="connectionForm.connectionId"
      @close="closeConnectionForm"
      @saved="onConnectionSaved"
    />

    <div v-if="pendingAction && dirty" class="ek-workbench__connection-discard" role="alertdialog" :aria-label="t('dataSources.form.discard.title')">
      <strong>{{ t("dataSources.form.discard.title") }}</strong>
      <p>{{ t("dataSources.form.discard.description") }}</p>
      <div class="ek-workbench__connection-discard-actions">
        <button ref="keepEditingRef" type="button" @click="keepEditing">{{ t("dataSources.form.discard.keep") }}</button>
        <button type="button" @click="confirmDiscard">{{ t("dataSources.form.discard.confirm") }}</button>
      </div>
    </div>

    <DataQueryTester
      v-if="tester"
      :key="`${tester.connectionId}:${tester.endpointKind}`"
      ref="testerRef"
      :context="context"
      :connection-id="tester.connectionId"
      :endpoint-kind="tester.endpointKind"
      @close="closeTester"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  DATA_DEVICE_ENDPOINT_KINDS,
  buildDataConnectionReferenceModel,
  buildDataSourcesWorkspaceModel,
  buildDeleteDataConnectionCommand,
  buildDuplicateDataConnectionCommand,
  filterDataConnectionItems,
  type DataConnectionListItem,
  type DataConnectionProblemCode,
  type DataDeviceEndpointKind,
  type EditorWithGlbImport
} from "@ek-aiot/3d-editor-core";
import type { ResolvedWorkbenchContext } from "../composables/use-workbench";
import type { WorkbenchMessageKey, WorkbenchMessageValues } from "../i18n/workbench-i18n";
import DataConnectionForm from "./DataConnectionForm.vue";
import DataQueryTester from "./DataQueryTester.vue";

const props = defineProps<{
  context: ResolvedWorkbenchContext;
}>();

const t = (message: Parameters<ResolvedWorkbenchContext["i18n"]["t"]>[0], values?: WorkbenchMessageValues) =>
  props.context.i18n.t(message, values);

const search = ref("");
const panelRef = ref<HTMLElement | null>(null);
const status = ref("");
const connectionForm = ref<{ connectionId: string | null } | null>(null);
const connectionFormRef = ref<InstanceType<typeof DataConnectionForm> | null>(null);
const tester = ref<{ connectionId: string; endpointKind: DataDeviceEndpointKind } | null>(null);
const testerRef = ref<InstanceType<typeof DataQueryTester> | null>(null);
const pendingAction = ref<(() => void) | null>(null);
const keepEditingRef = ref<HTMLButtonElement | null>(null);
const dirty = ref(false);
const focusTarget = ref<string | null>(null);
const returnFocus = ref<HTMLElement | null>(null);
const sessionEditor = ref<EditorWithGlbImport>(props.context.editor);

const workspace = computed(() => buildDataSourcesWorkspaceModel(props.context.snapshot, {
  credentials: props.context.editor.getDataCredentials?.() ?? []
}));
const visibleConnections = computed(() => filterDataConnectionItems(workspace.value.connections, { query: search.value }));
const boundNodeNames = computed(() => new Map(visibleConnections.value.map((connection) => [
  connection.id,
  buildDataConnectionReferenceModel(props.context.snapshot, connection.id).bindings.map((binding) => binding.nodeName)
])));

watch(() => props.context.editor, (editor) => {
  if (editor === sessionEditor.value) {
    return;
  }
  // Drafts and endpoint tester sessions belong to the editor that opened them.
  sessionEditor.value = editor;
  connectionForm.value = null;
  tester.value = null;
  pendingAction.value = null;
  dirty.value = false;
  status.value = "";
});

watch(
  () => tester.value ? props.context.snapshot.dataSources.connections[tester.value.connectionId] : null,
  (connection) => {
    if (tester.value && !connection) {
      tester.value = null;
    }
  }
);

watch(focusTarget, async (label) => {
  if (!label) {
    return;
  }
  await nextTick();
  const target = [...(panelRef.value?.querySelectorAll("button") ?? [])]
    .find((button) => button.getAttribute("aria-label") === label || button.textContent?.trim() === label);
  target?.focus();
  focusTarget.value = null;
});

async function nextTickFocus(): Promise<void> {
  await nextTick();
  keepEditingRef.value?.focus();
}

function rememberTrigger(event?: Event): void {
  const target = event?.currentTarget;
  if (target instanceof HTMLElement) {
    returnFocus.value = target;
  }
}

function restoreFocus(): void {
  void nextTick(() => returnFocus.value?.focus());
}

function closeConnectionForm(): void {
  // The form asks the panel first so a dirty draft is never dropped silently.
  guardDirty(() => {
    connectionForm.value = null;
    restoreFocus();
  });
}

function guardDirty(action: () => void): void {
  if (hasDirtyDraft()) {
    dirty.value = true;
    pendingAction.value = action;
    void nextTickFocus();
    return;
  }
  action();
}

function hasDirtyDraft(): boolean {
  return connectionFormRef.value?.isDirty() === true
    || testerRef.value?.isDirty() === true;
}

function closeSessions(): void {
  connectionForm.value = null;
  tester.value = null;
}

function requestAction(action: () => void): void {
  guardDirty(action);
}

function keepEditing(): void {
  pendingAction.value = null;
  dirty.value = false;
  void nextTick(() => {
    if (connectionForm.value) {
      connectionFormRef.value?.focusPrimary();
      return;
    }
    testerRef.value?.focusPrimary();
  });
}

function confirmDiscard(): void {
  const action = pendingAction.value;
  pendingAction.value = null;
  dirty.value = false;
  action?.();
}

function startNewConnection(event?: Event): void {
  rememberTrigger(event);
  requestAction(() => {
    closeSessions();
    status.value = "";
    connectionForm.value = { connectionId: null };
  });
}

function startEditConnection(connectionId: string, event?: Event): void {
  rememberTrigger(event);
  requestAction(() => {
    closeSessions();
    status.value = "";
    connectionForm.value = { connectionId };
  });
}

function onConnectionSaved(_connectionId: string, created: boolean): void {
  connectionForm.value = null;
  status.value = created ? t("dataSources.status.saved") : t("dataSources.status.updated");
  restoreFocus();
}

function startTester(connectionId: string, endpointKind: DataDeviceEndpointKind, event?: Event): void {
  rememberTrigger(event);
  requestAction(() => {
    closeSessions();
    tester.value = { connectionId, endpointKind };
    focusTarget.value = null;
  });
}

function closeTester(): void {
  requestAction(() => {
    const connectionId = tester.value?.connectionId;
    tester.value = null;
    const connection = connectionId ? props.context.snapshot.dataSources.connections[connectionId] : null;
    if (connection) restoreFocus();
  });
}

function duplicateConnection(connectionId: string, event?: Event): void {
  rememberTrigger(event);
  requestAction(() => {
    const result = buildDuplicateDataConnectionCommand(props.context.snapshot, connectionId);
    if (!result.ok) {
      status.value = result.problems.map((problem) => problemMessage(problem)).join(" ");
      return;
    }
    const previousIds = new Set(Object.keys(props.context.snapshot.dataSources.connections));
    const dispatched = props.context.dispatch(result.command);
    if (!dispatched.ok) {
      status.value = t("dataSources.problem.commandFailed", { detail: dispatched.error ?? "" });
      return;
    }
    const copyId = Object.keys(dispatched.snapshot.dataSources.connections).find((id) => !previousIds.has(id));
    closeSessions();
    status.value = t("dataSources.status.duplicated", {
      name: copyId ? dispatched.snapshot.dataSources.connections[copyId].name : ""
    });
    if (copyId) {
      focusTarget.value = t("dataSources.actions.editAria", { name: dispatched.snapshot.dataSources.connections[copyId].name });
    }
  });
}

function deleteConnection(connection: DataConnectionListItem, event?: Event): void {
  rememberTrigger(event);
  requestAction(() => {
    const result = buildDeleteDataConnectionCommand(props.context.snapshot, connection.id);
    if (!result.ok) {
      status.value = result.problems.map((problem) => problemMessage(problem)).join(" ");
      return;
    }
    const dispatched = props.context.dispatch(result.command);
    if (!dispatched.ok) {
      status.value = t("dataSources.problem.commandFailed", { detail: dispatched.error ?? "" });
      return;
    }
    if (connectionForm.value?.connectionId === connection.id) {
      connectionForm.value = null;
    }
    tester.value = null;
    status.value = t("dataSources.status.deleted", { name: connection.name });
    const nextConnection = Object.values(dispatched.snapshot.dataSources.connections)[0];
    focusTarget.value = nextConnection
      ? t("dataSources.actions.editAria", { name: nextConnection.name })
      : t("dataSources.new");
  });
}

function authLabel(connection: DataConnectionListItem): string {
  if (connection.authKind === "bearer") {
    return t("dataSources.list.auth.bearer");
  }
  if (connection.authKind === "api-key") {
    return t("dataSources.list.auth.apiKey");
  }
  return t("dataSources.list.auth.none");
}

function boundObjectsLabel(count: number): string {
  return t(count === 1 ? "dataSources.list.boundObjects.one" : "dataSources.list.boundObjects.other", { count });
}

function dataDisplaysLabel(count: number): string {
  return t(count === 1 ? "dataSources.list.dataDisplays.one" : "dataSources.list.dataDisplays.other", { count });
}

function referencedReason(connection: DataConnectionListItem): string {
  if (connection.bindingCount > 0 && connection.dataDisplayCount > 0) {
    return t("dataSources.delete.referencedByBindingsAndDataDisplaysReason");
  }
  if (connection.dataDisplayCount > 0) {
    return t("dataSources.delete.referencedByDataDisplaysReason");
  }
  return t("dataSources.delete.referencedReason");
}

function problemMessage(problem: { code: keyof typeof CONNECTION_PROBLEM_MESSAGE_KEYS; message: string }): string {
  return t(CONNECTION_PROBLEM_MESSAGE_KEYS[problem.code], { detail: problem.message });
}

const CONNECTION_PROBLEM_MESSAGE_KEYS = {
  "auth-invalid": "dataSources.problem.authInvalid",
  "base-url-credentials": "dataSources.problem.baseUrlCredentials",
  "base-url-invalid": "dataSources.problem.baseUrlInvalid",
  "base-url-query": "dataSources.problem.baseUrlQuery",
  "base-url-required": "dataSources.problem.baseUrlRequired",
  "command-failed": "dataSources.problem.commandFailed",
  "connection-in-use": "dataSources.problem.connectionInUse",
  "connection-not-found": "dataSources.problem.connectionNotFound",
  "credential-required": "dataSources.problem.credentialRequired",
  "endpoint-invalid": "dataSources.problem.endpointInvalid",
  "header-reserved": "dataSources.problem.headerReserved",
  "headers-invalid": "dataSources.problem.headersInvalid",
  "name-duplicate": "dataSources.problem.nameDuplicate",
  "name-required": "dataSources.problem.nameRequired",
  "timeout-invalid": "dataSources.problem.timeoutInvalid"
} satisfies Record<DataConnectionProblemCode, WorkbenchMessageKey>;
</script>
