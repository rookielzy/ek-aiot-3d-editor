import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { AuthoredCameraView } from "../cameras/types";
import {
  evaluateBoundedMotionFrame,
  type CameraTransitionMotion,
  type NodeMotionPlayback
} from "../snapshot/node-motion";
import type { ViewportCameraControls } from "./viewport-controls";

export interface RuntimeCameraBrowseState {
  position: Vector3;
  quaternion: Quaternion;
  target: Vector3;
  fov: number;
  near: number;
  far: number;
}

export interface ActiveCameraTransitionTrack {
  motion: CameraTransitionMotion;
  from: RuntimeCameraBrowseState;
  to: AuthoredCameraView;
}

const TEMP_DIRECTION = new Vector3();
const TEMP_POSITION = new Vector3();
const TEMP_TARGET = new Vector3();

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function updateControlsWithoutDamping(
  controls: ViewportCameraControls,
  target: Vector3,
  saveState: boolean
): void {
  const damped = controls as ViewportCameraControls & { enableDamping?: boolean };
  const hadDamping = damped.enableDamping === true;
  if (hadDamping) {
    damped.enableDamping = false;
  }
  try {
    controls.target.copy(target);
    controls.update();
    if (saveState) {
      controls.saveState();
    }
  } finally {
    if (hadDamping) {
      damped.enableDamping = true;
    }
  }
}

function applyCameraPose(
  camera: PerspectiveCamera,
  controls: ViewportCameraControls | null | undefined,
  position: Vector3,
  target: Vector3,
  fov: number,
  near: number,
  far: number,
  saveState: boolean
): void {
  camera.position.copy(position);
  camera.fov = fov;
  camera.near = near;
  camera.far = far;
  const hasDistinctTarget = camera.position.distanceToSquared(target) > 1e-10;
  if (hasDistinctTarget) {
    camera.lookAt(target);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrix();
  camera.updateMatrixWorld(true);
  if (controls && hasDistinctTarget) {
    updateControlsWithoutDamping(controls, target, saveState);
  }
}

export function captureRuntimeCameraBrowseState(
  camera: PerspectiveCamera,
  controls?: ViewportCameraControls | null,
  referenceTarget?: readonly [number, number, number]
): RuntimeCameraBrowseState {
  const position = camera.position.clone();
  const quaternion = camera.quaternion.clone();
  let target: Vector3;
  if (controls) {
    target = controls.target.clone();
  } else {
    camera.getWorldDirection(TEMP_DIRECTION);
    if (TEMP_DIRECTION.lengthSq() === 0) {
      TEMP_DIRECTION.set(0, 0, -1);
    } else {
      TEMP_DIRECTION.normalize();
    }
    const distance = referenceTarget
      ? Math.max(
        1,
        position.distanceTo(TEMP_TARGET.set(referenceTarget[0], referenceTarget[1], referenceTarget[2]))
      )
      : 1;
    target = position.clone().addScaledVector(TEMP_DIRECTION, distance);
  }
  return {
    position,
    quaternion,
    target,
    fov: camera.fov,
    near: camera.near,
    far: camera.far
  };
}

export function restoreRuntimeCameraBrowseState(
  camera: PerspectiveCamera,
  state: RuntimeCameraBrowseState,
  controls?: ViewportCameraControls | null
): void {
  if (controls) {
    applyCameraPose(camera, controls, state.position, state.target, state.fov, state.near, state.far, true);
    return;
  }
  camera.position.copy(state.position);
  camera.quaternion.copy(state.quaternion);
  camera.fov = state.fov;
  camera.near = state.near;
  camera.far = state.far;
  camera.updateProjectionMatrix();
  camera.updateMatrix();
  camera.updateMatrixWorld(true);
}

export function createActiveCameraTransitionTrack(
  motion: CameraTransitionMotion,
  from: RuntimeCameraBrowseState,
  to: AuthoredCameraView
): ActiveCameraTransitionTrack {
  return {
    motion,
    from,
    to: {
      ...to,
      projection: { ...to.projection },
      position: [to.position[0], to.position[1], to.position[2]],
      target: [to.target[0], to.target[1], to.target[2]]
    }
  };
}

/**
 * Applies a single frame of a camera transition and returns true if further frames must be scheduled.
 */
export function applyCameraTransitionFrame(
  camera: PerspectiveCamera,
  controls: ViewportCameraControls | null | undefined,
  track: ActiveCameraTransitionTrack,
  elapsedMs: number
): boolean {
  const delaySeconds = track.motion.delaySeconds ?? 0;
  if (elapsedMs < delaySeconds * 1000) {
    return true;
  }
  const playback: NodeMotionPlayback = {
    mode: "once",
    delaySeconds,
    endBehavior: "hold"
  };
  const { progress, active } = evaluateBoundedMotionFrame(
    elapsedMs,
    track.motion.durationSeconds,
    track.motion.easing,
    playback
  );

  if (!active) {
    TEMP_POSITION.set(track.to.position[0], track.to.position[1], track.to.position[2]);
    TEMP_TARGET.set(track.to.target[0], track.to.target[1], track.to.target[2]);
    applyCameraPose(
      camera,
      controls,
      TEMP_POSITION,
      TEMP_TARGET,
      track.to.projection.fov,
      track.to.near,
      track.to.far,
      true
    );
    return false;
  }

  TEMP_POSITION.set(
    track.from.position.x + (track.to.position[0] - track.from.position.x) * progress,
    track.from.position.y + (track.to.position[1] - track.from.position.y) * progress,
    track.from.position.z + (track.to.position[2] - track.from.position.z) * progress
  );
  TEMP_TARGET.set(
    track.from.target.x + (track.to.target[0] - track.from.target.x) * progress,
    track.from.target.y + (track.to.target[1] - track.from.target.y) * progress,
    track.from.target.z + (track.to.target[2] - track.from.target.z) * progress
  );
  const fov = clampNumber(
    track.from.fov + (track.to.projection.fov - track.from.fov) * progress,
    1,
    179
  );
  const near = Math.max(0.001, track.from.near + (track.to.near - track.from.near) * progress);
  const far = Math.max(near + 0.01, track.from.far + (track.to.far - track.from.far) * progress);

  applyCameraPose(camera, controls, TEMP_POSITION, TEMP_TARGET, fov, near, far, false);
  return true;
}
