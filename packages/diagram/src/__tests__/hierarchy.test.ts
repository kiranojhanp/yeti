import { describe, expect, it } from "vitest";
import { hierarchical } from "../layout/hierarchy";
import type { Box, LayoutLink } from "../layout/model";

function box(id: number, name: string): Box {
  return { id, name, fields: [], w: 260, h: 100, x: 0, y: 0, depth: 0, role: 0 };
}

function sized(id: number, name: string, w: number, h = 100): Box {
  return { id, name, fields: [], w, h, x: 0, y: 0, depth: 0, role: 0 };
}

// `child` is the many end, `parent` is the one end; the engine orients the
// dependency from the referenced key to the foreign key.
function link(child: number, parent: number): LayoutLink {
  return {
    a: { id: child, fields: [], many: true, relation: "0..*" },
    b: { id: parent, fields: [], many: false, relation: "1" },
  };
}

describe("hierarchical", () => {
  it("ranks dependents after their parents on the horizontal axis", () => {
    const nodes = [box(0, "users"), box(1, "posts"), box(2, "comments")];
    hierarchical(nodes, [link(1, 0), link(2, 1)], nodes, 80, "horizontal");
    expect(nodes[0]!.x).toBeLessThan(nodes[1]!.x);
    expect(nodes[1]!.x).toBeLessThan(nodes[2]!.x);
  });

  it("ranks dependents below their parents on the vertical axis", () => {
    const nodes = [box(0, "users"), box(1, "posts")];
    hierarchical(nodes, [link(1, 0)], nodes, 80, "vertical");
    expect(nodes[0]!.y).toBeLessThan(nodes[1]!.y);
  });

  it("is deterministic", () => {
    const make = () => [box(0, "a"), box(1, "b"), box(2, "c")];
    const first = make();
    const second = make();
    const links = [link(1, 0), link(2, 0)];
    hierarchical(first, links, first, 80, "horizontal");
    hierarchical(second, links, second, 80, "horizontal");
    expect(first.map((b) => [b.x, b.y])).toEqual(second.map((b) => [b.x, b.y]));
  });

  it("keeps every coordinate finite", () => {
    const nodes = [box(0, "a"), box(1, "b")];
    hierarchical(nodes, [link(1, 0)], nodes, 80, "horizontal");
    for (const b of nodes) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
    }
  });

  it("does nothing for an empty node list", () => {
    expect(() => hierarchical([], [], [], 80, "horizontal")).not.toThrow();
  });

  it("ranks a fact-rooted model by its recorded depth", () => {
    const nodes = [
      { ...box(0, "fact_sales"), depth: 0 },
      { ...box(1, "dim_date"), depth: 2 },
      { ...box(2, "dim_customer"), depth: 1 },
    ];

    hierarchical(nodes, [], nodes, 80, "horizontal");

    expect(nodes[0]!.x).toBeLessThan(nodes[2]!.x);
    expect(nodes[2]!.x).toBeLessThan(nodes[1]!.x);
  });

  it("breaks dependency cycles without hanging", () => {
    const nodes = [box(0, "a"), box(1, "b")];
    hierarchical(nodes, [link(0, 1), link(1, 0)], nodes, 80, "horizontal");

    expect(Number.isFinite(nodes[0]!.x)).toBe(true);
    expect(Number.isFinite(nodes[1]!.x)).toBe(true);
    expect(nodes[0]!.x).not.toBe(nodes[1]!.x);
  });

  it("pulls a shared leaf between distant parents", () => {
    const nodes = [
      box(0, "root"),
      box(1, "one"),
      box(2, "two"),
      box(3, "three"),
      box(4, "shared"),
    ];
    const links = [link(1, 0), link(2, 1), link(3, 2), link(4, 0), link(4, 3)];

    hierarchical(nodes, links, nodes, 80, "horizontal");

    expect(nodes[4]!.x).toBeGreaterThan(nodes[0]!.x);
    expect(nodes[4]!.x).toBeLessThan(nodes[3]!.x);
    expect(nodes[4]!.x).toBeCloseTo(nodes[2]!.x, 6);
  });

  it("uses empty space beside terminal cards on a wide diagram", () => {
    const nodes = [
      sized(0, "root", 400),
      sized(1, "left", 400),
      sized(2, "right", 400),
      sized(3, "left-leaf", 100),
      sized(4, "right-leaf", 100),
      sized(5, "far", 400),
    ];
    const links = [
      link(1, 0),
      link(2, 1),
      link(4, 2),
      link(5, 4),
      link(3, 0),
    ];

    hierarchical(nodes, links, nodes, 80, "horizontal");

    for (const node of nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
    // The shortcut leaf beside the root is pushed into free space.
    expect(nodes[3]!.x).toBeLessThan(nodes[1]!.x);
  });

  it("reads the along-axis when widening a tall vertical diagram", () => {
    const nodes = [
      { ...sized(0, "root", 400), h: 400 },
      { ...sized(1, "one", 400), h: 400 },
      { ...sized(2, "two", 400), h: 400 },
      { ...sized(3, "three", 400), h: 400 },
      { ...sized(4, "four", 400), h: 400 },
    ];
    const links = [link(1, 0), link(2, 1), link(3, 2), link(4, 3)];

    hierarchical(nodes, links, nodes, 80, "vertical");

    for (const node of nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
    expect(nodes[4]!.y).toBeGreaterThan(nodes[0]!.y);
  });

  it("keeps unrelated cards in one rank clear of each other", () => {
    const nodes = [sized(0, "wide", 598, 164), sized(1, "narrow", 103, 178)];

    hierarchical(nodes, [], nodes, 80, "horizontal");

    expect(nodes[0]!.x).toBe(nodes[1]!.x);
    expect(nodes[0]!.y).toBeLessThan(nodes[1]!.y);
    expect(nodes[1]!.y - nodes[0]!.y).toBeGreaterThan(
      (nodes[0]!.h + nodes[1]!.h) / 2
    );
  });

  it("orients a many-to-many link from its first end", () => {
    const nodes = [box(0, "a"), box(1, "b")];
    const both: LayoutLink = {
      a: { id: 1, fields: [], many: true, relation: "0..*" },
      b: { id: 0, fields: [], many: true, relation: "0..*" },
    };

    hierarchical(nodes, [both], nodes, 80, "horizontal");

    expect(Number.isFinite(nodes[0]!.x)).toBe(true);
    expect(Number.isFinite(nodes[1]!.x)).toBe(true);
    expect(nodes[0]!.x).not.toBe(nodes[1]!.x);
  });

  it("lets a terminal node use free space in a wide branching layout", () => {
    const dimensions = [
      [226, 233],
      [479, 96],
      [215, 59],
      [420, 111],
      [448, 61],
    ] as const;
    const nodes = dimensions.map(([width, height], id) =>
      sized(id, "t" + id, width, height)
    );
    const many = (a: number, b: number, aMany = true, bMany = false): LayoutLink => ({
      a: { id: a, fields: [], many: aMany, relation: aMany ? "0..*" : "1" },
      b: { id: b, fields: [], many: bMany, relation: bMany ? "0..*" : "1" },
    });
    const links = [
      many(1, 0),
      many(2, 0),
      many(3, 2),
      many(4, 2),
      many(4, 1, false, false),
    ];

    hierarchical(nodes, links, nodes, 80, "horizontal");

    for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        const overlaps =
          Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
          Math.abs(a.y - b.y) < (a.h + b.h) / 2;
        expect(overlaps).toBe(false);
      }
    }
  });
});
