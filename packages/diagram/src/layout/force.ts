import type { Box, Point } from "./model";

/**
 * Deterministic force-directed placement: golden-angle start, rectangular
 * repulsion between every pair, spring attraction along links, a cooling
 * schedule and a centre pull. Mutates only `x` and `y`.
 */
export function force(
  nodes: Box[],
  neighbors: number[][],
  boxes: Box[],
  gap: number
): void {
  if (!nodes.length) return;

  const size = Math.sqrt(nodes.length) * (180 + gap);
  const velocity = new Map<number, Point>();

  nodes.forEach((node, index) => {
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    const radius =
      size * Math.sqrt(index / nodes.length) * 0.65;
    node.x = radius * Math.cos(angle) * 1.18;
    node.y = radius * Math.sin(angle) * 0.82;
    velocity.set(node.id, { x: 0, y: 0 });
  });

  const edges = nodes.flatMap((node) =>
    neighbors[node.id]!
      .filter((id) => id > node.id)
      .map((id) => [node, boxes[id]!] as const)
  );
  const iterations = nodes.length > 150 ? 125 : 260;

  for (let iteration = 0; iteration < iterations; iteration++) {
    const cooling = 1 - iteration / iterations;

    for (const node of nodes) {
      const v = velocity.get(node.id)!;
      v.x = v.x * 0.72 - 0.003 * node.x;
      v.y = v.y * 0.72 - 0.005 * node.y;
    }

    function apply(a: Box, b: Box, spring: boolean): void {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = Math.max(1, dx * dx + dy * dy);
      const distance = Math.sqrt(d2);
      const extent = Math.min(
        ((a.w + b.w) * 0.5 * distance) /
          Math.max(0.001, Math.abs(dx)),
        ((a.h + b.h) * 0.5 * distance) /
          Math.max(0.001, Math.abs(dy))
      );
      const target = extent + gap;
      const magnitude = spring
        ? (distance - target) * 0.055
        : -Math.min(
            70,
            (target * target) / d2 * 4.1 +
              Math.max(0, target - distance) * 0.16
          );
      const vx = (dx / distance) * magnitude;
      const vy = (dy / distance) * magnitude;
      const va = velocity.get(a.id)!;
      const vb = velocity.get(b.id)!;
      va.x += vx;
      va.y += vy;
      vb.x -= vx;
      vb.y -= vy;
    }

    for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < i; j++) {
        apply(nodes[i]!, nodes[j]!, false);
      }
    }
    for (const [a, b] of edges) apply(a, b, true);

    for (const node of nodes) {
      const v = velocity.get(node.id)!;
      const step = Math.min(
        1,
        (0.4 + cooling * 25) / Math.max(0.01, Math.hypot(v.x, v.y))
      );
      node.x += step * v.x;
      node.y += step * v.y;
    }
  }
}
