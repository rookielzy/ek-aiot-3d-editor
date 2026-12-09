import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VIEWPORT_HELPER_SETTINGS,
  EditorViewportHelperState,
  normalizeViewportHelperColor
} from "./viewport-helper-state";

describe("editor viewport helper state", () => {
  it("keeps helper visibility, hover, and snap feedback session-only", () => {
    const state = new EditorViewportHelperState({ grid: true, axes: true });
    const subscriber = vi.fn();
    state.subscribe(subscriber);

    state.toggle("grid");
    state.setHover("object-a");
    state.setSnapFeedback({
      status: "dragging-snapped",
      nodeId: "object-a",
      mode: "translate",
      increment: 0.5,
      channelSnapped: true,
      before: [0, 0, 0],
      preview: [1.24, -0.26, 0],
      snapped: [1, -0.5, 0]
    });

    expect(state.get()).toMatchObject({
      visibility: { grid: false, axes: true },
      hoverNodeId: "object-a",
      snapFeedback: {
        status: "dragging-snapped",
        nodeId: "object-a",
        snapped: [1, -0.5, 0]
      }
    });
    expect(subscriber).toHaveBeenCalledTimes(4);

    state.reset();

    expect(state.get()).toMatchObject({
      visibility: { grid: true, axes: true },
      hoverNodeId: null,
      snapFeedback: { status: "idle", nodeId: null }
    });
  });

  it("seeds runtime defaults once without overwriting user-owned visibility", () => {
    const state = new EditorViewportHelperState();

    state.seedVisibility({ grid: true, axes: true, hover: true });
    expect(state.get().visibility).toMatchObject({
      grid: true,
      axes: true,
      hover: true
    });

    state.setVisibility({ grid: false });
    state.seedVisibility({ grid: true, floor: true });

    expect(state.get().visibility).toMatchObject({
      grid: false,
      floor: false,
      axes: true,
      hover: true
    });
  });

  it("treats constructor visibility as explicit user-owned defaults", () => {
    const state = new EditorViewportHelperState({ floor: true });

    state.seedVisibility({ grid: true, axes: true, floor: false });
    expect(state.get().visibility).toMatchObject({
      grid: false,
      axes: false,
      floor: true
    });

    state.setVisibility({ floor: false });
    state.reset();
    state.seedVisibility({ grid: true });

    expect(state.get().visibility).toMatchObject({
      grid: false,
      floor: true
    });
  });

  it("clears transient hover and snap feedback when their helpers are hidden", () => {
    const state = new EditorViewportHelperState({ hover: true, snapFeedback: true });
    state.setHover("object-a");
    state.setSnapFeedback({
      status: "dragging-snapped",
      nodeId: "object-a",
      mode: "translate",
      increment: 0.5,
      channelSnapped: true,
      before: [0, 0, 0],
      preview: [1, 0, 0],
      snapped: [1, 0, 0]
    });

    state.setVisibility({ hover: false, snapFeedback: false });

    expect(state.get()).toMatchObject({
      hoverNodeId: null,
      snapFeedback: {
        status: "idle",
        nodeId: null
      }
    });
  });

  it("manages grid and floor settings with seeding, reset, and validation guards", () => {
    const state = new EditorViewportHelperState();
    const subscriber = vi.fn();
    state.subscribe(subscriber);

    expect(state.get().settings).toEqual(DEFAULT_VIEWPORT_HELPER_SETTINGS);

    state.seedSettings({
      grid: { size: 30, divisions: 40, color: "#dde1e7", centerLineColor: 0xc5ccd8 },
      floor: { size: 40, color: "#223344", opacity: 0.45 }
    });
    expect(state.get().settings).toEqual({
      grid: { size: 30, divisions: 40, color: "#dde1e7", centerLineColor: "#c5ccd8" },
      floor: { size: 40, color: "#223344", opacity: 0.45 }
    });

    // Updating settings marks settings as user-owned; subsequent seeds do not overwrite them.
    state.setSettings({ grid: { size: 60, color: "#123456" }, floor: { opacity: 0.8 } });
    state.seedSettings({ grid: { size: 10 }, floor: { size: 10 } });
    expect(state.get().settings).toEqual({
      grid: { size: 60, divisions: 40, color: "#123456", centerLineColor: "#c5ccd8" },
      floor: { size: 40, color: "#223344", opacity: 0.8 }
    });

    // Invalid updates fall back to current valid values without emitting spurious notifications.
    const callsBeforeInvalid = subscriber.mock.calls.length;
    state.setSettings({
      grid: { size: -10, divisions: 0, color: "not-a-color" },
      floor: { size: Number.NaN, opacity: 2, color: "invalid" }
    });
    expect(subscriber).toHaveBeenCalledTimes(callsBeforeInvalid);
    expect(state.get().settings.grid.size).toBe(60);
    expect(state.get().settings.floor.opacity).toBe(0.8);

    // Scoped reset restores only the requested helper to seeded defaults.
    state.resetSettings("grid");
    expect(state.get().settings).toEqual({
      grid: { size: 30, divisions: 40, color: "#dde1e7", centerLineColor: "#c5ccd8" },
      floor: { size: 40, color: "#223344", opacity: 0.8 }
    });

    state.resetSettings();
    expect(state.get().settings).toEqual({
      grid: { size: 30, divisions: 40, color: "#dde1e7", centerLineColor: "#c5ccd8" },
      floor: { size: 40, color: "#223344", opacity: 0.45 }
    });

    // Full reset clears seeded baseline and returns to constructor defaults.
    state.reset();
    expect(state.get().settings).toEqual(DEFAULT_VIEWPORT_HELPER_SETTINGS);
  });

  it("keeps visibility seeding independent from settings seeding", () => {
    const state = new EditorViewportHelperState();
    state.setVisibility({ grid: true });
    state.seedSettings({ grid: { size: 50, divisions: 50 } });
    expect(state.get().settings.grid).toMatchObject({ size: 50, divisions: 50 });

    state.setSettings({ floor: { size: 32 } });
    state.seedVisibility({ floor: true });
    expect(state.get().visibility.floor).toBe(false);
    expect(state.get().settings.floor.size).toBe(32);
  });

  it("normalizes hex, shorthand hex, rgb, and numeric colors", () => {
    expect(normalizeViewportHelperColor("#AbC")).toBe("#aabbcc");
    expect(normalizeViewportHelperColor("#112233")).toBe("#112233");
    expect(normalizeViewportHelperColor("rgb(16, 32, 48)")).toBe("#102030");
    expect(normalizeViewportHelperColor(0x475569)).toBe("#475569");
    expect(normalizeViewportHelperColor("rgb(256, 0, 0)")).toBeNull();
    expect(normalizeViewportHelperColor("#12345")).toBeNull();
    expect(normalizeViewportHelperColor(-1)).toBeNull();
  });
});
