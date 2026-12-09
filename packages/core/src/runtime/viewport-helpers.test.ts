import { BoxGeometry, DoubleSide, GridHelper, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, type Line } from "three";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VIEWPORT_HELPER_SETTINGS,
  IDLE_VIEWPORT_SNAP_FEEDBACK,
  type ViewportHelperSettings,
  type ViewportHelperVisibility
} from "../editor/viewport-helper-state";
import { ThreeObjectMap } from "./three-object-map";
import { RuntimeViewportHelpers } from "./viewport-helpers";

describe("runtime viewport helpers", () => {
  it("creates runtime-only grid, floor, and axes helpers without registering pickable targets", () => {
    const scene = new Object3D();
    const objects = new ThreeObjectMap();
    const helpers = new RuntimeViewportHelpers(scene, objects, createOptions());

    expect(helpers.setState({
      visibility: createVisibility({
        grid: true,
        floor: true,
        axes: true,
        selectionBounds: true,
        hover: false,
        snapFeedback: false
      }),
      hoverNodeId: null,
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    })).toBe(true);

    expect(scene.children.map((object) => object.userData.viewportHelper).sort()).toEqual(["axes", "floor", "grid"]);
    expect(scene.children.every((object) => object.userData.runtimeOnly)).toBe(true);
    expect([...objects.targetEntries()]).toEqual([]);

    helpers.dispose();

    expect(scene.children).toHaveLength(0);
  });

  it("syncs hover feedback against node targets and disposes it when disabled", () => {
    const scene = new Object3D();
    const objects = new ThreeObjectMap();
    const target = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    objects.set("object-a", target, { objectId: "object-a", pickable: true, transformable: true });
    const helpers = new RuntimeViewportHelpers(scene, objects, createOptions());

    helpers.setState({
      visibility: createVisibility({
        grid: false,
        floor: false,
        axes: false,
        selectionBounds: true,
        hover: true,
        snapFeedback: false
      }),
      hoverNodeId: "object-a",
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    });

    expect(scene.children.find((object) => object.userData.hoverHelper)?.userData).toMatchObject({
      runtimeOnly: true,
      viewportHelper: "hover",
      sceneNodeId: "object-a",
      sceneObjectId: "object-a"
    });

    helpers.setState({
      visibility: createVisibility({
        grid: false,
        floor: false,
        axes: false,
        selectionBounds: true,
        hover: false,
        snapFeedback: false
      }),
      hoverNodeId: "object-a",
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    });

    expect(scene.children.some((object) => object.userData.hoverHelper)).toBe(false);
  });

  it("syncs snap feedback guide lines and clears them when hidden or stale", () => {
    const scene = new Object3D();
    const objects = new ThreeObjectMap();
    const target = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    objects.set("object-a", target, { objectId: "object-a", pickable: true, transformable: true });
    const helpers = new RuntimeViewportHelpers(scene, objects, createOptions());

    helpers.setState({
      visibility: createVisibility({
        grid: false,
        floor: false,
        axes: false,
        selectionBounds: true,
        hover: false,
        snapFeedback: true
      }),
      hoverNodeId: null,
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: {
        status: "dragging-snapped",
        nodeId: "object-a",
        mode: "translate",
        increment: 0.5,
        channelSnapped: true,
        before: [0, 0, 0],
        preview: [1.24, 0, 0],
        snapped: [1, 0, 0]
      }
    });

    const helper = scene.children.find((object) => object.userData.snapFeedbackHelper) as Line | undefined;
    expect(helper?.userData).toMatchObject({
      runtimeOnly: true,
      viewportHelper: "snapFeedback",
      sceneNodeId: "object-a",
      snapStatus: "dragging-snapped"
    });
    expect([...objects.targetEntries()]).toEqual([["object-a", expect.objectContaining({ object: target })]]);
    const originalGeometry = helper?.geometry;

    helpers.setState({
      visibility: createVisibility({
        grid: false,
        floor: false,
        axes: false,
        selectionBounds: true,
        hover: false,
        snapFeedback: true
      }),
      hoverNodeId: null,
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: {
        status: "dragging-unsnapped",
        nodeId: "object-a",
        mode: "translate",
        increment: null,
        channelSnapped: false,
        before: [0, 0, 0],
        preview: [2, 0, 0],
        snapped: [2, 0, 0]
      }
    });

    const updatedHelper = scene.children.find((object) => object.userData.snapFeedbackHelper) as Line | undefined;
    expect(updatedHelper).toBe(helper);
    expect(updatedHelper?.geometry).not.toBe(originalGeometry);
    expect(updatedHelper?.userData.snapStatus).toBe("dragging-unsnapped");

    helpers.setState({
      visibility: createVisibility({
        grid: false,
        floor: false,
        axes: false,
        selectionBounds: true,
        hover: false,
        snapFeedback: false
      }),
      hoverNodeId: null,
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: {
        status: "dragging-unsnapped",
        nodeId: "object-a",
        mode: "translate",
        increment: null,
        channelSnapped: false
      }
    });

    expect(scene.children.some((object) => object.userData.snapFeedbackHelper)).toBe(false);

    helpers.setState({
      visibility: createVisibility({
        grid: false,
        floor: false,
        axes: false,
        selectionBounds: true,
        hover: false,
        snapFeedback: true
      }),
      hoverNodeId: null,
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: {
        status: "dragging-snapped",
        nodeId: "missing",
        mode: "translate",
        increment: 0.5,
        channelSnapped: true
      }
    });

    expect(scene.children.some((object) => object.userData.snapFeedbackHelper)).toBe(false);

    helpers.setState({
      visibility: createVisibility({
        grid: false,
        floor: false,
        axes: false,
        selectionBounds: true,
        hover: false,
        snapFeedback: true
      }),
      hoverNodeId: null,
      settings: DEFAULT_VIEWPORT_HELPER_SETTINGS,
      snapFeedback: {
        status: "dragging-snapped",
        nodeId: "object-a",
        mode: "translate",
        increment: 0.5,
        channelSnapped: true
      }
    });
    expect(scene.children.some((object) => object.userData.snapFeedbackHelper)).toBe(true);

    helpers.dispose();

    expect(scene.children).toHaveLength(0);
  });

  it("rebuilds grid and updates floor live when helper settings change and disposes replaced resources", () => {
    const scene = new Object3D();
    const objects = new ThreeObjectMap();
    const helpers = new RuntimeViewportHelpers(scene, objects, createOptions());

    const visibility = createVisibility({ grid: true, floor: true });
    const initialSettings: ViewportHelperSettings = {
      grid: { size: 20, divisions: 20, color: "#475569", centerLineColor: "#94a3b8" },
      floor: { size: 20, color: "#1e293b", opacity: 0.22 }
    };

    expect(helpers.setState({
      visibility,
      settings: initialSettings,
      hoverNodeId: null,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    })).toBe(true);

    const initialGrid = scene.children.find((object) => object.userData.viewportHelper === "grid") as GridHelper;
    const initialFloor = scene.children.find((object) => object.userData.viewportHelper === "floor") as Mesh<PlaneGeometry, MeshBasicMaterial>;
    expect(initialGrid).toBeInstanceOf(GridHelper);
    expect(initialFloor).toBeInstanceOf(Mesh);
    expect(initialFloor.geometry.parameters.width).toBe(20);
    expect(initialFloor.material.color.getHexString()).toBe("1e293b");
    expect(initialFloor.material.opacity).toBeCloseTo(0.22);
    expect(initialFloor.material.side).toBe(DoubleSide);

    // Repeating the same settings is a no-op.
    expect(helpers.setState({
      visibility,
      settings: initialSettings,
      hoverNodeId: null,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    })).toBe(false);

    const gridGeoDispose = vi.spyOn(initialGrid.geometry, "dispose");
    const floorGeoDispose = vi.spyOn(initialFloor.geometry, "dispose");

    const updatedSettings: ViewportHelperSettings = {
      grid: { size: 40, divisions: 10, color: "#ff0000", centerLineColor: "#00ff00" },
      floor: { size: 36, color: "#336699", opacity: 0.65 }
    };
    expect(helpers.setState({
      visibility,
      settings: updatedSettings,
      hoverNodeId: null,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    })).toBe(true);

    const updatedGrid = scene.children.find((object) => object.userData.viewportHelper === "grid") as GridHelper;
    const updatedFloor = scene.children.find((object) => object.userData.viewportHelper === "floor") as Mesh<PlaneGeometry, MeshBasicMaterial>;
    expect(updatedGrid).not.toBe(initialGrid);
    expect(gridGeoDispose).toHaveBeenCalledTimes(1);
    expect(updatedGrid.userData).toMatchObject({ runtimeOnly: true, viewportHelper: "grid" });
    // GridHelper draws (divisions + 1) lines along X and Z -> (10 + 1) * 2 * 2 = 44 vertices.
    expect(updatedGrid.geometry.attributes.position.count).toBe(44);
    expect(updatedGrid.geometry.boundingSphere?.radius ?? 0).toBeGreaterThanOrEqual(0);
    const positions = updatedGrid.geometry.attributes.position.array as Float32Array;
    const maxCoord = Math.max(...Array.from(positions).map((value) => Math.abs(value)));
    expect(maxCoord).toBeCloseTo(20); // size 40 spans [-20, 20]

    expect(updatedFloor).toBe(initialFloor);
    expect(floorGeoDispose).toHaveBeenCalledTimes(1);
    expect(updatedFloor.geometry.parameters.width).toBe(36);
    expect(updatedFloor.geometry.parameters.height).toBe(36);
    expect(updatedFloor.material.color.getHexString()).toBe("336699");
    expect(updatedFloor.material.opacity).toBeCloseTo(0.65);
    expect([...objects.targetEntries()]).toEqual([]);

    // Updating only floor color/opacity does not reallocate floor geometry.
    const nextFloorGeoDispose = vi.spyOn(updatedFloor.geometry, "dispose");
    expect(helpers.setState({
      visibility,
      settings: {
        ...updatedSettings,
        floor: { size: 36, color: "#abcdef", opacity: 0.9 }
      },
      hoverNodeId: null,
      snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
    })).toBe(true);
    expect(nextFloorGeoDispose).not.toHaveBeenCalled();
    expect(updatedFloor.material.color.getHexString()).toBe("abcdef");
    expect(updatedFloor.material.opacity).toBeCloseTo(0.9);

    helpers.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

function createOptions() {
  return {
    enabled: true,
    visibility: {
      grid: true,
      floor: false,
      axes: true,
      selectionBounds: true,
      hover: true,
      snapFeedback: true,
      lightGizmos: true,
      lightTargets: true,
      shadowCameras: false
    },
    grid: true,
    floor: false,
    axes: true,
    selectionBounds: true,
    hover: true,
    snapFeedback: true,
    lightGizmos: true,
    lightTargets: true,
    shadowCameras: false,
    gridSize: 20,
    gridDivisions: 20,
    gridColor: 0x475569,
    gridCenterLineColor: 0x94a3b8,
    floorSize: 20,
    floorColor: 0x1e293b,
    floorOpacity: 0.22,
    axesSize: 2,
    hoverColor: 0x7dd3fc,
    snapColor: 0xf59e0b
  } as const;
}

function createVisibility(patch: Partial<ViewportHelperVisibility>): ViewportHelperVisibility {
  return {
    grid: false,
    floor: false,
    axes: false,
    selectionBounds: false,
    hover: false,
    snapFeedback: false,
    lightGizmos: false,
    lightTargets: false,
    shadowCameras: false,
    ...patch
  };
}
