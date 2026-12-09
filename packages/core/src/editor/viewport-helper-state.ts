export type ViewportHelperKey =
  | "grid"
  | "floor"
  | "axes"
  | "selectionBounds"
  | "hover"
  | "snapFeedback"
  | "lightGizmos"
  | "lightTargets"
  | "shadowCameras";

export type ViewportHelperVisibility = Record<ViewportHelperKey, boolean>;

export interface ViewportGridSettings {
  size: number;
  divisions: number;
  color: string;
  centerLineColor: string;
}

export interface ViewportFloorSettings {
  size: number;
  color: string;
  opacity: number;
}

export interface ViewportHelperSettings {
  grid: ViewportGridSettings;
  floor: ViewportFloorSettings;
}

export interface ViewportGridSettingsPatch {
  size?: number;
  divisions?: number;
  color?: number | string;
  centerLineColor?: number | string;
}

export interface ViewportFloorSettingsPatch {
  size?: number;
  color?: number | string;
  opacity?: number;
}

export interface ViewportHelperSettingsPatch {
  grid?: ViewportGridSettingsPatch;
  floor?: ViewportFloorSettingsPatch;
}

export interface ViewportSnapFeedbackState {
  status: "idle" | "dragging-unsnapped" | "dragging-snapped" | "disabled" | "invalid";
  nodeId: string | null;
  mode: "translate" | "rotate" | "scale" | null;
  increment: number | null;
  channelSnapped: boolean;
  before?: [number, number, number];
  preview?: [number, number, number];
  snapped?: [number, number, number];
}

export interface ViewportHelperStateSnapshot {
  visibility: ViewportHelperVisibility;
  settings: ViewportHelperSettings;
  hoverNodeId: string | null;
  snapFeedback: ViewportSnapFeedbackState;
}

export type ViewportHelperSubscriber = (snapshot: ViewportHelperStateSnapshot) => void;

export const VIEWPORT_HELPER_LIMITS = Object.freeze({
  gridSize: Object.freeze({ min: 0.1, max: 10000 }),
  gridDivisions: Object.freeze({ min: 1, max: 1000 }),
  floorSize: Object.freeze({ min: 0.1, max: 10000 }),
  floorOpacity: Object.freeze({ min: 0, max: 1 })
});

export const DEFAULT_VIEWPORT_GRID_SETTINGS: ViewportGridSettings = Object.freeze({
  size: 20,
  divisions: 20,
  color: "#475569",
  centerLineColor: "#94a3b8"
});

export const DEFAULT_VIEWPORT_FLOOR_SETTINGS: ViewportFloorSettings = Object.freeze({
  size: 20,
  color: "#1e293b",
  opacity: 0.22
});

export const DEFAULT_VIEWPORT_HELPER_SETTINGS: ViewportHelperSettings = Object.freeze({
  grid: DEFAULT_VIEWPORT_GRID_SETTINGS,
  floor: DEFAULT_VIEWPORT_FLOOR_SETTINGS
});

export const DEFAULT_VIEWPORT_HELPER_VISIBILITY: ViewportHelperVisibility = Object.freeze({
  grid: false,
  floor: false,
  axes: false,
  selectionBounds: false,
  hover: false,
  snapFeedback: false,
  lightGizmos: false,
  lightTargets: false,
  shadowCameras: false
});

export const DEFAULT_WORKBENCH_VIEWPORT_HELPER_VISIBILITY: ViewportHelperVisibility = Object.freeze({
  grid: true,
  floor: false,
  axes: true,
  selectionBounds: true,
  hover: true,
  snapFeedback: true,
  lightGizmos: true,
  lightTargets: true,
  shadowCameras: false
});

export const IDLE_VIEWPORT_SNAP_FEEDBACK: ViewportSnapFeedbackState = Object.freeze({
  status: "idle",
  nodeId: null,
  mode: null,
  increment: null,
  channelSnapped: false
});

export class EditorViewportHelperState {
  #initialVisibility: ViewportHelperVisibility;
  #initialVisibilitySeeded: boolean;
  #visibilitySeeded: boolean;
  #initialSettings: ViewportHelperSettings;
  #initialSettingsSeeded: boolean;
  #settingsSeeded: boolean;
  #seededSettings: ViewportHelperSettings;
  #snapshot: ViewportHelperStateSnapshot;
  #subscribers = new Set<ViewportHelperSubscriber>();

  constructor(
    initialVisibility?: Partial<ViewportHelperVisibility>,
    initialSettings?: ViewportHelperSettingsPatch
  ) {
    this.#initialVisibility = normalizeViewportHelperVisibility(initialVisibility);
    this.#initialVisibilitySeeded = initialVisibility !== undefined;
    this.#visibilitySeeded = this.#initialVisibilitySeeded;
    this.#initialSettings = normalizeViewportHelperSettings(initialSettings);
    this.#initialSettingsSeeded = initialSettings !== undefined;
    this.#settingsSeeded = this.#initialSettingsSeeded;
    this.#seededSettings = this.#initialSettings;
    this.#snapshot = freezeViewportHelperSnapshot({
      visibility: this.#initialVisibility,
      settings: this.#initialSettings,
      hoverNodeId: null,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    });
  }

  get(): ViewportHelperStateSnapshot {
    return this.#snapshot;
  }

  setVisibility(patch: Partial<ViewportHelperVisibility>): ViewportHelperStateSnapshot {
    this.#visibilitySeeded = true;
    const visibility = normalizeViewportHelperVisibility({
      ...this.#snapshot.visibility,
      ...patch
    });
    if (sameViewportHelperVisibility(this.#snapshot.visibility, visibility)) {
      return this.get();
    }
    this.#snapshot = freezeViewportHelperSnapshot({
      ...this.#snapshot,
      visibility,
      hoverNodeId: visibility.hover ? this.#snapshot.hoverNodeId : null,
      snapFeedback: visibility.snapFeedback ? this.#snapshot.snapFeedback : IDLE_VIEWPORT_SNAP_FEEDBACK
    });
    this.#notify();
    return this.get();
  }

  seedVisibility(visibility: Partial<ViewportHelperVisibility>): ViewportHelperStateSnapshot {
    if (this.#visibilitySeeded) {
      return this.get();
    }
    return this.setVisibility(visibility);
  }

  toggle(key: ViewportHelperKey): ViewportHelperStateSnapshot {
    return this.setVisibility({ [key]: !this.#snapshot.visibility[key] });
  }

  setSettings(patch: ViewportHelperSettingsPatch): ViewportHelperStateSnapshot {
    this.#settingsSeeded = true;
    const settings = normalizeViewportHelperSettings(patch, this.#snapshot.settings);
    if (sameViewportHelperSettings(this.#snapshot.settings, settings)) {
      return this.get();
    }
    this.#snapshot = freezeViewportHelperSnapshot({
      ...this.#snapshot,
      settings
    });
    this.#notify();
    return this.get();
  }

  seedSettings(settings: ViewportHelperSettingsPatch): ViewportHelperStateSnapshot {
    if (this.#settingsSeeded) {
      return this.get();
    }
    const normalized = normalizeViewportHelperSettings(settings, this.#initialSettings);
    this.#seededSettings = normalized;
    return this.setSettings(normalized);
  }

  resetSettings(target?: "grid" | "floor"): ViewportHelperStateSnapshot {
    const baseline = this.#seededSettings;
    if (target === "grid") {
      return this.setSettings({ grid: baseline.grid });
    }
    if (target === "floor") {
      return this.setSettings({ floor: baseline.floor });
    }
    return this.setSettings(baseline);
  }

  setHover(nodeId: string | null): ViewportHelperStateSnapshot {
    if (this.#snapshot.hoverNodeId === nodeId) {
      return this.get();
    }
    this.#snapshot = freezeViewportHelperSnapshot({
      ...this.#snapshot,
      hoverNodeId: nodeId
    });
    this.#notify();
    return this.get();
  }

  setSnapFeedback(feedback: ViewportSnapFeedbackState): ViewportHelperStateSnapshot {
    this.#snapshot = freezeViewportHelperSnapshot({
      ...this.#snapshot,
      snapFeedback: feedback
    });
    this.#notify();
    return this.get();
  }

  reset(): ViewportHelperStateSnapshot {
    this.#visibilitySeeded = this.#initialVisibilitySeeded;
    this.#settingsSeeded = this.#initialSettingsSeeded;
    this.#seededSettings = this.#initialSettings;
    this.#snapshot = freezeViewportHelperSnapshot({
      visibility: this.#initialVisibility,
      settings: this.#initialSettings,
      hoverNodeId: null,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    });
    this.#notify();
    return this.get();
  }

  subscribe(subscriber: ViewportHelperSubscriber): () => void {
    this.#subscribers.add(subscriber);
    subscriber(this.get());
    return () => {
      this.#subscribers.delete(subscriber);
    };
  }

  clear(): void {
    this.#subscribers.clear();
  }

  #notify(): void {
    const snapshot = this.get();
    for (const subscriber of [...this.#subscribers]) {
      subscriber(snapshot);
    }
  }
}

export function normalizeViewportHelperVisibility(
  visibility: Partial<ViewportHelperVisibility> | undefined
): ViewportHelperVisibility {
  return Object.freeze({
    grid: visibility?.grid ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.grid,
    floor: visibility?.floor ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.floor,
    axes: visibility?.axes ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.axes,
    selectionBounds: visibility?.selectionBounds ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.selectionBounds,
    hover: visibility?.hover ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.hover,
    snapFeedback: visibility?.snapFeedback ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.snapFeedback,
    lightGizmos: visibility?.lightGizmos ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.lightGizmos,
    lightTargets: visibility?.lightTargets ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.lightTargets,
    shadowCameras: visibility?.shadowCameras ?? DEFAULT_VIEWPORT_HELPER_VISIBILITY.shadowCameras
  });
}

export function normalizeViewportHelperColor(value: number | string | undefined): string | null {
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
      return null;
    }
    return `#${value.toString(16).padStart(6, "0")}`;
  }
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  const rgb = trimmed.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
  if (!rgb) {
    return null;
  }
  const channels = rgb.slice(1).map((channel) => Number(channel));
  if (channels.some((channel) => !Number.isInteger(channel) || channel < 0 || channel > 255)) {
    return null;
  }
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function normalizeViewportHelperSettings(
  patch: ViewportHelperSettingsPatch | undefined,
  fallback: ViewportHelperSettings = DEFAULT_VIEWPORT_HELPER_SETTINGS
): ViewportHelperSettings {
  const gridPatch = patch?.grid;
  const floorPatch = patch?.floor;
  const grid: ViewportGridSettings = Object.freeze({
    size: normalizeFiniteInRange(
      gridPatch?.size,
      fallback.grid.size,
      VIEWPORT_HELPER_LIMITS.gridSize.min,
      VIEWPORT_HELPER_LIMITS.gridSize.max
    ),
    divisions: normalizeIntegerInRange(
      gridPatch?.divisions,
      fallback.grid.divisions,
      VIEWPORT_HELPER_LIMITS.gridDivisions.min,
      VIEWPORT_HELPER_LIMITS.gridDivisions.max
    ),
    color: normalizeViewportHelperColor(gridPatch?.color) ?? fallback.grid.color,
    centerLineColor: normalizeViewportHelperColor(gridPatch?.centerLineColor) ?? fallback.grid.centerLineColor
  });
  const floor: ViewportFloorSettings = Object.freeze({
    size: normalizeFiniteInRange(
      floorPatch?.size,
      fallback.floor.size,
      VIEWPORT_HELPER_LIMITS.floorSize.min,
      VIEWPORT_HELPER_LIMITS.floorSize.max
    ),
    color: normalizeViewportHelperColor(floorPatch?.color) ?? fallback.floor.color,
    opacity: normalizeFiniteInRange(
      floorPatch?.opacity,
      fallback.floor.opacity,
      VIEWPORT_HELPER_LIMITS.floorOpacity.min,
      VIEWPORT_HELPER_LIMITS.floorOpacity.max
    )
  });
  return Object.freeze({ grid, floor });
}

export function sameViewportGridSettings(left: ViewportGridSettings, right: ViewportGridSettings): boolean {
  return left.size === right.size
    && left.divisions === right.divisions
    && left.color === right.color
    && left.centerLineColor === right.centerLineColor;
}

export function sameViewportFloorSettings(left: ViewportFloorSettings, right: ViewportFloorSettings): boolean {
  return left.size === right.size
    && left.color === right.color
    && left.opacity === right.opacity;
}

export function sameViewportHelperSettings(left: ViewportHelperSettings, right: ViewportHelperSettings): boolean {
  return sameViewportGridSettings(left.grid, right.grid)
    && sameViewportFloorSettings(left.floor, right.floor);
}

function normalizeFiniteInRange(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    return fallback;
  }
  return value;
}

function normalizeIntegerInRange(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    return fallback;
  }
  return value;
}

function freezeViewportHelperSnapshot(snapshot: ViewportHelperStateSnapshot): ViewportHelperStateSnapshot {
  return Object.freeze({
    visibility: Object.freeze({ ...snapshot.visibility }),
    settings: Object.freeze({
      grid: Object.freeze({ ...snapshot.settings.grid }),
      floor: Object.freeze({ ...snapshot.settings.floor })
    }),
    hoverNodeId: snapshot.hoverNodeId,
    snapFeedback: Object.freeze({ ...snapshot.snapFeedback })
  });
}

function sameViewportHelperVisibility(left: ViewportHelperVisibility, right: ViewportHelperVisibility): boolean {
  return left.grid === right.grid
    && left.floor === right.floor
    && left.axes === right.axes
    && left.selectionBounds === right.selectionBounds
    && left.hover === right.hover
    && left.snapFeedback === right.snapFeedback
    && left.lightGizmos === right.lightGizmos
    && left.lightTargets === right.lightTargets
    && left.shadowCameras === right.shadowCameras;
}
