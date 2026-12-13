import { describe, it, expect } from "vitest";
import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { MSSQLDialect, MSSQLGenerator } from "../index";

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

describe("SQL Server type map", () => {
  const dialect = new MSSQLDialect();

  it.each([...dialect.typeMap])("maps %s to %s", (logical, physical) => {
    const sql = new MSSQLGenerator().generateSQL([
      namespace([field("c", logical)]),
    ]);

    expect(sql).toContain(`[c] ${physical}`);
  });

  it.each([...dialect.nativeTypeMap])(
    "maps native db.%s to %s",
    (native, physical) => {
      const sql = new MSSQLGenerator().generateSQL([
        namespace([field("c", "text", [{ name: `db.${native}`, params: [] }])]),
      ]);

      expect(sql).toContain(`[c] ${physical}`);
    }
  );
});

describe("SQL Server dialect constraints", () => {
  const dialect = new MSSQLDialect();

  it("returns null for a default attribute without a value", () => {
    expect(
      dialect.generateConstraint({ name: "default", params: [] }, "text")
    ).toBeNull();
  });

  it("matches attribute names case-insensitively", () => {
    expect(
      dialect.generateConstraint({ name: "PK", params: [] }, "integer")
    ).toBe("PRIMARY KEY");
    expect(
      dialect.generateConstraint({ name: "Unique", params: [] }, "text")
    ).toBe("UNIQUE");
    expect(
      dialect.generateConstraint({ name: "note", params: ["x"] }, "text")
    ).toBeNull();
  });

  it("supports named primary keys", () => {
    expect(
      dialect.generateConstraint(
        { name: "pk", params: ["name: t_pkey"], paramKinds: ["keyValue"] },
        "integer"
      )
    ).toBe("CONSTRAINT [t_pkey] PRIMARY KEY");
  });

  it.each([
    ["null", "null", "DEFAULT NULL"],
    ["42", "number", "DEFAULT 42"],
    ["true", "boolean", "DEFAULT 1"],
    ["false", "boolean", "DEFAULT 0"],
    ["CURRENT_TIMESTAMP", "identifier", "DEFAULT GETDATE()"],
    ["CURRENT_DATE", "identifier", "DEFAULT (CAST(GETDATE() AS DATE))"],
    ["CURRENT_TIME", "identifier", "DEFAULT (CAST(GETDATE() AS TIME))"],
    ["hello", "identifier", "DEFAULT 'hello'"],
    ["now()", "expression", "DEFAULT GETDATE()"],
    ["uuid()", "expression", "DEFAULT NEWID()"],
    ["current_date", "expression", "DEFAULT (CAST(GETDATE() AS DATE))"],
    ["current_time", "expression", "DEFAULT (CAST(GETDATE() AS TIME))"],
    ["some_function()", "expression", "DEFAULT some_function()"],
    ["null", undefined, "DEFAULT NULL"],
    ["now()", undefined, "DEFAULT GETDATE()"],
    ["current_timestamp", undefined, "DEFAULT GETDATE()"],
    ["current_date", undefined, "DEFAULT (CAST(GETDATE() AS DATE))"],
    ["current_time", undefined, "DEFAULT (CAST(GETDATE() AS TIME))"],
    ["uuid()", undefined, "DEFAULT NEWID()"],
    ["-2.5", undefined, "DEFAULT -2.5"],
    ["true", undefined, "DEFAULT 1"],
    ["false", undefined, "DEFAULT 0"],
    ["newid()", undefined, "DEFAULT newid()"],
    ["it's", undefined, "DEFAULT 'it''s'"],
    ["dbgenerated(newid())", undefined, "DEFAULT newid()"],
  ])("renders %s with kind %s", (value, kind, expected) => {
    expect(
      dialect.generateDefaultConstraint(value, kind as never)
    ).toBe(expected);
  });

  it("returns null for autoincrement and application defaults", () => {
    expect(dialect.generateDefaultConstraint("autoincrement()")).toBeNull();
    expect(dialect.generateDefaultConstraint("ulid()")).toBeNull();
    expect(dialect.generateDefaultConstraint(undefined)).toBeNull();
  });
});
