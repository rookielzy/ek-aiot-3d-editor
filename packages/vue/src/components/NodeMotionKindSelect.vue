<script setup lang="ts">
import { computed, ref, useAttrs, type CSSProperties } from "vue";
import { PopoverRoot, PopoverTrigger } from "reka-ui";
import { PhCaretDown, PhX } from "@phosphor-icons/vue";
import { getNodeMotionKindAction, NODE_MOTION_KIND_ACTIONS, type NodeMotionKind } from "@ek-aiot/3d-editor-core";
import PopoverContent from "./ui/PopoverContent.vue";
import { getPortalTheme } from "./ui/utils";
import NodeMotionCatalog from "./NodeMotionCatalog.vue";
import NodeMotionPreviewSvg from "./NodeMotionPreviewSvg.vue";
import type { InspectorI18n } from "./inspector-i18n";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  value: NodeMotionKind;
  allowedKinds: readonly NodeMotionKind[];
  disabled?: boolean;
  i18n: InspectorI18n;
  onCommit(kind: NodeMotionKind): boolean;
}>();

const attrs = useAttrs();
const triggerRef = ref<HTMLButtonElement | null>(null);
const open = ref(false);
const theme = ref<CSSProperties>({});
const side = ref<"left" | "top" | "bottom">("left");
const sideOffset = ref(12);

const actions = computed(() => {
  const allowedSet = new Set<NodeMotionKind>(props.allowedKinds);
  return NODE_MOTION_KIND_ACTIONS.filter((action) => allowedSet.has(action.kind));
});
const activeAction = computed(() => getNodeMotionKindAction(props.value));

function handleOpenChange(next: boolean) {
  if (next) {
    theme.value = getPortalTheme(triggerRef.value);
    const rect = triggerRef.value?.getBoundingClientRect();
    const inspectorRect = triggerRef.value?.closest(".ek-inspector")?.getBoundingClientRect();
    const leftClearance = inspectorRect ? inspectorRect.left : (rect?.left ?? 0);
    if (leftClearance >= 340) {
      side.value = "left";
      sideOffset.value = inspectorRect && rect ? Math.max(10, Math.round(rect.left - inspectorRect.left) + 12) : 12;
    } else {
      side.value = "bottom";
      sideOffset.value = 8;
    }
  }
  open.value = next;
}

function handleSelect(nextKind: NodeMotionKind) {
  if (nextKind === props.value || props.onCommit(nextKind)) {
    open.value = false;
  }
}
</script>

<template>
  <PopoverRoot :open="open" @update:open="handleOpenChange">
    <PopoverTrigger as-child>
      <button
        ref="triggerRef"
        v-bind="attrs"
        type="button"
        data-ek-searchable=""
        :disabled="disabled"
        role="combobox"
        aria-haspopup="listbox"
        :aria-expanded="open"
        class="ek-motion-kind-trigger"
      >
        <NodeMotionPreviewSvg :kind="value" size="compact" />
        <span class="ek-motion-kind-trigger__label">{{ i18n.t(activeAction.titleKey) }}</span>
        <PhCaretDown class="ek-motion-kind-trigger__caret" :size="14" aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverContent
      :theme="theme"
      :side="side"
      :align="side === 'left' ? 'start' : 'center'"
      :side-offset="sideOffset"
      :collision-padding="12"
      content-class="ek-motion-picker-popover"
    >
      <header class="ek-motion-picker-popover__header">
        <div>
          <h3>{{ i18n.t("inspector.motion.pickerSwitchTitle") }}</h3>
          <p>{{ i18n.t("inspector.motion.pickerSwitchSubtitle") }}</p>
        </div>
        <button
          type="button"
          class="ek-motion-picker-popover__close"
          :aria-label="i18n.t('inspector.motion.pickerClose')"
          @click="open = false"
        >
          <PhX :size="14" aria-hidden="true" />
        </button>
      </header>
      <NodeMotionCatalog
        :actions="actions"
        mode="select"
        :selected-kind="value"
        :disabled="disabled"
        :listbox-label="attrs['aria-label'] as string | undefined"
        auto-focus-search
        :i18n="i18n"
        @select="handleSelect"
      />
    </PopoverContent>
  </PopoverRoot>
</template>
