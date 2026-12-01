import {
  areSceneTimelineListsEqual,
  cloneSceneTimelines,
  getSceneTimelines,
  getTimelineActions,
  isSceneTimelineList,
  resolveTimelineCameraActionView,
  resolveTimelineNodeMotionAction,
  supportsTimelineProperty,
  timelineActionRefKey,
  timelineNodePropertyKey
} from "../snapshot/timeline";
import { supportsNodeMotionTriggerTarget } from "../snapshot/node-motion";
import type { SceneSnapshot } from "../snapshot/types";
import type { SetTimelinesCommand } from "./types";

export function applySetTimelines(snapshot: SceneSnapshot, command: SetTimelinesCommand): SceneSnapshot {
  if (!isSceneTimelineList(command.timelines)) {
    throw new Error("Timelines must contain valid timeline definitions with unique IDs, unique node-property tracks, unique keyframe timestamps, and valid actions.");
  }

  const previousTimelines = getSceneTimelines(snapshot);
  const previousTrackNodeProps = new Set<string>(
    previousTimelines.flatMap((timeline) =>
      timeline.tracks.map((track) => timelineNodePropertyKey(track.nodeId, track.property))
    )
  );
  const previousActionRefs = new Set<string>(
    previousTimelines.flatMap((timeline) =>
      getTimelineActions(timeline).map((action) => timelineActionRefKey(action))
    )
  );
  const previousTriggerTargetIds = new Set<string>(
    previousTimelines.flatMap((timeline) =>
      timeline.trigger?.kind === "click" && timeline.trigger.targetNodeId
        ? [timeline.trigger.targetNodeId]
        : []
    )
  );

  for (const timeline of command.timelines) {
    if (timeline.trigger?.kind === "click" && timeline.trigger.targetNodeId !== undefined) {
      const targetId = timeline.trigger.targetNodeId;
      if (!previousTriggerTargetIds.has(targetId) && !supportsNodeMotionTriggerTarget(snapshot.nodes[targetId])) {
        throw new Error(`Node ${targetId} cannot be used as a timeline click trigger target.`);
      }
    }
    for (const track of timeline.tracks) {
      const nodePropKey = timelineNodePropertyKey(track.nodeId, track.property);
      if (!previousTrackNodeProps.has(nodePropKey) && !supportsTimelineProperty(snapshot.nodes[track.nodeId], track.property)) {
        throw new Error(`Node ${track.nodeId} does not support timeline ${track.property} tracks.`);
      }
    }
    for (const action of getTimelineActions(timeline)) {
      const refKey = timelineActionRefKey(action);
      if (previousActionRefs.has(refKey)) continue;
      if (action.kind === "camera-transition") {
        if (!resolveTimelineCameraActionView(snapshot, action)) {
          throw new Error(`Camera view ${action.cameraViewId} is not available for timeline action ${action.id}.`);
        }
      } else if (!resolveTimelineNodeMotionAction(snapshot, action)) {
        throw new Error(`Timeline action ${action.id} references an unavailable or non-playable motion on node ${action.nodeId}.`);
      }
    }
  }

  const normalized = cloneSceneTimelines(command.timelines);
  if (areSceneTimelineListsEqual(previousTimelines, normalized)) {
    return snapshot;
  }

  const next: SceneSnapshot = { ...snapshot };
  if (normalized.length === 0) {
    delete next.timelines;
  } else {
    next.timelines = normalized;
  }
  return next;
}
