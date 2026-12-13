import {
  offset,
  ROW,
  type Box,
  type LayoutEnd,
  type LayoutLink,
  type Point,
} from "./model";

export interface RouteOptions {
  /** Sample rounded corners. Defaults to true. */
  rounded?: boolean;
  /** Try A* when the candidate lanes are blocked. Defaults to true. */
  full?: boolean;
}

type Rect = { left: number; top: number; right: number; bottom: number };
type Segment = [Point, Point];

function rect(box: Box, pad = 0): Rect {
  return {
    left: box.x - box.w / 2 - pad,
    top: box.y - box.h / 2 - pad,
    right: box.x + box.w / 2 + pad,
    bottom: box.y + box.h / 2 + pad,
  };
}

const dist = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function blocked(p: Point, q: Point, obstacles: Rect[]): boolean {
  if (p.y === q.y) {
    const left = Math.min(p.x, q.x);
    const right = Math.max(p.x, q.x);
    return obstacles.some(
      (box) =>
        box.left < right &&
        box.right > left &&
        p.y > box.top &&
        p.y < box.bottom
    );
  }
  const top = Math.min(p.y, q.y);
  const bottom = Math.max(p.y, q.y);
  return obstacles.some(
    (box) =>
      box.top < bottom &&
      box.bottom > top &&
      p.x > box.left &&
      p.x < box.right
  );
}

function simplify(path: Point[]): Point[] {
  const points: Point[] = [];
  for (const current of path) {
    const before = points[points.length - 2];
    const last = points[points.length - 1];
    if (last && !dist(last, current)) continue;
    if (
      before &&
      last &&
      ((before.x === last.x && last.x === current.x) ||
        (before.y === last.y && last.y === current.y))
    ) {
      points.pop();
    }
    points.push(current);
  }
  return points;
}

// Sample quarter arcs into the rendered polyline. Geometry, preview and export
// all use the exact same segments.
function round(path: Point[]): Point[] {
  if (path.length < 3) return path;
  const points = [path[0]!];
  for (let index = 1; index < path.length - 1; index++) {
    const corner = path[index]!;
    const before = path[index - 1]!;
    const after = path[index + 1]!;
    const incoming = dist(before, corner);
    const outgoing = dist(corner, after);
    const radius = Math.min(
      8,
      incoming / 2,
      outgoing / 2,
      index === 1 ? Math.max(2, incoming - 28) : 8,
      index === path.length - 2 ? Math.max(2, outgoing - 28) : 8
    );
    const dx = Math.sign(before.x - corner.x) * radius;
    const dy = Math.sign(before.y - corner.y) * radius;
    const ex = Math.sign(after.x - corner.x) * radius;
    const ey = Math.sign(after.y - corner.y) * radius;
    for (let step = 0; step <= 6; step++) {
      const t = (step * Math.PI) / 12;
      const u = 1 - Math.sin(t);
      const v = 1 - Math.cos(t);
      points.push({
        x: corner.x + dx * u + ex * v,
        y: corner.y + dy * u + ey * v,
      });
    }
  }
  return [...points, path[path.length - 1]!];
}

// A* on a sparse orthogonal grid through obstacle boundaries. A direction
// change carries a cost so routes prefer long, uncomplicated runs.
function search(a: Point, b: Point, obstacles: Rect[]): Point[] | null {
  const coords = (values: number[]) =>
    Array.from(new Set(values)).sort((x, y) => x - y);
  const xs = coords([
    a.x,
    b.x,
    ...obstacles.flatMap((box) => [box.left, box.right]),
  ]);
  const ys = coords([
    a.y,
    b.y,
    ...obstacles.flatMap((box) => [box.top, box.bottom]),
  ]);
  const width = xs.length;
  const start = ys.indexOf(a.y) * width + xs.indexOf(a.x);
  const goal = ys.indexOf(b.y) * width + xs.indexOf(b.x);
  const at = (index: number) => ({
    x: xs[index % width]!,
    y: ys[Math.floor(index / width)]!,
  });
  const cost = new Map<number, number>([[start, 0]]);
  const previous = new Map<number, number>();
  const queue: { index: number; f: number }[] = [{ index: start, f: dist(a, b) }];
  const visited = new Set<number>();

  while (queue.length) {
    const { index } = queue.pop()!;
    if (visited.has(index)) continue;
    if (index === goal) {
      const path = [at(goal)];
      for (let cursor = previous.get(goal); cursor != null; cursor = previous.get(cursor)) {
        path.unshift(at(cursor));
      }
      return path;
    }
    visited.add(index);
    const here = at(index);
    const last = previous.get(index);

    for (const next of [index + 1, index - 1, index + width, index - width]) {
      if (next < 0 || next >= width * ys.length || visited.has(next)) continue;
      const there = at(next);
      if (there.x !== here.x && there.y !== here.y) continue;
      const turn = last !== undefined && index - last !== next - index;
      const nextCost =
        cost.get(index)! + dist(here, there) + (turn ? 24 : 0);
      if (
        nextCost >= (cost.get(next) ?? Infinity) ||
        blocked(here, there, obstacles)
      ) {
        continue;
      }
      previous.set(next, index);
      cost.set(next, nextCost);
      const f = nextCost + dist(there, b);
      let low = 0;
      let high = queue.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (queue[middle]!.f > f) low = middle + 1;
        else high = middle;
      }
      queue.splice(low, 0, { index: next, f });
    }
  }

  return null;
}

function linePenalty(a: Point, b: Point, tracks: Segment[]): number {
  let penalty = 0;
  const horizontal = a.y === b.y;
  const u = horizontal ? "x" : "y";
  const v = horizontal ? "y" : "x";
  const low = Math.min(a[u], b[u]);
  const high = Math.max(a[u], b[u]);

  for (const [c, d] of tracks) {
    const left = Math.min(c[v], d[v]);
    const right = Math.max(c[v], d[v]);
    if (left === right) {
      if (Math.abs(a[v] - left) >= 5) continue;
      const shared =
        Math.min(high, Math.max(c[u], d[u])) -
        Math.max(low, Math.min(c[u], d[u]));
      const samePort =
        horizontal &&
        (dist(a, c) === 0 ||
          dist(a, d) === 0 ||
          dist(b, c) === 0 ||
          dist(b, d) === 0);
      if (shared > 16 && !samePort) {
        penalty += Math.min(130, shared * 0.8);
      }
    } else if (c[u] > low && c[u] < high && a[v] > left && a[v] < right) {
      penalty += 36;
    }
  }

  return penalty;
}

// Shared fields can have a required and an optional reference at the same time.
// Separate only different symbols, keeping both inside the linked row.
export function portOffsets(
  links: LayoutLink[]
): Map<LayoutEnd, { shift: number; scale: number }> {
  // Every endpoint on a shared field gets its own slot, even when two links
  // use the same cardinality symbol. Stacking identical symbols made their
  // glyphs overlap at the port.
  const groups = new Map<string, LayoutEnd[]>();

  for (const link of links) {
    for (const end of [link.a, link.b]) {
      const id = end.id + ":" + end.fields[0];
      const endpoints = groups.get(id) ?? [];
      endpoints.push(end);
      groups.set(id, endpoints);
    }
  }

  const result = new Map<LayoutEnd, { shift: number; scale: number }>();
  for (const ends of groups.values()) {
    if (ends.length < 2) continue;
    const pitch = ROW / ends.length;
    for (const [index, end] of ends.entries()) {
      result.set(end, {
        shift: (index + 0.5) * pitch - ROW / 2,
        scale: pitch / 22,
      });
    }
  }
  return result;
}

export function route(
  boxes: Box[],
  links: LayoutLink[],
  options: RouteOptions = {}
): Point[][] {
  const { rounded = true, full = true } = options;
  const shifts = portOffsets(links);
  const tracks: Segment[] = [];
  const paths: Point[][] = links.map(() => []);

  const order = links
    .map(({ a, b }, index) => ({
      index,
      length:
        boxes[a.id] && boxes[b.id]
          ? dist(boxes[a.id]!, boxes[b.id]!)
          : 0,
    }))
    .sort((a, b) => a.length - b.length || a.index - b.index);

  for (const { index } of order) {
    const { a, b } = links[index]!;
    const src = boxes[a.id];
    const dst = boxes[b.id];
    if (!src || !dst) continue;

    const horizontal =
      Math.abs(dst.x - src.x) >= Math.abs(dst.y - src.y);
    const point = (main: number, cross: number): Point =>
      horizontal ? { x: main, y: cross } : { x: cross, y: main };
    const mainOf = (p: Point) => (horizontal ? p.x : p.y);
    const crossOf = (p: Point) => (horizontal ? p.y : p.x);
    const mainSize = (box: Box) => (horizontal ? box.w : box.h);
    const crossSize = (box: Box) => (horizontal ? box.h : box.w);
    const mainCenter = (box: Box) => (horizontal ? box.x : box.y);
    const crossCenter = (box: Box) => (horizontal ? box.y : box.x);

    // Vertical ports sit on a wide card edge, so give shared links more room
    // than the 24 px row pitch used by horizontal ports.
    const spread = horizontal ? 1 : 2;
    const portCross = (box: Box, end: LayoutEnd): number => {
      const raw =
        crossCenter(box) +
        offset(box, end) +
        (shifts.get(end)?.shift ?? 0) * spread;
      const limit = crossSize(box) / 2 - 12;
      return Math.max(
        crossCenter(box) - limit,
        Math.min(crossCenter(box) + limit, raw)
      );
    };
    const port = (box: Box, end: LayoutEnd, side: number): Point =>
      point(mainCenter(box) + (side * mainSize(box)) / 2, portCross(box, end));
    const lead = (p: Point, side: number): Point =>
      point(mainOf(p) + side * 12, crossOf(p));

    const inset = 7 + ((index * 7) % 5);
    const obstacles = boxes.map((box) => rect(box, inset));
    let best: Point[] | undefined;
    let score = Infinity;

    const direction = mainCenter(dst) >= mainCenter(src) ? 1 : -1;
    const facing =
      Math.abs(mainCenter(dst) - mainCenter(src)) >=
      (mainSize(src) + mainSize(dst)) / 2 + 22;
    const sides: [number, number][] = facing
      ? [[direction, -direction]]
      : [
          [1, 1],
          [-1, -1],
        ];
    const candidates: {
      p: Point;
      q: Point;
      start: Point;
      end: Point;
    }[] = [];

    for (const [side, targetSide] of sides) {
      const p = port(src, a, side);
      const q = port(dst, b, targetSide);
      const start = lead(p, side);
      const end = lead(q, targetSide);
      candidates.push({ p, q, start, end });

      function obstaclesFor(
        from: Point,
        to: Point,
        fromObstacles: Rect[]
      ): Rect[] {
        if (from !== p && to !== q) return fromObstacles;
        return fromObstacles.filter(
          (_, boxIndex) =>
            !(from === p && boxIndex === src.id) &&
            !(to === q && boxIndex === dst.id)
        );
      }

      function consider(points: Point[], extra = 0): void {
        const path = simplify([p, ...points, q]);
        let value = extra + (path.length - 2) * 24;

        for (let segment = 1; segment < path.length; segment++) {
          const from = path[segment - 1]!;
          const to = path[segment]!;
          value += dist(from, to);
          if (
            value >= score ||
            blocked(from, to, obstaclesFor(from, to, obstacles))
          ) {
            return;
          }
          value += linePenalty(from, to, tracks);
          if (
            (from === p || to === q) &&
            path.length > 2 &&
            dist(from, to) < 28
          ) {
            value += Math.min(60, (28 - dist(from, to)) * 4);
          }
        }

        if (value < score) {
          best = path;
          score = value;
        }
      }

      const startCross = crossOf(start);
      const endCross = crossOf(end);

      if (facing) {
        const length = mainOf(end) - mainOf(start);
        for (const fraction of [0.5, 0.28, 0.72, 0.12, 0.88, 0.4, 0.6, 0, 1]) {
          const main = mainOf(start) + fraction * length;
          consider(
            [point(main, startCross), point(main, endCross)],
            Math.abs(fraction - 0.5) * 10
          );
        }

        // Wide spans benefit from lanes at the boundaries of intervening cards.
        if (Math.abs(length) > 200) {
          const lanes = new Set<number>();
          const low = Math.min(mainOf(start), mainOf(end));
          const high = Math.max(mainOf(start), mainOf(end));
          for (const obstacle of obstacles) {
            const mainMin = horizontal ? obstacle.left : obstacle.top;
            const mainMax = horizontal ? obstacle.right : obstacle.bottom;
            const crossMin = horizontal ? obstacle.top : obstacle.left;
            const crossMax = horizontal ? obstacle.bottom : obstacle.right;
            if (crossMin > Math.max(startCross, endCross)) continue;
            if (crossMax < Math.min(startCross, endCross)) continue;
            for (const lane of [mainMin - 12, mainMax + 12]) {
              if (lane > low && lane < high) lanes.add(lane);
            }
          }
          for (const lane of lanes) {
            consider(
              [point(lane, startCross), point(lane, endCross)],
              7
            );
          }
        }
      } else {
        const sideMain = (side > 0 ? Math.max : Math.min)(
          mainOf(p),
          mainOf(q)
        );
        for (const length of [34, 48, 22, 12, 65]) {
          const main = sideMain + side * length;
          consider([
            point(main, startCross),
            point(main, endCross),
          ]);
        }
      }

      // Try routing around the intervening cards before searching a grid.
      if (!best || score > dist(p, q) + 145) {
        const left = Math.min(mainOf(start), mainOf(end));
        const right = Math.max(mainOf(start), mainOf(end));
        const levels = new Set<number>([(startCross + endCross) / 2]);

        for (const obstacle of obstacles) {
          const mainMin = horizontal ? obstacle.left : obstacle.top;
          const mainMax = horizontal ? obstacle.right : obstacle.bottom;
          const crossMin = horizontal ? obstacle.top : obstacle.left;
          const crossMax = horizontal ? obstacle.bottom : obstacle.right;
          if (mainMin < right && mainMax > left) {
            levels.add(crossMin);
            levels.add(crossMax);
          }
        }

        const sorted = [...levels].sort(
          (one, two) =>
            Math.abs(one - (startCross + endCross) / 2) -
            Math.abs(two - (startCross + endCross) / 2)
        );

        for (const level of sorted.slice(0, 20)) {
          for (const width of [25, 12]) {
            const fromMain = mainOf(p) + side * width;
            const toMain = mainOf(q) + targetSide * width;
            // Equal main centres require fully coincident cards, where a
            // candidate always wins before this level search.
            /* v8 ignore start */
            if (fromMain === toMain) continue;
            /* v8 ignore stop */
            consider([
              point(fromMain, startCross),
              point(fromMain, level),
              point(toMain, level),
              point(toMain, endCross),
            ]);
          }
        }
      }
    }

    if (!best && full) {
      for (const { p, q, start, end } of candidates) {
        const via = search(start, end, obstacles);
        if (via) {
          best = simplify([p, ...via, q]);
          break;
        }
      }
    }

    const fallback = candidates[0]!;
    best ??= simplify([
      fallback.p,
      fallback.start,
      point(mainOf(fallback.end), crossOf(fallback.start)),
      fallback.end,
      fallback.q,
    ]);

    for (let segment = 1; segment < best.length; segment++) {
      tracks.push([best[segment - 1]!, best[segment]!]);
    }
    paths[index] = rounded ? round(best) : best;
  }

  return paths;
}
