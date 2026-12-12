import { describe, expect, it } from "vitest";
import { portOffsets, route } from "../layout/route";
import type { Box, LayoutLink } from "../layout/model";

function box(id: number, name: string, x: number, y: number, w = 260, h = 100): Box {
  return { id, name, fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }], w, h, x, y, depth: 0, role: 0 };
}

function link(a: number, b: number, field = "id"): LayoutLink {
  return {
    a: { id: a, fields: [field], many: true, relation: "0..*" },
    b: { id: b, fields: [field], many: false, relation: "1" },
  };
}

describe("route", () => {
  it("attaches horizontal ports to the card sides", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 600, 100)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false, full: false });
    expect(path![0]!.x).toBe(230);
    expect(path!.at(-1)!.x).toBe(470);
    expect(path!.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  });

  it("attaches vertical ports to the card sides", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 100, 600)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false, full: false });
    expect(path![0]!.y).toBe(150);
    expect(path!.at(-1)!.y).toBe(550);
  });

  it("produces axis-aligned segments before rounding", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 600, 300)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false });
    for (let i = 1; i < path!.length; i++) {
      const a = path![i - 1]!;
      const b = path![i]!;
      expect(a.x === b.x || a.y === b.y).toBe(true);
    }
  });

  it("routes around an intervening card in full mode", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 800, 100), box(2, "blocker", 450, 100)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false, full: true });
    for (let i = 1; i < path!.length; i++) {
      const a = path![i - 1]!;
      const b = path![i]!;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const inside =
        Math.abs(mid.x - 450) < 130 && Math.abs(mid.y - 100) < 50;
      expect(inside).toBe(false);
    }
  });

  it("splits shared ports between different symbols", () => {
    const first = link(0, 1);
    const second = link(0, 1);
    second.a = { ...second.a, relation: "1..*" };
    const offsets = portOffsets([first, second]);
    expect(offsets.get(first.a)!.shift).not.toBe(offsets.get(second.a)!.shift);
  });

  it("splits shared ports even when the symbols match", () => {
    const first = link(0, 1);
    const second = link(0, 1);
    const offsets = portOffsets([first, second]);
    expect(offsets.get(first.a)!.shift).not.toBe(offsets.get(second.a)!.shift);
  });
});
