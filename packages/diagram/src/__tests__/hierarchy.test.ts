import { describe, expect, it } from "vitest";
import { hierarchical } from "../layout/hierarchy";
import type { Box, LayoutLink } from "../layout/model";

function box(id: number, name: string): Box {
  return { id, name, fields: [], w: 260, h: 100, x: 0, y: 0, depth: 0, role: 0 };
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
});
