import { describe, it, expect } from "vitest";
import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { SQLiteDialect, SQLiteGenerator } from "../index";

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

describe("SQLite type map", () => {
  const dialect = new SQLiteDialect();

  it.each([...dialect.typeMap])("maps %s to %s", (logical, physical) => {
    const sql = new SQLiteGenerator().generateSQL([
      namespace([field("c", logical)]),
    ]);

    expect(sql).toContain(`"c" ${physical}`);
  });

  it("has no native type mappings", () => {
    expect(dialect.nativeTypeMap.size).toBe(0);
  });
});

describe("SQLite dialect constraints", () => {
  const dialect = new SQLiteDialect();

  it("returns null for a default attribute without a value", () => {
    expect(
      dialect.generateConstraint({ name: "default", params: [] }, "text")
    ).toBeNull();
  });

  it.each(["serial", "bigserial", "smallserial", "BIGSERIAL"])(
    "adds AUTOINCREMENT to a %s primary key",
    (type) => {
      expect(
        dialect.generateConstraint({ name: "pk", params: [] }, type)
      ).toBe("PRIMARY KEY AUTOINCREMENT");
    }
  );

  it("does not add AUTOINCREMENT to other primary keys", () => {
    expect(
      dialect.generateConstraint({ name: "pk", params: [] }, "integer")
    ).toBe("PRIMARY KEY");
  });

  it("supports named unique constraints", () => {
    expect(
      dialect.generateConstraint(
        { name: "unique", params: ["name: t_key"], paramKinds: ["keyValue"] },
        "text"
      )
    ).toBe('CONSTRAINT "t_key" UNIQUE');
  });

  it.each([
    ["null", "null", "DEFAULT NULL"],
    ["42", "number", "DEFAULT 42"],
    ["true", "boolean", "DEFAULT 1"],
    ["false", "boolean", "DEFAULT 0"],
    ["CURRENT_DATE", "identifier", "DEFAULT CURRENT_DATE"],
    ["current_time", "identifier", "DEFAULT CURRENT_TIME"],
    ["hello", "identifier", "DEFAULT 'hello'"],
    ["now()", "expression", "DEFAULT CURRENT_TIMESTAMP"],
    ["uuid()", "expression", "DEFAULT (uuid())"],
    ["null", undefined, "DEFAULT NULL"],
    ["now()", undefined, "DEFAULT CURRENT_TIMESTAMP"],
    ["current_timestamp", undefined, "DEFAULT CURRENT_TIMESTAMP"],
    ["current_date", undefined, "DEFAULT CURRENT_DATE"],
    ["current_time", undefined, "DEFAULT CURRENT_TIME"],
    ["3.5", undefined, "DEFAULT 3.5"],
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
    expect(dialect.generateDefaultConstraint("nanoid()")).toBeNull();
    expect(dialect.generateDefaultConstraint(undefined)).toBeNull();
  });
});
