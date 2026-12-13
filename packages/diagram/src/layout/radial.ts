import type { Box, LayoutSchema } from "./model";

const TAU = 2 * Math.PI;

export interface Forest {
  components: number[][];
  children: number[][];
  neighbors: number[][];
}

/**
 * Breadth-first forest for one schema. The most connected fact table, else the
 * highest-degree table, roots each component. Mutates `depth` and `role`.
 */
export function forest(schema: LayoutSchema, boxes: Box[]): Forest {
  const adjacency = boxes.map(() => new Set<number>());
  for (const { a, b } of schema.links) {
    if (a.id === b.id) continue;
    if (!adjacency[a.id] || !adjacency[b.id]) continue;
    adjacency[a.id]!.add(b.id);
    adjacency[b.id]!.add(a.id);
  }

  const neighbors = adjacency.map((set) => [...set].sort((a, b) => a - b));
  const isFact = boxes.map((box) =>
    /(^|\.)(fact|fct)(_|$)/i.test(box.name)
  );
  const score = (id: number) =>
    Number(isFact[id]) * boxes.length + adjacency[id]!.size;
  const ordered = boxes
    .map((box) => box.id)
    .sort((a, b) => score(b) - score(a));

  const children = boxes.map(() => [] as number[]);
  const components: number[][] = [];

  for (const root of ordered) {
    if (boxes[root]!.depth >= 0) continue;
    boxes[root]!.depth = 0;
    const queue = [root];
    for (let index = 0; index < queue.length; index++) {
      const id = queue[index]!;
      const current = boxes[id]!;
      current.role = isFact[id] ? 0 : Math.min(2, current.depth);
      for (const next of neighbors[id]!) {
        if (boxes[next]!.depth >= 0) continue;
        boxes[next]!.depth = current.depth + 1;
        children[id]!.push(next);
        queue.push(next);
      }
    }
    components.push(queue);
  }

  return { components, children, neighbors };
}

/** Elliptical rings split into child sectors around each component root. */
export function radial(
  nodes: Box[],
  children: number[][],
  boxes: Box[],
  gap: number
): void {
  if (!nodes.length) return;

  const root = nodes[0]!;
  const maxWidth = Math.max(...nodes.map((node) => node.w));
  const maxHeight = Math.max(
    ...nodes.slice(1).map((node) => node.h),
    110
  );
  const ringCount = children[root.id]!.length;
  const widen = Math.max(1, ringCount / 5.8);
  const rx = (maxWidth + gap) * widen;
  const ry = (maxHeight / 2 + root.h / 2 + gap * 0.88) * widen;

  const counts: number[] = [];
  for (const node of nodes) {
    counts[node.depth] = (counts[node.depth] ?? 0) + 1;
  }

  const radii = [0, 1];
  for (let index = 2; index < counts.length; index++) {
    const next =
      radii[index - 1]! + Math.max(0.8, 1 / widen) * 0.62;
    radii[index] = Math.max(next, (counts[index] ?? 0) / (TAU * widen));
  }

  const sectors = new Map<number, [number, number]>([[root.id, [0, TAU]]]);

  for (const node of nodes) {
    const sector = sectors.get(node.id);
    if (!sector) continue;
    const [angle, span] = sector;
    const kids = children[node.id]!;
    const step = span / Math.max(1, kids.length);

    kids.forEach((id, index) => {
      const theta =
        node === root
          ? (kids.length === 2 ? 0 : -Math.PI / 2) + index * step
          : angle +
            (index - (kids.length - 1) / 2) *
              step *
              (kids.length === 2 ? 1.6 : 0.98);
      const box = boxes[id]!;
      const radius = radii[box.depth] ?? 0;
      box.x = Math.cos(theta) * rx * radius;
      box.y = Math.sin(theta) * ry * radius;
      sectors.set(id, [theta, step]);
    });
  }
}
