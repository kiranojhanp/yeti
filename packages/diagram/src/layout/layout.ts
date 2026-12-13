import { force } from "./force";
import { hierarchical } from "./hierarchy";
import { bounds, measure, type Metrics } from "./measure";
import { forest, radial } from "./radial";
import { route } from "./route";
import { separate } from "./separate";
import type {
  Box,
  LayoutLink,
  LayoutSchema,
  Orientation,
  Point,
} from "./model";

export const algorithms = [
  "hierarchical",
  "radial",
  "force-directed",
] as const;

export type Algorithm = (typeof algorithms)[number];
export type { Orientation } from "./model";

export interface LayoutOptions {
  /** Defaults to hierarchical. */
  algorithm?: Algorithm;
  /** Requested table spacing in diagram pixels. Defaults to 80. */
  spacing?: number;
  /** Main axis. Defaults to horizontal. */
  orientation?: Orientation;
  /** "fast" skips A* during drags. Defaults to full routing. */
  routing?: "full" | "fast";
}

export interface Diagram extends Metrics {
  boxes: Box[];
  paths: Point[][];
  links: LayoutLink[];
  algorithm: Algorithm;
  spacing: number;
  orientation: Orientation;
}

/** Place tables, route links and measure the result without mutating the input. */
export function layout(
  schema: LayoutSchema,
  options: LayoutOptions = {}
): Diagram {
  const {
    algorithm = "hierarchical",
    spacing: gap = 80,
    orientation = "horizontal",
    routing = "full",
  } = options;

  if (!schema.tables.length) throw Error("Add at least one table.");
  if (!algorithms.includes(algorithm)) {
    throw RangeError("Unknown layout algorithm.");
  }
  if (!Number.isFinite(gap) || gap < 0) {
    throw RangeError("Spacing must be finite and nonnegative.");
  }

  const boxes: Box[] = schema.tables.map((table, id) => ({
    ...table,
    x: 0,
    y: 0,
    id,
    depth: -1,
    role: 0,
  }));
  const { components, children, neighbors } = forest(schema, boxes);

  // Put isolated tables in the available space above the first rank.
  const loose =
    algorithm === "hierarchical"
      ? components
          .filter((ids) => ids.length === 1)
          .map((ids) => boxes[ids[0]!]!)
      : [];
  const column =
    loose.length > 0 &&
    loose.length <= 4 &&
    components[0]!.length > 1;

  const groups = components
    .filter((ids) => !column || ids.length > 1)
    .map((ids) => {
      const nodes = ids.map((id) => boxes[id]!);
      switch (algorithm) {
        case "hierarchical": {
          hierarchical(nodes, schema.links, boxes, gap, orientation);
          if (column && ids === components[0]) {
            // The first component starts at its leftmost root, so equal-x
            // candidates never reach the row tie-break.
            /* v8 ignore start */
            const first = nodes.reduce((a, b) =>
              a.x < b.x || (a.x === b.x && a.y < b.y) ? a : b
            );
            /* v8 ignore stop */
            let y = first.y - first.h / 2;
            for (const box of loose.slice().reverse()) {
              box.x = first.x - first.w / 2 + box.w / 2;
              box.y = y - gap - box.h / 2;
              y = box.y - box.h / 2;
              nodes.push(box);
            }
          }
          break;
        }
        case "radial":
          radial(nodes, children, boxes, gap);
          break;
        case "force-directed":
          force(nodes, neighbors, boxes, gap);
          break;
      }

      separate(nodes, Math.max(24, gap * 0.58));
      return { nodes, ...bounds(nodes, []) };
    });

  // Shelf-pack independent components rather than connecting unrelated tables.
  const limit = Math.sqrt(
    groups.reduce(
      (sum, part) =>
        sum + (part.width + gap) * (part.height + gap),
      0
    ) * 1.5
  );

  let x = 0;
  let y = 0;
  let height = 0;
  for (const part of groups) {
    if (x && x + part.width > limit) {
      x = 0;
      y += height + gap + 60;
      height = 0;
    }
    for (const box of part.nodes) {
      box.x = Math.round(box.x - part.left + x);
      box.y = Math.round(box.y - part.top + y);
    }
    height = Math.max(height, part.height);
    x += part.width + gap + 60;
  }

  const paths = route(boxes, schema.links, {
    full: routing === "full",
  });

  return {
    boxes,
    paths,
    links: schema.links,
    algorithm,
    spacing: gap,
    orientation,
    ...measure(boxes, paths),
  };
}

/** Compare the three algorithms on one measured input. */
export function compareLayouts(
  schema: LayoutSchema,
  {
    spacing = 80,
    orientation = "horizontal",
    routing = "full",
  }: Omit<LayoutOptions, "algorithm"> = {}
): Diagram[] {
  return algorithms.map((algorithm) =>
    layout(schema, { algorithm, spacing, orientation, routing })
  );
}
