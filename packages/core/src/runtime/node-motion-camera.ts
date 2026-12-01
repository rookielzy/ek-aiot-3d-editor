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

export function evaluateCameraTransitionPose(
  from: RuntimeCameraBrowseState,
  to: AuthoredCameraView,
  motion: Pick<CameraTransitionMotion, "durationSeconds" | "easing" | "delaySeconds">,
  elapsedMs: number
): { pose: RuntimeCameraBrowseState; active: boolean } {
  const delaySeconds = motion.delaySeconds ?? 0;
  if (elapsedMs < delaySeconds * 1000) {
    return {
      pose: {
        position: from.position.clone(),
        quaternion: from.quaternion.clone(),
        target: from.target.clone(),
        fov: from.fov,
        near: from.near,
        far: from.far
      },
      active: true
    };
  }
  const playback: NodeMotionPlayback = {
    mode: "once",
    delaySeconds,
    endBehavior: "hold"
  };
  const { progress, active } = evaluateBoundedMotionFrame(
    elapsedMs,
    motion.durationSeconds,
    motion.easing,
    playback
  );
  if (!active) {
    return {
      pose: {
        position: new Vector3(to.position[0], to.position[1], to.position[2]),
        quaternion: from.quaternion.clone(),
        target: new Vector3(to.target[0], to.target[1], to.target[2]),
        fov: to.projection.fov,
        near: to.near,
        far: to.far
      },
      active: false
    };
  }
  const position = new Vector3(
    from.position.x + (to.position[0] - from.position.x) * progress,
    from.position.y + (to.position[1] - from.position.y) * progress,
    from.position.z + (to.position[2] - from.position.z) * progress
  );
  const target = new Vector3(
    from.target.x + (to.target[0] - from.target.x) * progress,
    from.target.y + (to.target[1] - from.target.y) * progress,
    from.target.z + (to.target[2] - from.target.z) * progress
  );
  const fov = clampNumber(from.fov + (to.projection.fov - from.fov) * progress, 1, 179);
  const near = Math.max(0.001, from.near + (to.near - from.near) * progress);
  const far = Math.max(near + 0.01, from.far + (to.far - from.far) * progress);
  return {
    pose: {
      position,
      quaternion: from.quaternion.clone(),
      target,
      fov,
      near,
      far
    },
    active: true
  };
}

export function applyRuntimeCameraBrowseState(
  camera: PerspectiveCamera,
  controls: ViewportCameraControls | null | undefined,
  state: RuntimeCameraBrowseState,
  saveState: boolean
): void {
  applyCameraPose(camera, controls, state.position, state.target, state.fov, state.near, state.far, saveState);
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
  const { pose, active } = evaluateCameraTransitionPose(track.from, track.to, track.motion, elapsedMs);
  applyCameraPose(camera, controls, pose.position, pose.target, pose.fov, pose.near, pose.far, !active);
  return active;
}
