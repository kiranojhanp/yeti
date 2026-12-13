import type { Box, Point } from "./model";

export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Metrics extends Bounds {
  overlaps: number;
  crossings: number;
  intersections: Point[];
}

type Rect = { left: number; top: number; right: number; bottom: number };

function rect(box: Box): Rect {
  return {
    left: box.x - box.w / 2,
    top: box.y - box.h / 2,
    right: box.x + box.w / 2,
    bottom: box.y + box.h / 2,
  };
}

export function bounds(boxes: Box[], paths: Point[][]): Bounds {
  if (!boxes.length && !paths.some((path) => path.length)) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }

  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;

  for (const box of boxes) {
    const r = rect(box);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  }

  for (const path of paths) {
    for (const point of path) {
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
    }
  }

  return {
    left,
    top,
    width: Math.ceil(right - left),
    height: Math.ceil(bottom - top),
  };
}

const eps = 1e-7;

function intersection(
  a: Point,
  b: Point,
  c: Point,
  d: Point
): Point | undefined {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const vx = d.x - c.x;
  const vy = d.y - c.y;
  const det = ux * vy - uy * vx;
  if (Math.abs(det) < eps) return undefined;

  const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / det;
  const u = ((c.x - a.x) * uy - (c.y - a.y) * ux) / det;
  if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return undefined;
  return { x: a.x + t * ux, y: a.y + t * uy };
}

function close(p: Point, q: Point): boolean {
  return Math.abs(p.x - q.x) < eps && Math.abs(p.y - q.y) < eps;
}

// A vertex on another path is a crossing only when the incident rays alternate.
function crossesAt(
  path: Point[],
  index: number,
  point: Point,
  other: Point[],
  otherIndex: number
): boolean {
  const rays = (route: Point[], position: number): number[] => {
    const before = close(route[position - 1]!, point)
      ? route[position - 2]
      : route[position - 1];
    const after = close(route[position]!, point)
      ? route[position + 1]
      : route[position];
    if (!before || !after) return [];
    return [before, after].map((next) =>
      Math.atan2(next.y - point.y, next.x - point.x)
    );
  };

  const a = rays(path, index);
  const b = rays(other, otherIndex);
  if (!a.length || !b.length) return false;

  const angle = (value: number) =>
    (value - a[0]! + Math.PI * 2) % (Math.PI * 2);
  const span = angle(a[1]!);
  const left = Math.min(...b.map(angle));
  const right = Math.max(...b.map(angle));

  return (
    left > eps &&
    left < span - eps &&
    right > span + eps &&
    right < 2 * Math.PI - eps
  );
}

export function measure(boxes: Box[], paths: Point[][]): Metrics {
  const intersections: Point[] = [];
  let overlaps = 0;

  for (let i = 0; i < boxes.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      if (
        Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
        Math.abs(a.y - b.y) < (a.h + b.h) / 2
      ) {
        overlaps++;
      }
    }
  }

  const extents = paths.map((path) => bounds([], [path]));

  for (let i = 0; i < paths.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = paths[i]!;
      const b = paths[j]!;
      const e = extents[i]!;
      const f = extents[j]!;
      if (
        e.left > f.left + f.width ||
        f.left > e.left + e.width ||
        e.top > f.top + f.height ||
        f.top > e.top + e.height
      ) {
        continue;
      }

      const unique: Point[] = [];
      for (let u = 1; u < a.length; u++) {
        for (let v = 1; v < b.length; v++) {
          const point = intersection(a[u - 1]!, a[u]!, b[v - 1]!, b[v]!);
          if (
            point &&
            !unique.some((other) => close(point, other)) &&
            crossesAt(a, u, point, b, v)
          ) {
            unique.push(point);
          }
        }
      }
      intersections.push(...unique);
    }
  }

  return {
    ...bounds(boxes, paths),
    overlaps,
    crossings: intersections.length,
    intersections,
  };
}
