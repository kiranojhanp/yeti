import { describe, expect, it } from "vitest";
import { placementKey, samePlacement } from "../layout/cache";
import type { LayoutSchema } from "../layout/model";

const schema: LayoutSchema = {
  tables: [
    { name: "a", fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }], w: 260, h: 66 },
    { name: "b", fields: [], w: 260, h: 36 },
  ],
  links: [{ a: { id: 0, fields: ["id"], many: true, relation: "0..*" }, b: { id: 1, fields: ["id"], many: false, relation: "1" } }],
};

describe("placement cache", () => {
  it("ignores card sizes and collapsed state", () => {
    const key = placementKey(schema, { algorithm: "radial", orientation: "horizontal" }, 80);
    const collapsed = { ...schema, tables: schema.tables.map((t) => ({ ...t, h: 36 })) };
    expect(samePlacement(key, placementKey(collapsed, { algorithm: "radial", orientation: "horizontal" }, 80))).toBe(true);
  });

  it("changes when the schema, spacing or algorithm changes", () => {
    const key = placementKey(schema, { algorithm: "radial", orientation: "horizontal" }, 80);
    expect(samePlacement(key, placementKey(schema, { algorithm: "radial", orientation: "horizontal" }, 96))).toBe(false);
    expect(samePlacement(key, placementKey(schema, { algorithm: "force-directed", orientation: "horizontal" }, 80))).toBe(false);
    const extra = { ...schema, tables: [...schema.tables, { name: "c", fields: [], w: 260, h: 36 }] };
    expect(samePlacement(key, placementKey(extra, { algorithm: "radial", orientation: "horizontal" }, 80))).toBe(false);
  });
});
