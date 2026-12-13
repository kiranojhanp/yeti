import { describe, expect, it } from "vitest";
import type { DiagramData, DiagramNode } from "../data";
import { CARD, toLayoutSchema } from "../layout/adapter";
import {
  HEAD,
  ROW,
  offset,
  rowCenterFromTop,
  type Box,
  type LayoutEnd,
} from "../layout/model";

const table = "entity:app.items";

const items: DiagramNode = {
  id: table,
  kind: "entity",
  namespace: "app",
  name: "items",
  fields: ["a", "b", "c"].map((name) => ({
    name,
    type: "integer",
    kind: "scalar",
    pk: false,
    fk: false,
    required: true,
    unique: false,
  })),
};

const data: DiagramData = {
  hasSchema: true,
  fileName: "schema.yeti",
  filePath: null,
  nodes: [items],
  edges: [],
  errorCount: 0,
};

function boxFor(collapsed: boolean, scale: number): Box {
  const schema = toLayoutSchema(data, {
    collapsed: collapsed ? new Set([table]) : new Set(),
    scale,
  });
  return { ...schema.tables[0]!, id: 0, depth: 0, role: 0, x: 0, y: 0 };
}

describe("card geometry", () => {
  it("measures rows in scaled pixels", () => {
    const box = boxFor(false, 2);
    expect(box.scale).toBe(2);
    expect(box.h).toBe((CARD.header + 3 * CARD.field + CARD.padding) * 2);

    for (const index of [0, 1, 2]) {
      expect(rowCenterFromTop(box, index)).toBe(
        (HEAD + ROW * (index + 0.5)) * 2
      );
    }
  });

  it("attaches a port to the referenced row at any scale", () => {
    const box = boxFor(false, 2);
    const end: LayoutEnd = {
      id: 0,
      fields: ["b"],
      many: true,
      relation: "0..*",
    };
    expect(box.h / 2 + offset(box, end)).toBe(
      rowCenterFromTop(box, 1)
    );
  });

  it("keeps collapsed ports on the header centre", () => {
    const box = boxFor(true, 2);
    expect(box.h).toBe(CARD.header * 2);
    expect(rowCenterFromTop(box, 0)).toBe((HEAD * 2) / 2);
    expect(
      offset(box, {
        id: 0,
        fields: ["a"],
        many: true,
        relation: "0..*",
      })
    ).toBe(0);
  });
});
