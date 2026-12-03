<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type CSSProperties } from "vue";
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
const isOpen = ref(false);
const root = ref<{ highlightItem?: (value: DataDeviceListItem) => void } | null>(null);
const anchor = ref<{ $el: HTMLElement } | null>(null);
const viewport = ref<{ $el: HTMLElement } | null>(null);
const theme = ref<CSSProperties>();
const scrollTop = ref(0);
const viewportHeight = ref(FALLBACK_VIEWPORT_HEIGHT);
const highlightedIndex = ref(-1);
let resizeObserver: ResizeObserver | null = null;
let navigationToken = 0;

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

function setScrollTop(nextScrollTop: number): void {
  scrollTop.value = nextScrollTop;
  const element = viewport.value?.$el;
  if (element) element.scrollTop = nextScrollTop;
}

function scrollIndexIntoView(index: number): void {
  const itemTop = index * ROW_HEIGHT;
  const itemBottom = itemTop + ROW_HEIGHT;
  const viewTop = scrollTop.value;
  const viewBottom = viewTop + viewportHeight.value;
  let nextScrollTop = viewTop;
  if (itemTop < viewTop) {
    nextScrollTop = itemTop;
  } else if (itemBottom > viewBottom) {
    nextScrollTop = itemBottom - viewportHeight.value;
  }
  const maxScrollTop = Math.max(0, totalHeight.value - viewportHeight.value);
  nextScrollTop = Math.max(0, Math.min(maxScrollTop, nextScrollTop));
  setScrollTop(nextScrollTop);
}

watch(search, () => {
  navigationToken += 1;
  highlightedIndex.value = filtered.value.length > 0 ? 0 : -1;
  setScrollTop(0);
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
  element.scrollTop = scrollTop.value;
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
  isOpen.value = open;
  navigationToken += 1;
  if (open) {
    theme.value = getPortalTheme(anchor.value?.$el ?? null);
    const selectedIndex = props.value
      ? filtered.value.findIndex((item) => item.deviceId === props.value!.deviceId)
      : -1;
    if (selectedIndex >= 0) {
      highlightedIndex.value = selectedIndex;
      scrollIndexIntoView(selectedIndex);
    } else {
      highlightedIndex.value = filtered.value.length > 0 ? 0 : -1;
      setScrollTop(0);
    }
  } else {
    search.value = "";
    highlightedIndex.value = -1;
    setScrollTop(0);
  }
}

function handleHighlight(payload?: { ref: HTMLElement; value: unknown }): void {
  const item = payload?.value as DataDeviceListItem | undefined;
  if (!item) {
    highlightedIndex.value = -1;
    return;
  }
  highlightedIndex.value = filtered.value.findIndex((candidate) => candidate.deviceId === item.deviceId);
}

async function handleKeydown(event: KeyboardEvent): Promise<void> {
  if (!isOpen.value || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  const list = filtered.value;
  if (list.length === 0) {
    return;
  }
  let nextIndex: number | null = null;
  if (event.key === "ArrowDown") {
    nextIndex = highlightedIndex.value < 0 ? 0 : Math.min(list.length - 1, highlightedIndex.value + 1);
  } else if (event.key === "ArrowUp") {
    nextIndex = highlightedIndex.value < 0 ? list.length - 1 : Math.max(0, highlightedIndex.value - 1);
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = list.length - 1;
  }
  if (nextIndex === null) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const target = list[nextIndex];
  if (!target) {
    return;
  }
  const token = ++navigationToken;
  highlightedIndex.value = nextIndex;
  scrollIndexIntoView(nextIndex);
  await nextTick();
  if (token !== navigationToken || !isOpen.value || filtered.value[nextIndex]?.deviceId !== target.deviceId) {
    return;
  }
  root.value?.highlightItem?.(target);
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
    ref="root"
    :model-value="value ?? undefined"
    by="deviceId"
    open-on-click
    ignore-filter
    :disabled="disabled"
    @update:open="updateOpen"
    @update:model-value="handleSelect"
    @highlight="handleHighlight"
  >
    <ComboboxAnchor ref="anchor" @keydown.capture="handleKeydown">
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
