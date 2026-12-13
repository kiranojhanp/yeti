import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import {
  getCompositeForeignKeys,
  parseCompositeReference,
} from "../foreign-keys";

describe("composite foreign keys", () => {
  test("parses entity-body fk with local and target tuples", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)

  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`).parse();

    expect(errors).toEqual([]);
    const entity = ast[0].entities[1];
    expect(entity.bodyAttributes).toHaveLength(1);

    const [fk] = getCompositeForeignKeys(entity);
    expect(fk).toMatchObject({
      localColumns: ["order_id", "region"],
      targetTable: "orders",
      targetColumns: ["id", "region"],
      onDelete: "cascade",
    });
  });

  test("supports namespace-qualified composite targets", () => {
    const parsed = parseCompositeReference("> auth.orders.(id, region)");
    expect(parsed).toEqual({
      namespace: "auth",
      table: "orders",
      columns: ["id", "region"],
    });
  });

  test("supports omitting the local tuple", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity order_items:
    id: integer!
    region: varchar!
    @fk(> orders.(id, region))
`).parse();

    const [fk] = getCompositeForeignKeys(ast[0].entities[0]);
    expect(fk.localColumns).toEqual(["id", "region"]);
  });

  test("keeps single-column references working", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id, onDelete: cascade)
`).parse();

    expect(getCompositeForeignKeys(ast[0].entities[1])).toEqual([]);
  });
});

describe("composite fk helpers", () => {
  test("parses column tuples and rejects invalid shapes", async () => {
    const {
      parseColumnTuple,
      parseCompositeReference,
      hasCompositeForeignKey,
    } = await import("../foreign-keys");

    expect(parseColumnTuple("(a, b)")).toEqual(["a", "b"]);
    expect(parseColumnTuple("()")).toBeUndefined();
    expect(parseColumnTuple("a")).toBeUndefined();

    expect(parseCompositeReference("> orders.(id, region)")).toEqual({
      table: "orders",
      columns: ["id", "region"],
    });
    expect(parseCompositeReference("> auth.orders.(id)")).toEqual({
      namespace: "auth",
      table: "orders",
      columns: ["id"],
    });
    expect(parseCompositeReference("> a.b.c.(id)")).toBeUndefined();
    expect(parseCompositeReference("orders")).toBeUndefined();

    const { ast } = new YetiParser(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk(> orders.(id, region))
`).parse();
    const entity = ast[0]!.entities[1]!;
    const key = getCompositeForeignKeys(entity)[0]!;

    expect(key.localColumns).toEqual(["id", "region"]);
    expect(key.targetTable).toBe("orders");
    expect(hasCompositeForeignKey(entity)).toBe(true);
    expect(
      hasCompositeForeignKey({ name: "plain", fields: [] })
    ).toBe(false);
  });
});
