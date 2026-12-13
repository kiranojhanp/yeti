import type { Box, Point } from "./model";

/**
 * Resolve card collisions. Iterative pairwise separation first; a perimeter
 * fallback places only the residual conflicts on the nearest free spot so
 * already placed cards stay put.
 */
export function separate(nodes: Box[], pad: number): void {
  const repeats = Math.min(360, Math.max(90, nodes.length * 2));

  for (let repeat = 0; repeat < repeats; repeat++) {
    let changes = 0;
    for (let i = 1; i < nodes.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        const dx = (a.w + b.w) / 2 + pad - Math.abs(a.x - b.x);
        const dy = (a.h + b.h) / 2 + pad - Math.abs(a.y - b.y);
        if (dx <= 0.05 || dy <= 0.05) continue;

        const axis = dx < dy ? "x" : "y";
        const shift =
          (Math.min(dx, dy) + 0.1) * (a[axis] >= b[axis] ? 1 : -1);
        a[axis] += j ? shift / 2 : shift;
        if (j) b[axis] -= shift / 2;
        changes++;
      }
    }
    if (!changes) return;
  }

  for (let i = 1; i < nodes.length; i++) {
    const box = nodes[i]!;
    const placed = nodes.slice(0, i);
    const free = (x: number, y: number): boolean =>
      !placed.some(
        (other) =>
          Math.abs(other.x - x) < (other.w + box.w) / 2 + 23 ||
          Math.abs(other.y - y) < (other.h + box.h) / 2 + 23
      );

    if (free(box.x, box.y)) continue;

    const candidates = placed.flatMap((other) => [
      { x: other.x + (other.w + box.w) / 2 + pad, y: box.y },
      { x: other.x - (other.w + box.w) / 2 - pad, y: box.y },
      { x: box.x, y: other.y + (other.h + box.h) / 2 + pad },
      { x: box.x, y: other.y - (other.h + box.h) / 2 - pad },
    ]);
    const distance = (point: Point) =>
      (point.x - box.x) ** 2 + (point.y - box.y) ** 2;
    candidates.sort((a, b) => distance(a) - distance(b));

    const closest = candidates.find((point) => free(point.x, point.y));
    if (closest) {
      box.x = closest.x;
      box.y = closest.y;
    } else {
      const bottom = Math.max(...placed.map((other) => other.y + other.h / 2));
      box.y = bottom + box.h / 2 + pad;
    }
  }
}
