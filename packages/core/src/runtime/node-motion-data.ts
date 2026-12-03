import type { EditorDataService } from "../data-sources/service";
import type {
  NodeMotionAxis,
  NodeMotionDataMappingProperty,
  PathMotion
} from "../snapshot/node-motion";
import type { SceneSnapshot } from "../snapshot/types";

export interface NodeMotionDataMappingAssignment {
  nodeId: string;
  motionIndex: number;
  property: NodeMotionDataMappingProperty;
  axis?: NodeMotionAxis;
  pathMotion?: PathMotion | null;
  flowMotionId?: string;
  flowMotionIndex?: number | null;
  /** Mapped output value (degrees for rotation, scene units for position, 0-100 percent for path-progress, cycles/s for flow-speed), or null to restore base pose/speed. */
  value: number | null;
  /** Mapped `#rrggbb` color for flow-color, or null to restore base flow indicator color. */
  colorValue?: string | null;
}

export interface NodeMotionDataSink {
  isPresentationMode(): boolean;
  setDataMotionMappings(assignments: readonly NodeMotionDataMappingAssignment[]): void;
  triggerPresentationNode(nodeId: string, motionIndex: number): boolean;
  subscribeProjection?(subscriber: () => void): () => void;
  subscribePresentationMode?(subscriber: () => void): () => void;
}

export interface CoreNodeMotionDataControllerOptions {
  getSnapshot(): SceneSnapshot;
  dataService: EditorDataService;
  subscribeSnapshot?(listener: () => void): () => void;
}

/**
 * Compile-safe bridge shell for v11 node motion data bindings.
 * Full unified `deviceRealtime` presentation-mode wiring is completed in Ticket 03.
 */
export class CoreNodeMotionDataController {
  #sink: NodeMotionDataSink | null = null;
  #disposed = false;

  constructor(_options: CoreNodeMotionDataControllerOptions) {}

  setSink(sink: NodeMotionDataSink | null): void {
    if (this.#disposed) return;
    this.#sink = sink;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    try {
      this.#sink?.setDataMotionMappings([]);
    } catch {
      // A disposed runtime already restored its own projection.
    }
    this.#sink = null;
  }
}
