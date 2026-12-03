// Combobox virtualized list composition adapted from shadcn/ui (MIT): https://ui.shadcn.com/docs/components/base/combobox
import { Combobox } from "@base-ui/react/combobox";
import {
  observeElementRect as defaultObserveElementRect,
  useVirtualizer,
  type Rect,
  type Virtualizer
} from "@tanstack/react-virtual";
import { useRef, type RefObject } from "react";
import type { DataDeviceListItem } from "@ek-aiot/3d-editor-core";

export type DeviceVirtualizer = Virtualizer<HTMLDivElement, Element>;

const FALLBACK_LIST_RECT: Rect = { width: 280, height: 256 };

function observeDeviceListRect(
  instance: Virtualizer<HTMLDivElement, Element>,
  cb: (rect: Rect) => void
) {
  return defaultObserveElementRect(instance, (rect) => {
    if (rect.height > 0) {
      cb(rect);
      return;
    }
    cb({
      width: rect.width > 0 ? rect.width : FALLBACK_LIST_RECT.width,
      height: FALLBACK_LIST_RECT.height
    });
  });
}

export function DeviceOptions({ virtualizer }: { virtualizer: RefObject<DeviceVirtualizer | null> }) {
  const items = Combobox.useFilteredItems<DataDeviceListItem>();
  const scroll = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 34,
    getItemKey: (index) => items[index]!.deviceId,
    initialRect: FALLBACK_LIST_RECT,
    observeElementRect: observeDeviceListRect,
    overscan: 6
  });
  virtualizer.current = rows;
  return (
    <div className="ek-device-select-scroll" ref={scroll}>
      <div role="presentation" style={{ position: "relative", height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map((row) => {
          const item = items[row.index]!;
          return (
            <Combobox.Item
              key={row.key}
              value={item}
              index={row.index}
              className="ek-device-select-option"
              aria-posinset={row.index + 1}
              aria-setsize={items.length}
              style={{ height: row.size, transform: `translateY(${row.start}px)` }}
            >
              <span className="ek-device-select-check" aria-hidden="true">
                <Combobox.ItemIndicator>✓</Combobox.ItemIndicator>
              </span>
              <span className="ek-device-select-name">{item.deviceName}</span>
              <small className="ek-device-select-id">{item.deviceId}</small>
            </Combobox.Item>
          );
        })}
      </div>
    </div>
  );
}
