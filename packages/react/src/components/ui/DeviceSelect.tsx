// Combobox composition adapted from shadcn/ui (MIT): https://ui.shadcn.com/docs/components/base/combobox
import { Combobox } from "@base-ui/react/combobox";
import { useRef, useState, type CSSProperties } from "react";
import type { DataDeviceListItem } from "@ek-aiot/3d-editor-core";
import { DeviceOptions, type DeviceVirtualizer } from "./DeviceOptions";
import { getPortalTheme } from "./Popover";
import { Input } from "./Input";
import "./device-select.css";

export interface DeviceSelectProps {
  items: readonly DataDeviceListItem[];
  value: DataDeviceListItem | null;
  onSelect(device: DataDeviceListItem): void;
  label: string;
  empty: string;
  disabled?: boolean;
}

export function DeviceSelect({ items, value, onSelect, label, empty, disabled }: DeviceSelectProps) {
  const virtualizer = useRef<DeviceVirtualizer | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [theme, setTheme] = useState<CSSProperties>();
  const [query, setQuery] = useState("");

  return (
    <Combobox.Root
      items={items}
      value={value}
      inputValue={query}
      virtualized
      openOnInputClick
      disabled={disabled}
      onInputValueChange={(next, event) => {
        if (event.reason === "item-press") {
          setQuery("");
          return;
        }
        if (event.reason === "none") {
          return;
        }
        setQuery(next);
      }}
      onValueChange={(next, event) => {
        if (event.reason === "escape-key") {
          event.cancel();
          return;
        }
        if (next) {
          setQuery("");
          onSelect(next);
        }
      }}
      itemToStringLabel={(device) => device.deviceName}
      itemToStringValue={(device) => device.deviceId}
      isItemEqualToValue={(device, selected) => device.deviceId === selected.deviceId}
      onOpenChange={(open) => {
        if (open) {
          setTheme(getPortalTheme(input.current));
        } else {
          setQuery("");
        }
      }}
      filter={(device, text) => {
        const search = text.trim().toLocaleLowerCase();
        if (!search) return true;
        return (
          device.deviceName.toLocaleLowerCase().includes(search) ||
          device.deviceId.toLocaleLowerCase().includes(search)
        );
      }}
      onItemHighlighted={(device, event) => {
        if (device && event.reason !== "pointer") {
          virtualizer.current?.scrollToIndex(event.index, { align: "auto" });
        }
      }}
    >
      <Combobox.Input render={<Input ref={input} disabled={disabled} />} aria-label={label} placeholder={label} />
      <Combobox.Portal>
        <Combobox.Positioner className="ek-device-select-positioner" sideOffset={4} collisionPadding={8}>
          <Combobox.Popup className="ek-ui-scope ek-ui-popup ek-ui-popover ek-device-select-popup" style={theme}>
            <Combobox.Empty className="ek-device-select-empty">{empty}</Combobox.Empty>
            <Combobox.List>
              <DeviceOptions virtualizer={virtualizer} />
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
