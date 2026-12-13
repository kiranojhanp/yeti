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
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("rejects an empty schema, an unknown algorithm and bad spacing", () => {
    expect(() => layout({ tables: [], links: [] })).toThrow("Add at least one table.");
    expect(() =>
      layout(schema(1), { algorithm: "spiral" as never })
    ).toThrow("Unknown layout algorithm.");
    expect(() => layout(schema(1), { spacing: -1 })).toThrow(
      "Spacing must be finite and nonnegative."
    );
    expect(() => layout(schema(1), { spacing: Number.NaN })).toThrow(
      "Spacing must be finite and nonnegative."
    );
  });

  it("stacks a few isolated tables above the first connected component", () => {
    const result = layout(schema(4, [[0, 1]]), {
      algorithm: "hierarchical",
      spacing: 80,
    });

    // Tables 2 and 3 have no links and become the loose column above the pair.
    expect(result.boxes[2]!.y).toBeLessThan(result.boxes[0]!.y);
    expect(result.boxes[2]!.y).toBeLessThan(result.boxes[3]!.y);
    expect(result.boxes[2]!.x).toBeCloseTo(result.boxes[1]!.x, 6);
    expect(result.overlaps).toBe(0);
  });

  it("stores the requested orientation and spacing", () => {
    const result = layout(schema(2, [[0, 1]]), {
      algorithm: "hierarchical",
      orientation: "vertical",
      spacing: 96,
      routing: "fast",
    });

    expect(result.orientation).toBe("vertical");
    expect(result.spacing).toBe(96);
    expect(result.boxes[1]!.y).toBeLessThan(result.boxes[0]!.y);
    expect(result.paths).toHaveLength(1);
  });

  it("breaks a tie by row when siblings share a column", () => {
    // Tables 0 and 1 are siblings under table 2, so the first component starts
    // with equal-x candidates and must compare their rows.
    const result = layout(schema(3, [[0, 2], [1, 2]]), {
      algorithm: "hierarchical",
      spacing: 80,
    });

    expect(result.boxes[0]!.x).toBe(result.boxes[1]!.x);
    expect(result.boxes[0]!.y).not.toBe(result.boxes[1]!.y);
    expect(result.overlaps).toBe(0);
  });
});
