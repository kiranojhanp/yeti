import { describe, expect, it } from "vitest";
import { algorithms, compareLayouts, layout } from "../layout/layout";
import type { LayoutSchema } from "../layout/model";

function schema(count: number, pairs: Array<[number, number]> = []): LayoutSchema {
  return {
    tables: Array.from({ length: count }, (_, i) => ({
      name: "table_" + i,
      fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
      w: 260,
      h: 100,
    })),
    links: pairs.map(([a, b]) => ({
      a: { id: a, fields: ["id"], many: true, relation: "0..*" },
      b: { id: b, fields: ["id"], many: false, relation: "1" },
    })),
  };
}

describe("layout", () => {
  it("is deterministic for all algorithms", () => {
    for (const algorithm of algorithms) {
      const first = layout(schema(4, [[0, 1], [1, 2], [2, 3]]), { algorithm, spacing: 80 });
      const second = layout(schema(4, [[0, 1], [1, 2], [2, 3]]), { algorithm, spacing: 80 });
      expect(first.boxes.map((b) => [b.x, b.y])).toEqual(second.boxes.map((b) => [b.x, b.y]));
    }
  });

  it("returns no overlapping cards for a sparse schema", () => {
    const result = layout(schema(6, [[0, 1], [1, 2], [3, 4]]), { algorithm: "hierarchical", spacing: 80 });
    expect(result.overlaps).toBe(0);
    expect(result.paths).toHaveLength(result.links.length);
  });

  it("shelf-packs disconnected components without collisions", () => {
    const result = layout(schema(4, [[0, 1], [2, 3]]), { algorithm: "hierarchical", spacing: 80 });
    const first = result.boxes.slice(0, 2);
    const second = result.boxes.slice(2);
    const overlaps = first.some((a) =>
      second.some(
        (b) =>
          Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
          Math.abs(a.y - b.y) < (a.h + b.h) / 2
      )
    );
    expect(overlaps).toBe(false);
    expect(result.overlaps).toBe(0);
  });

  it("compares the three algorithms", () => {
    expect(compareLayouts(schema(3, [[0, 1]]), { spacing: 80 }).map((d) => d.algorithm)).toEqual([
      "hierarchical",
      "radial",
      "force-directed",
    ]);
  });

  it("lays out and routes 100 tables within the target", () => {
    const pairs = Array.from({ length: 99 }, (_, i) => [i, i + 1] as [number, number]);
    const started = performance.now();
    const result = layout(schema(100, pairs), { algorithm: "hierarchical", spacing: 80 });
    expect(result.boxes).toHaveLength(100);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
