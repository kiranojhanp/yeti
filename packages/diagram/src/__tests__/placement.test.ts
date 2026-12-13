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

  it("does nothing without nodes", () => {
    expect(() => force([], [], [], 80)).not.toThrow();
  });

  it("shortens the cooling schedule for large graphs", () => {
    const nodes = Array.from({ length: 151 }, (_, id) => box(id, "n" + id));
    const neighbors = nodes.map(() => [] as number[]);

    force(nodes, neighbors, nodes, 80);

    for (const node of nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
    expect(new Set(nodes.map((node) => `${Math.round(node.x)},${Math.round(node.y)}`)).size).toBeGreaterThan(100);
  });
});

describe("forest", () => {
  it("ignores links with out-of-range endpoints", () => {
    const g = schema(["a"], []);
    const boxes = g.tables.map((t, id) => box(id, t.name));
    g.links.push({
      a: { id: 0, fields: [], many: true, relation: "0..*" },
      b: { id: 9, fields: [], many: false, relation: "1" },
    });

    expect(() => forest(g, boxes)).not.toThrow();
    expect(boxes[0]!.depth).toBe(0);
  });

  it("roots a component at the fact table and tags its role", () => {
    const g = schema(["fact_sales", "dim_date", "dim_region"], [
      [1, 0],
      [2, 0],
    ]);
    const boxes = g.tables.map((t, id) => box(id, t.name));

    const { components } = forest(g, boxes);

    expect(components[0]![0]).toBe(0);
    expect(boxes[0]!.role).toBe(0);
    expect(boxes[1]!.role).toBe(1);
  });
});

describe("radial edges", () => {
  it("does nothing without nodes", () => {
    expect(() => radial([], [], [], 80)).not.toThrow();
  });

  it("leaves nodes outside the child tree at the origin", () => {
    const root = box(0, "root");
    const orphan = box(1, "orphan");
    orphan.depth = 1;
    const nodes = [root, orphan];
    const children = [[], []];

    radial(nodes, children, nodes, 80);

    expect(orphan.x).toBe(0);
    expect(orphan.y).toBe(0);
  });

  it("handles sparse depths and sectors without direct children", () => {
    const root = box(0, "root");
    root.depth = 0;
    const shallow = box(1, "shallow");
    shallow.depth = 3;
    const deep = box(2, "deep");
    deep.depth = 5;
    const nodes = [root, shallow];
    const boxes = [root, shallow, deep];
    const children = [[1, 2], [], []];

    radial(nodes, children, boxes, 80);

    expect(Number.isFinite(shallow.x)).toBe(true);
    expect(Number.isFinite(shallow.y)).toBe(true);
    expect(deep.x).toBeCloseTo(0, 10);
    expect(deep.y).toBeCloseTo(0, 10);
  });

  it("splits sectors for non-root parents with two children", () => {
    const g = schema(["root", "parent", "one", "two", "sibling", "extra"], [
      [1, 0],
      [4, 0],
      [5, 0],
      [2, 1],
      [3, 1],
    ]);
    const boxes = g.tables.map((t, id) => box(id, t.name));
    const { children } = forest(g, boxes);

    radial(boxes, children, boxes, 80);

    expect(boxes[1]!.depth).toBe(1);
    expect(boxes[2]!.x).not.toBe(boxes[3]!.x);
    expect(boxes[2]!.y).not.toBe(boxes[3]!.y);
  });
});
