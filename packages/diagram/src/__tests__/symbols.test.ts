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

  it("rejects unknown cardinalities", () => {
    expect(() => crowFootSymbol("2..*" as never)).toThrow("Unknown cardinality.");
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

  it("parses three-digit headers, picks dark titles and escapes long text", () => {
    const box = {
      ...diagram.boxes[0]!,
      header: "#fff",
      name: "<&> 日本 " + "W".repeat(40),
      namespace: "n".repeat(30),
      fields: [
        {
          name: "primary_key".repeat(4),
          type: "character varying".repeat(3),
          pk: true,
          fk: false,
          required: true,
          unique: true,
        },
        {
          name: "foreign_key",
          type: "integer",
          pk: false,
          fk: true,
          required: true,
          unique: false,
        },
        {
          name: "unique_value",
          type: "text",
          pk: false,
          fk: false,
          required: true,
          unique: true,
        },
        {
          name: "plain_value",
          type: "text",
          pk: false,
          fk: false,
          required: true,
          unique: false,
        },
      ],
    };
    const svg = renderSvg({ ...diagram, boxes: [box] });

    expect(svg).toContain('fill="#fff"');
    expect(svg).toContain('fill="#263345"');
    expect(svg).toContain(">PK<");
    expect(svg).toContain(">FK<");
    expect(svg).toContain(">U<");
    expect(svg).toContain("…");
    expect(svg).toContain("&lt;&amp;&gt;");
    expect(svg).not.toContain("<&>");
  });

  it("omits field rows and namespace for collapsed anonymous cards", () => {
    const box = {
      ...diagram.boxes[0]!,
      name: "short",
      namespace: undefined,
      collapsed: true,
      fields: [
        {
          name: "id",
          type: "int",
          pk: true,
          fk: false,
          required: true,
          unique: false,
        },
      ],
    };
    const svg = renderSvg({ ...diagram, boxes: [box] });

    expect(svg).not.toContain("data-row");
    expect(svg).toContain("short");
    expect(svg).not.toContain("core");
  });

  it("writes numeric endpoint labels instead of glyphs", () => {
    const linked: Diagram = {
      boxes: [
        { ...diagram.boxes[0]!, id: 0, x: 100, y: 100, h: 100 },
        { ...diagram.boxes[0]!, id: 1, x: 500, y: 100, h: 100 },
      ],
      paths: [[{ x: 230, y: 98 }, { x: 370, y: 98 }]],
      links: [
        {
          a: { id: 0, fields: ["id"], many: true, relation: "0..*" },
          b: { id: 1, fields: ["id"], many: false, relation: "1" },
        },
      ],
      algorithm: "radial",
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

    const svg = renderSvg(linked, { notation: "numeric" });

    expect(svg).not.toContain("crow");
    expect(svg.match(/class="cardinality"/g)).toHaveLength(2);
    expect(svg).toContain('font-size="16"');
    expect(svg).toContain(">*</text>");
    expect(svg).toContain(">1</text>");
  });

  it("skips symbols for missing endpoints and blank paths", () => {
    const missing: Diagram = {
      ...diagram,
      paths: [[{ x: 0, y: 0 }, { x: 10, y: 0 }], []],
      links: [
        {
          a: { id: 99, fields: ["id"], many: true, relation: "0..*" },
          b: { id: 0, fields: ["id"], many: false, relation: "1" },
        },
        {
          a: { id: 0, fields: ["id"], many: true, relation: "0..*" },
          b: { id: 0, fields: ["id"], many: false, relation: "1" },
        },
      ],
    };

    const svg = renderSvg(missing);

    expect(svg).toContain('data-edge="0"');
    expect(svg.match(/class="cardinality"/g) ?? []).toHaveLength(1);
  });

  it("orients a glyph with only one point on the path", () => {
    const single: Diagram = {
      ...diagram,
      paths: [[{ x: 10, y: 20 }]],
      links: [
        {
          a: { id: 0, fields: ["id"], many: true, relation: "0..*" },
          b: { id: 0, fields: ["id"], many: false, relation: "1" },
        },
      ],
    };

    const svg = renderSvg(single);

    expect(svg.match(/class="cardinality"/g)).toHaveLength(2);
    expect(svg).toContain("rotate(0)");
  });
});
