import { describe, it, expect } from "vitest";
import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { PostgresDialect, PostgresGenerator } from "../index";

function field(
  name: string,
  type: string,
  attributes: Attribute[] = []
): Field {
  return { name, type, attributes };
}

function namespace(fields: Field[]): Namespace {
  const entity: Entity = { name: "t", fields };
  return { name: "app", entities: [entity], enums: [] };
}

describe("PostgreSQL type map", () => {
  const dialect = new PostgresDialect();

  it.each([...dialect.typeMap])("maps %s to %s", (logical, physical) => {
    const sql = new PostgresGenerator().generateSQL([
      namespace([field("c", logical)]),
    ]);

    expect(sql).toContain(`"c" ${physical}`);
  });

  it.each([...dialect.nativeTypeMap])(
    "maps native db.%s to %s",
    (native, physical) => {
      const sql = new PostgresGenerator().generateSQL([
        namespace([
          field("c", "text", [{ name: `db.${native}`, params: [] }]),
        ]),
      ]);

      expect(sql).toContain(`"c" ${physical}`);
    }
  );
});

describe("PostgreSQL dialect constraints", () => {
  const dialect = new PostgresDialect();

  it("returns null for a default attribute without a value", () => {
    expect(
      dialect.generateConstraint({ name: "default", params: [] }, "text")
    ).toBeNull();
  });

  it("supports named primary keys and unique constraints", () => {
    expect(
      dialect.generateConstraint(
        { name: "pk", params: ["name: t_pkey"], paramKinds: ["keyValue"] },
        "integer"
      )
    ).toBe('CONSTRAINT "t_pkey" PRIMARY KEY');
    expect(
      dialect.generateConstraint(
        { name: "unique", params: ["name: t_key"], paramKinds: ["keyValue"] },
        "text"
      )
    ).toBe('CONSTRAINT "t_key" UNIQUE');
  });

  it("returns null for attributes the dialect does not handle", () => {
    expect(
      dialect.generateConstraint({ name: "note", params: ["x"] }, "text")
    ).toBeNull();
  });

  it.each([
    ["CURRENT_DATE", "identifier", "DEFAULT CURRENT_DATE"],
    ["current_time", "identifier", "DEFAULT CURRENT_TIME"],
    ["hello", "identifier", "DEFAULT 'hello'"],
    ["current_date", "expression", "DEFAULT current_date"],
    ["gen_random_uuid()", "expression", "DEFAULT gen_random_uuid()"],
    ["42", "number", "DEFAULT 42"],
    ["false", "boolean", "DEFAULT false"],
    ["anything", "null", "DEFAULT NULL"],
    ["dbgenerated(gen_random_uuid())", undefined, "DEFAULT gen_random_uuid()"],
  ])("renders %s with kind %s", (value, kind, expected) => {
    expect(
      dialect.generateDefaultConstraint(value, kind as never)
    ).toBe(expected);
  });
});
