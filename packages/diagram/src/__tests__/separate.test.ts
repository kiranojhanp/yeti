import { describe, expect, it } from "vitest";
import { separate } from "../layout/separate";
import type { Box } from "../layout/model";

function box(id: number, x: number, y: number, w = 260, h = 100): Box {
  return { id, name: String(id), fields: [], w, h, x, y, depth: 0, role: 0 };
}

describe("separate", () => {
  it("moves colliding cards apart on the axis with the least overlap", () => {
    const nodes = [box(0, 0, 0), box(1, 0, 100)];
    separate(nodes, 10);

    expect(nodes[1]!.x).toBe(0);
    expect(Math.abs(nodes[1]!.y - nodes[0]!.y)).toBeGreaterThan(
      (nodes[0]!.h + nodes[1]!.h) / 2 + 10
    );
  });

  it("separates along the horizontal axis when horizontal overlap is smaller", () => {
    const nodes = [box(0, 0, 0), box(1, 200, 0)];
    separate(nodes, 10);

    expect(nodes[1]!.y).toBe(0);
    expect(Math.abs(nodes[1]!.x - nodes[0]!.x)).toBeGreaterThan(
      (nodes[0]!.w + nodes[1]!.w) / 2 + 10
    );
  });

  it("nudges a later card away when it sits before the earlier card", () => {
    const nodes = [box(0, 0, 0), box(1, 0, -100)];
    separate(nodes, 10);

    expect(nodes[1]!.y).toBeLessThan(nodes[0]!.y);
    expect(Math.abs(nodes[1]!.y - nodes[0]!.y)).toBeGreaterThan(
      (nodes[0]!.h + nodes[1]!.h) / 2 + 10
    );
  });

  it("leaves already separated cards untouched", () => {
    const nodes = [box(0, 0, 0), box(1, 600, 400)];
    const before = nodes.map((node) => ({ x: node.x, y: node.y }));

    separate(nodes, 40);

    expect(nodes.map((node) => ({ x: node.x, y: node.y }))).toEqual(before);
  });

  it("falls back to perimeter placement when a dense pile cannot settle", () => {
    const nodes = Array.from({ length: 8 }, (_, index) => box(index, 0, 0));

    separate(nodes, 46);

    for (let i = 1; i < nodes.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        const xClear = Math.abs(a.x - b.x) >= (a.w + b.w) / 2 + 23;
        const yClear = Math.abs(a.y - b.y) >= (a.h + b.h) / 2 + 23;
        expect(xClear || yClear).toBe(true);
      }
    }
  });

  it("skips a fallback card that already sits clear of the pile", () => {
    const dimensions = [
      [0, 25, 183, 79],
      [7, 43, 133, 205],
      [29, 7, 55, 114],
      [7, 35, 296, 236],
      [16, 48, 143, 223],
      [32, 18, 333, 267],
      [31, 40, 550, 175],
      [38, 17, 425, 250],
      [43, 1, 141, 104],
      [4, 32, 211, 242],
      [25, 4, 278, 162],
      [45, 8, 238, 81],
      [11, 23, 165, 72],
      [33, 46, 126, 125],
      [7, 32, 315, 286],
    ] as const;
    const nodes = dimensions.map(([x, y, w, h], index) =>
      box(index, x, y, w, h)
    );

    separate(nodes, 61);

    for (const node of nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
  });

  it("drops a fallback card below the pile when every candidate is blocked", () => {
    const dimensions = [
      [4, 43, 297, 57],
      [31, 0, 549, 296],
      [32, 2, 314, 208],
      [15, 39, 547, 123],
      [22, 26, 388, 83],
      [8, 24, 213, 56],
      [33, 6, 258, 135],
      [7, 26, 410, 236],
      [39, 15, 519, 335],
      [16, 35, 104, 215],
      [47, 25, 509, 220],
      [38, 44, 404, 259],
      [22, 24, 492, 62],
      [43, 24, 95, 231],
    ] as const;
    const nodes = dimensions.map(([x, y, w, h], index) =>
      box(index, x, y, w, h)
    );

    separate(nodes, 41);

    for (let i = 1; i < nodes.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        const xClear = Math.abs(a.x - b.x) >= (a.w + b.w) / 2;
        const yClear = Math.abs(a.y - b.y) >= (a.h + b.h) / 2;
        expect(xClear || yClear).toBe(true);
      }
    }
  });
});
