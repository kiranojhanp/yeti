import type { DiagramLayout } from "../data";
import type { Algorithm, Orientation } from "./layout";

export interface Placement {
  algorithm: Algorithm;
  orientation: Orientation;
}

/** Map the user-facing Yeti layout mode onto an engine placement. */
export function layoutModeToPlacement(
  mode: DiagramLayout
): Placement | null {
  switch (mode) {
    case "snowflake":
      return { algorithm: "radial", orientation: "horizontal" };
    case "vertical":
      return { algorithm: "hierarchical", orientation: "vertical" };
    case "horizontal":
      return { algorithm: "hierarchical", orientation: "horizontal" };
    case "force-directed":
      return { algorithm: "force-directed", orientation: "horizontal" };
    case "manual":
      return null;
  }
}
