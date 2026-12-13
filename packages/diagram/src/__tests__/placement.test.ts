import { describe, expect, it } from "vitest";
import { forest, radial } from "../layout/radial";
import { force } from "../layout/force";
import type { Box, LayoutSchema } from "../layout/model";

function box(id: number, name: string, w = 260, h = 100): Box {
  return { id, name, fields: [], w, h, x: 0, y: 0, depth: -1, role: 0 };
}

function schema(names: string[], pairs: Array<[number, number]>): LayoutSchema {
  return {
    tables: names.map((name) => ({ name, fields: [], w: 260, h: 100 })),
    links: pairs.map(([a, b]) => ({
      a: { id: a, fields: [], many: true, relation: "0..*" },
      b: { id: b, fields: [], many: false, relation: "1" },
    })),
  };
}

describe("radial", () => {
  it("puts deeper nodes farther from the root ring", () => {
    const g = schema(["hub", "a", "b"], [[0, 1], [0, 2]]);
    const boxes = g.tables.map((t, id) => box(id, t.name));
    const { components, children, neighbors } = forest(g, boxes);
    expect(components).toHaveLength(1);
    radial(boxes, children, boxes, 80);
    const distance = (b: Box) => Math.hypot(b.x - boxes[0]!.x, b.y - boxes[0]!.y);
    expect(distance(boxes[1]!)).toBeGreaterThan(0);
    expect(distance(boxes[2]!)).toBeGreaterThan(0);
    expect(neighbors[0]!.sort()).toEqual([1, 2]);
  });
});

describe("force", () => {
  it("is deterministic and keeps linked cards apart", () => {
    const g = schema(["a", "b"], [[0, 1]]);
    const first = g.tables.map((t, id) => box(id, t.name));
    const second = g.tables.map((t, id) => box(id, t.name));
    const f1 = forest(g, first);
    const f2 = forest(g, second);
    force(first, f1.neighbors, first, 80);
    force(second, f2.neighbors, second, 80);
    expect(first.map((b) => [b.x, b.y])).toEqual(second.map((b) => [b.x, b.y]));
    const gap = Math.hypot(first[0]!.x - first[1]!.x, first[0]!.y - first[1]!.y);
    expect(gap).toBeGreaterThan(80);
  });
});
