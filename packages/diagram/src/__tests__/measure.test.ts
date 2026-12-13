import { describe, expect, it } from "vitest";
import { bounds, measure } from "../layout/measure";
import type { Box } from "../layout/model";

function box(id: number, x: number, y: number, w = 100, h = 100): Box {
  return { id, name: String(id), fields: [], w, h, x, y, depth: 0, role: 0 };
}

describe("measure", () => {
  it("counts one proper crossing", () => {
    const result = measure([], [
      [{ x: 0, y: 50 }, { x: 100, y: 50 }],
      [{ x: 50, y: 0 }, { x: 50, y: 100 }],
    ]);
    expect(result.crossings).toBe(1);
    expect(result.intersections).toEqual([{ x: 50, y: 50 }]);
  });

  it("does not count a shared endpoint", () => {
    const result = measure([], [
      [{ x: 0, y: 0 }, { x: 100, y: 0 }],
      [{ x: 0, y: 0 }, { x: 0, y: 100 }],
    ]);
    expect(result.crossings).toBe(0);
  });

  it("counts overlapping card pairs and ignores touching borders", () => {
    expect(measure([box(0, 100, 100), box(1, 150, 150)], []).overlaps).toBe(1);
    expect(measure([box(0, 100, 100), box(1, 300, 100)], []).overlaps).toBe(0);
  });

  it("includes paths in bounds and rounds up", () => {
    const result = bounds([box(0, 100, 100)], [[{ x: -10, y: 0 }, { x: 250, y: 220 }]]);
    expect(result).toEqual({ left: -10, top: 0, width: 260, height: 220 });
  });

  it("returns an empty box for no cards or paths", () => {
    expect(bounds([], [])).toEqual({ left: 0, top: 0, width: 0, height: 0 });
    expect(bounds([], [[]])).toEqual({ left: 0, top: 0, width: 0, height: 0 });
  });
});
