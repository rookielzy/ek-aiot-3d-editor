<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type CSSProperties } from "vue";
import {
  ComboboxAnchor, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator,
  ComboboxPortal, ComboboxRoot, ComboboxViewport
} from "reka-ui";
import type { DataDeviceListItem } from "@ek-aiot/3d-editor-core";
import Input from "./Input.vue";
import { getPortalTheme } from "./utils";
import "./device-select.css";

const ROW_HEIGHT = 34;
const FALLBACK_VIEWPORT_HEIGHT = 256;
const OVERSCAN = 6;

const props = defineProps<{
  items: readonly DataDeviceListItem[];
  value: DataDeviceListItem | null;
  label: string;
  empty: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  select: [device: DataDeviceListItem];
}>();

const search = ref("");
const anchor = ref<{ $el: HTMLElement } | null>(null);
const viewport = ref<{ $el: HTMLElement } | null>(null);
const theme = ref<CSSProperties>();
const scrollTop = ref(0);
const viewportHeight = ref(FALLBACK_VIEWPORT_HEIGHT);
let resizeObserver: ResizeObserver | null = null;

const filtered = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  if (!query) return props.items;
  return props.items.filter((item) =>
    item.deviceName.toLocaleLowerCase().includes(query) || item.deviceId.toLocaleLowerCase().includes(query)
  );
});

const totalHeight = computed(() => filtered.value.length * ROW_HEIGHT);

const visibleItems = computed(() => {
  const list = filtered.value;
  if (list.length === 0) return [];
  const start = Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight.value / ROW_HEIGHT);
  const end = Math.min(list.length, start + visibleCount + OVERSCAN * 2);
  const slice: Array<{ option: DataDeviceListItem; index: number }> = [];
  for (let index = start; index < end; index += 1) {
    slice.push({ option: list[index]!, index });
  }
  return slice;
});

watch(search, () => {
  scrollTop.value = 0;
  const element = viewport.value?.$el;
  if (element) element.scrollTop = 0;
});

watch(() => viewport.value?.$el ?? null, (element) => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (!element) {
    viewportHeight.value = FALLBACK_VIEWPORT_HEIGHT;
    return;
  }
  const measure = () => {
    viewportHeight.value = element.clientHeight > 0 ? element.clientHeight : FALLBACK_VIEWPORT_HEIGHT;
  };
  measure();
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(element);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});

function onScroll(event: Event): void {
  const target = event.target as HTMLElement | null;
  scrollTop.value = target?.scrollTop ?? 0;
}

function updateOpen(open: boolean): void {
  if (open) {
    theme.value = getPortalTheme(anchor.value?.$el ?? null);
    scrollTop.value = 0;
  } else {
    search.value = "";
    scrollTop.value = 0;
  }
}

function handleSelect(next: unknown): void {
  const device = next as DataDeviceListItem | null | undefined;
  if (!device) return;
  search.value = "";
  emit("select", device);
}
</script>

<template>
  <ComboboxRoot
    :model-value="value ?? undefined"
    by="deviceId"
    open-on-click
    ignore-filter
    :disabled="disabled"
    @update:open="updateOpen"
    @update:model-value="handleSelect"
  >
    <ComboboxAnchor ref="anchor">
      <ComboboxInput
        v-model="search"
        :display-value="() => ''"
        :aria-label="label"
        :placeholder="label"
        :disabled="disabled"
        as-child
      >
        <Input :disabled="disabled" />
      </ComboboxInput>
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        position="popper"
        align="start"
        :side-offset="4"
        :collision-padding="8"
        class="ek-ui-scope ek-ui-popup ek-device-select-popup"
        :style="theme"
      >
        <ComboboxEmpty v-if="filtered.length === 0" class="ek-device-select-empty">{{ empty }}</ComboboxEmpty>
        <ComboboxViewport ref="viewport" class="ek-device-select-scroll" @scroll="onScroll">
          <div role="presentation" :style="{ position: 'relative', width: '100%', height: `${totalHeight}px` }">
            <ComboboxItem
              v-for="row in visibleItems"
              :key="row.option.deviceId"
              :value="row.option"
              class="ek-device-select-option"
              :aria-posinset="row.index + 1"
              :aria-setsize="filtered.length"
              :style="{ transform: `translateY(${row.index * ROW_HEIGHT}px)` }"
            >
              <span class="ek-device-select-check" aria-hidden="true"><ComboboxItemIndicator>✓</ComboboxItemIndicator></span>
              <span class="ek-device-select-name">{{ row.option.deviceName }}</span>
              <small class="ek-device-select-id">{{ row.option.deviceId }}</small>
            </ComboboxItem>
          </div>
        </ComboboxViewport>
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>
</template>
