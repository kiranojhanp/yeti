import { describe, expect, it } from "vitest";
import { crowFootSymbol, tableColor } from "../layout/symbols";
import { renderSvg } from "../layout/svg";
import type { Diagram } from "../layout/layout";

describe("crowFootSymbol", () => {
  it("uses a fork and circle for 0..*", () => {
    const svg = crowFootSymbol("0..*");
    expect(svg).toContain("M1  -9 L14 0 L1 9");
    expect(svg).toContain("<circle");
  });

  it("uses two bars for 1", () => {
    expect(crowFootSymbol("1").match(/V8/g)).toHaveLength(2);
  });

  it("uses a fork and bar for 1..*", () => {
    const svg = crowFootSymbol("1..*");
    expect(svg).toContain("M1  -9 L14 0 L1 9");
    expect(svg).toContain("M20 -8 V8");
  });

  it("uses a bar and circle for 0..1", () => {
    const svg = crowFootSymbol("0..1");
    expect(svg).toContain("M6 -8 V8");
    expect(svg).toContain("<circle");
  });
});

describe("tableColor", () => {
  it("prefers a valid header and otherwise uses the depth palette", () => {
    expect(tableColor({ header: "#abc", depth: 0 })).toBe("#abc");
    expect(tableColor({ depth: 1 })).toBe("#16a085");
  });
});

describe("renderSvg", () => {
  const diagram: Diagram = {
    boxes: [
      {
        id: 0,
        name: "users <admin>",
        namespace: "core",
        fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
        w: 260,
        h: 66,
        x: 130,
        y: 33,
        depth: 0,
        role: 0,
      },
    ],
    paths: [],
    links: [],
    algorithm: "hierarchical",
    spacing: 80,
    orientation: "horizontal",
    left: 0,
    top: 0,
    width: 260,
    height: 66,
    overlaps: 0,
    crossings: 0,
    intersections: [],
  };

  it("emits a padded document and escapes names", () => {
    const svg = renderSvg(diagram);
    expect(svg).toContain('viewBox="-32 -32 324 130"');
    expect(svg).toContain("users &lt;admin&gt;");
    expect(svg).toContain("core");
    expect(svg).toContain(">PK<");
  });

  it("drops symbols when hidden", () => {
    expect(renderSvg(diagram, { symbols: "hidden" })).not.toContain("cardinality");
  });

  it("points endpoint glyphs away from their tables", () => {
    const linked: Diagram = {
      boxes: [
        {
          id: 0,
          name: "left",
          fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
          w: 260,
          h: 100,
          x: 100,
          y: 100,
          depth: 0,
          role: 0,
        },
        {
          id: 1,
          name: "right",
          fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
          w: 260,
          h: 100,
          x: 500,
          y: 100,
          depth: 1,
          role: 1,
        },
      ],
      paths: [[{ x: 230, y: 98 }, { x: 370, y: 98 }]],
      links: [
        {
          a: { id: 0, fields: ["id"], many: true, relation: "0..*" },
          b: { id: 1, fields: ["id"], many: false, relation: "1" },
        },
      ],
      algorithm: "hierarchical",
      spacing: 80,
      orientation: "horizontal",
      left: 0,
      top: 0,
      width: 500,
      height: 200,
      overlaps: 0,
      crossings: 0,
      intersections: [],
    };

    const svg = renderSvg(linked);
    const transforms = Array.from(
      svg.matchAll(/class="cardinality"[^>]*transform="([^"]+)"/g)
    ).map((match) => match[1]!);

    expect(transforms).toHaveLength(2);
    expect(transforms[0]).toContain("rotate(0)");
    expect(transforms[1]).toContain("rotate(180)");
    expect(transforms[0]).toContain("scale(0.62)");
  });

  it("uses the same glyph scale on elbow routes", () => {
    const linked: Diagram = {
      boxes: [
        {
          id: 0,
          name: "left",
          fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
          w: 260,
          h: 100,
          x: 100,
          y: 100,
          depth: 0,
          role: 0,
        },
        {
          id: 1,
          name: "right",
          fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
          w: 260,
          h: 100,
          x: 500,
          y: 300,
          depth: 1,
          role: 1,
        },
      ],
      paths: [
        [
          { x: 230, y: 198 },
          { x: 242, y: 198 },
          { x: 242, y: 300 },
          { x: 370, y: 300 },
        ],
      ],
      links: [
        {
          a: { id: 0, fields: ["id"], many: true, relation: "0..*" },
          b: { id: 1, fields: ["id"], many: false, relation: "1" },
        },
      ],
      algorithm: "hierarchical",
      spacing: 80,
      orientation: "horizontal",
      left: 0,
      top: 0,
      width: 500,
      height: 200,
      overlaps: 0,
      crossings: 0,
      intersections: [],
    };

    const svg = renderSvg(linked);
    const transforms = Array.from(
      svg.matchAll(/class="cardinality"[^>]*transform="([^"]+)"/g)
    ).map((match) => match[1]!);

    expect(transforms).toHaveLength(2);
    for (const transform of transforms) {
      expect(transform).toContain("scale(0.62)");
    }
  });
});
