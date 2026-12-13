import { describe, it, expect } from "vitest";
import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { MySQLDialect, MySQLGenerator } from "../index";

function field(
  name: string,
  type: string,
  attributes: Attribute[] = []
): Field {
  return { name, type, attributes };
}

function namespace(
  fields: Field[],
  enums: Namespace["enums"] = []
): Namespace {
  const entity: Entity = { name: "t", fields };
  return { name: "app", entities: [entity], enums };
}

describe("MySQL type map", () => {
  const dialect = new MySQLDialect();

  it.each([...dialect.typeMap])("maps %s to %s", (logical, physical) => {
    const sql = new MySQLGenerator().generateSQL([
      namespace([field("c", logical)]),
    ]);

    expect(sql).toContain(`\`c\` ${physical}`);
  });

  it.each([...dialect.nativeTypeMap])(
    "maps native db.%s to %s",
    (native, physical) => {
      const sql = new MySQLGenerator().generateSQL([
        namespace([field("c", "text", [{ name: `db.${native}`, params: [] }])]),
      ]);

      expect(sql).toContain(`\`c\` ${physical}`);
    }
  );
});

describe("MySQL dialect constraints", () => {
  const dialect = new MySQLDialect();

  it("returns null for a default attribute without a value", () => {
    expect(
      dialect.generateConstraint({ name: "default", params: [] }, "text")
    ).toBeNull();
  });

  it("matches attribute names case-insensitively", () => {
    expect(
      dialect.generateConstraint(
        { name: "PRIMARY_KEY_IS_NOT_SUPPORTED" as never, params: [] },
        "integer"
      )
    ).toBeNull();
    expect(
      dialect.generateConstraint({ name: "PK", params: [] }, "integer")
    ).toBe("PRIMARY KEY");
    expect(
      dialect.generateConstraint({ name: "Unique", params: [] }, "text")
    ).toBe("UNIQUE");
  });

  it("supports named primary keys and unique constraints", () => {
    expect(
      dialect.generateConstraint(
        { name: "pk", params: ["name: t_pkey"], paramKinds: ["keyValue"] },
        "integer"
      )
    ).toBe("CONSTRAINT `t_pkey` PRIMARY KEY");
  });

  it.each([
    ["null", "null", "DEFAULT NULL"],
    ["42", "number", "DEFAULT 42"],
    ["false", "boolean", "DEFAULT 0"],
    ["CURRENT_DATE", "identifier", "DEFAULT CURRENT_DATE"],
    ["current_time", "identifier", "DEFAULT CURRENT_TIME"],
    ["hello", "identifier", "DEFAULT 'hello'"],
    ["now()", "expression", "DEFAULT CURRENT_TIMESTAMP"],
    ["uuid()", "expression", "DEFAULT (uuid())"],
    ["CURRENT_TIMESTAMP", undefined, "DEFAULT CURRENT_TIMESTAMP"],
    ["null", undefined, "DEFAULT NULL"],
    ["current_date", undefined, "DEFAULT (CURRENT_DATE)"],
    ["current_time", undefined, "DEFAULT (CURRENT_TIME)"],
    ["1e9", undefined, "DEFAULT 1e9"],
    ["true", undefined, "DEFAULT 1"],
    ["false", undefined, "DEFAULT 0"],
    ["gen_random_uuid()", undefined, "DEFAULT (gen_random_uuid())"],
    ["it's", undefined, "DEFAULT 'it''s'"],
    ["dbgenerated(uuid())", undefined, "DEFAULT uuid()"],
  ])("renders %s with kind %s", (value, kind, expected) => {
    expect(
      dialect.generateDefaultConstraint(value, kind as never)
    ).toBe(expected);
  });

  it("returns null for autoincrement and application defaults", () => {
    expect(dialect.generateDefaultConstraint("autoincrement()")).toBeNull();
    expect(dialect.generateDefaultConstraint("cuid()")).toBeNull();
    expect(dialect.generateDefaultConstraint(undefined)).toBeNull();
  });
});
