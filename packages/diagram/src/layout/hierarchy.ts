import {
  offset,
  type Box,
  type LayoutLink,
  type Orientation,
} from "./model";

interface Ref {
  other: Box;
  here: number;
  there: number;
}

function axes(orientation: Orientation) {
  if (orientation === "horizontal") {
    return {
      along: (b: Box) => b.x,
      across: (b: Box) => b.y,
      sizeAlong: (b: Box) => b.w,
      sizeAcross: (b: Box) => b.h,
      setAlong: (b: Box, value: number) => {
        b.x = value;
      },
      setAcross: (b: Box, value: number) => {
        b.y = value;
      },
    };
  }
  return {
    along: (b: Box) => b.y,
    across: (b: Box) => b.x,
    sizeAlong: (b: Box) => b.h,
    sizeAcross: (b: Box) => b.w,
    setAlong: (b: Box, value: number) => {
      b.y = value;
    },
    setAcross: (b: Box, value: number) => {
      b.x = value;
    },
  };
}

/**
 * Sugiyama-style layered placement. Orient one-to-many links, rank the DAG,
 * order each layer by barycenter, then relax cross-axis positions with an
 * isotonic regression. Mutates `nodes` coordinates.
 */
export function hierarchical(
  nodes: Box[],
  links: LayoutLink[],
  boxes: Box[],
  gap: number,
  orientation: Orientation
): void {
  if (!nodes.length) return;

  const {
    along,
    across,
    sizeAlong,
    sizeAcross,
    setAlong,
    setAcross,
  } = axes(orientation);

  const ids = new Set(nodes.map((box) => box.id));
  const edges = links.filter(
    (link) =>
      ids.has(link.a.id) &&
      ids.has(link.b.id) &&
      link.a.id !== link.b.id
  );

  const adj = new Map<number, Ref[]>(
    nodes.map((node) => [node.id, []])
  );
  const out = new Map<number, Set<number>>(
    nodes.map((node) => [node.id, new Set<number>()])
  );

  for (const { a, b } of edges) {
    for (const [here, there] of [
      [a, b],
      [b, a],
    ] as const) {
      adj.get(here.id)!.push({
        other: boxes[there.id]!,
        here: offset(boxes[here.id]!, here),
        there: offset(boxes[there.id]!, there),
      });
    }
    const [start, end] = a.many && !b.many ? [b, a] : [a, b];
    out.get(start.id)!.add(end.id);
  }

  const rank = new Map<number, number>(nodes.map((node) => [node.id, 0]));
  const factRooted = nodes.some((node) =>
    /(^|\.)(fact|fct)(_|$)/i.test(node.name)
  );

  if (factRooted) {
    for (const node of nodes) rank.set(node.id, node.depth);
  } else {
    const color = new Map<number, number>();
    const order: number[] = [];

    function visit(id: number): void {
      color.set(id, 1);
      for (const next of out.get(id)!) {
        if (color.get(next) === 1) out.get(id)!.delete(next);
        else if (!color.has(next)) visit(next);
      }
      color.set(id, 2);
      order.push(id);
    }

    const incoming = new Set([...out.values()].flatMap((set) => [...set]));
    const ordered = nodes
      .slice()
      .sort(
        (a, b) =>
          Number(incoming.has(a.id)) - Number(incoming.has(b.id)) ||
          a.id - b.id
      );
    for (const box of ordered) if (!color.has(box.id)) visit(box.id);
    for (const u of order.reverse()) {
      for (const v of out.get(u)!) {
        rank.set(v, Math.max(rank.get(v)!, rank.get(u)! + 1));
      }
    }
  }

  // Shared leaves with far-apart parents can sit in the intervening column.
  for (const node of nodes) {
    if (out.get(node.id)!.size) continue;
    const ranks = adj.get(node.id)!.map((ref) => rank.get(ref.other.id)!);
    if (ranks.length > 1 && Math.max(...ranks) - Math.min(...ranks) >= 3) {
      rank.set(
        node.id,
        Math.round((Math.min(...ranks) + Math.max(...ranks)) / 2)
      );
    }
  }

  // Compress ranks so layers stay contiguous even after the shared-leaf rule.
  const usedRanks = [...new Set(nodes.map((node) => rank.get(node.id)!))].sort(
    (a, b) => a - b
  );
  const compressed = new Map(usedRanks.map((value, index) => [value, index]));
  for (const node of nodes) {
    rank.set(node.id, compressed.get(rank.get(node.id)!)!);
  }

  const layers: Box[][] = [];
  for (const node of nodes.slice().sort((a, b) => a.id - b.id)) {
    const index = rank.get(node.id)!;
    (layers[index] ??= []).push(node);
  }

  const order = new Map<number, number>();
  const update = (row: Box[]): void =>
    row.forEach((node, index) =>
      order.set(node.id, (index + 0.5) / row.length)
    );
  layers.forEach(update);
  const initial = new Map(order);

  // Barycenter sweeps reduce crossings while keeping the initial order stable.
  for (let pass = 0; pass < 6; pass++) {
    const direction = pass % 2 ? -1 : 1;
    for (
      let index = direction === 1 ? 1 : layers.length - 2;
      index >= 0 && index < layers.length;
      index += direction
    ) {
      const layer = layers[index]!;
      const weights = new Map<number, number>();

      for (const box of layer) {
        const refs = adj
          .get(box.id)!
          .filter(
            (ref) => (index - rank.get(ref.other.id)!) * direction > 0
          );
        const barycenter = refs.reduce(
          (value, ref) =>
            value +
            order.get(ref.other.id)! +
            (ref.there /
              (sizeAcross(ref.other) *
                layers[rank.get(ref.other.id)!]!.length)) *
              0.7,
          0
        );
        weights.set(
          box.id,
          refs.length
            ? (barycenter / refs.length) * 0.65 + initial.get(box.id)! * 0.35
            : order.get(box.id)!
        );
      }

      layer.sort((a, b) => weights.get(a.id)! - weights.get(b.id)!);
      update(layer);
    }
  }

  const columnGap = Math.max(48, gap);
  const width = layers.reduce(
    (total, column) =>
      total + Math.max(...column.map((box) => sizeAlong(box))) + columnGap,
    -columnGap
  );
  const clearances = layers
    .filter((column) => column.length > 1)
    .map(
      (column) =>
        (width / 1.8 -
          column.reduce((total, box) => total + sizeAcross(box), 0)) /
        (column.length - 1)
    );
  const clearance = clearances.length ? Math.min(...clearances) : Infinity;
  const vGap = Math.max(
    30,
    gap * 0.78,
    Math.min(gap * 2.25, clearance)
  );

  let main = 0;
  for (const layer of layers) {
    const thickness = Math.max(...layer.map((box) => sizeAlong(box)));
    let cross =
      -(layer.reduce((total, box) => total + sizeAcross(box) + vGap, 0) -
        vGap) /
      2;
    for (const box of layer) {
      setAlong(box, main + thickness / 2);
      setAcross(box, cross + sizeAcross(box) / 2);
      cross += sizeAcross(box) + vGap;
    }
    main += thickness + Math.max(48, gap);
  }

  // Isotonic regression preserves rank order and vertical clearance while
  // minimizing displacement from the neighbouring key rows.
  for (let pass = 0; pass < 10; pass++) {
    const sequence = pass % 2 ? layers.slice().reverse() : layers;
    for (const layer of sequence) {
      let base = 0;
      const blocks: {
        base: number;
        count: number;
        sum: number;
        items: Box[];
      }[] = [];

      for (const box of layer) {
        const refs = adj.get(box.id)!;
        const target = refs.length
          ? refs.reduce(
              (sum, ref) => sum + across(ref.other) + ref.there - ref.here,
              0
            ) / refs.length
          : across(box);
        const aim = across(box) * 0.36 + target * 0.64;
        blocks.push({
          base,
          count: 1,
          sum: aim - base - sizeAcross(box) / 2,
          items: [box],
        });
        base += sizeAcross(box) + vGap;

        while (blocks.length > 1) {
          const previous = blocks[blocks.length - 2]!;
          const latest = blocks[blocks.length - 1]!;
          if (previous.sum / previous.count <= latest.sum / latest.count) {
            break;
          }
          previous.count += latest.count;
          previous.sum += latest.sum;
          previous.items.push(...latest.items);
          blocks.pop();
        }
      }

      for (const block of blocks) {
        let cross = block.base + block.sum / block.count;
        for (const box of block.items) {
          setAcross(box, cross + sizeAcross(box) / 2);
          cross += sizeAcross(box) + vGap;
        }
      }
    }
  }

  // Keep the first reference straight when a single root has room to move.
  const first = layers[0]!;
  if (first.length === 1) {
    const root = first[0]!;
    const refs = adj.get(root.id)!;
    const key = refs.find((ref) => rank.get(ref.other.id) === 1);
    if (key && refs.length <= 2) {
      setAcross(root, across(key.other) + key.there - key.here);
    }
  }

  // On wide diagrams, let terminal nodes use empty neighbouring space.
  if (layers.length >= 4 && width > 1200) {
    for (const layer of layers.slice(1)) {
      for (const box of layer) {
        const index = rank.get(box.id)!;
        const refs = adj.get(box.id)!;
        const desired =
          refs.reduce((value, ref) => value + along(ref.other), 0) /
          Math.max(1, refs.length);
        const hasNext = refs.some(
          (ref) => rank.get(ref.other.id)! > index
        );
        const shift = hasNext
          ? 0
          : index === layers.length - 2
            ? columnGap * 2
            : refs.length === 1 && sizeAlong(box) < 200
              ? -columnGap * 1.4
              : refs.length > 1 &&
                  desired < along(box) - columnGap * 1.5
                ? -columnGap
                : 0;
        const next = along(box) + shift;

        if (
          shift &&
          nodes.every(
            (other) =>
              other === box ||
              Math.abs(along(other) - next) >=
                (sizeAlong(other) + sizeAlong(box)) / 2 + columnGap ||
              Math.abs(across(other) - across(box)) >=
                (sizeAcross(other) + sizeAcross(box)) / 2 + vGap * 0.45
          )
        ) {
          setAlong(box, next);
        }
      }
    }
  }
}
