import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import {
  getCompositeForeignKeys,
  parseCompositeReference,
} from "../foreign-keys";
import type { Entity } from "../types";

describe("composite foreign key discovery", () => {
  test("skips non-fk entity attributes and scalar fk attributes", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity parents:
    id: integer!
    region: varchar!
  entity children @fk(> parents.id) @unique(a) @fk((a, b), > parents.(id, region), onUpdate: no_action):
    a: integer!
    b: integer!
`).parse();

    expect(errors).toEqual([]);
    const children = ast[0].entities[1]!;
    const keys = getCompositeForeignKeys(children);

    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({
      localColumns: ["a", "b"],
      targetTable: "parents",
      targetColumns: ["id", "region"],
      onUpdate: "no_action",
    });
  });

  test("rejects references that collapse to no table or no columns", () => {
    expect(parseCompositeReference("> ..(id)")).toBeUndefined();
    expect(parseCompositeReference("> parents.( , )")).toBeUndefined();
  });

  test("falls back to the target columns for a malformed local tuple", () => {
    const entity: Entity = {
      name: "children",
      fields: [],
      attributes: [
        { name: "fk", params: ["()", "> parents.(id, region)"] },
      ],
    };

    const [key] = getCompositeForeignKeys(entity);

    expect(key.localColumns).toEqual(["id", "region"]);
    expect(key.targetColumns).toEqual(["id", "region"]);
  });
});
