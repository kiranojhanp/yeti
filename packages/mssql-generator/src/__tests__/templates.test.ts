import { describe, it, expect } from "vitest";
import { MSSQLTemplates } from "../templates";

describe("SQL Server templates", () => {
  const templates = new MSSQLTemplates();

  it("creates a schema only when it is missing", () => {
    expect(templates.schema("[app]")).toBe(
      "IF SCHEMA_ID(N'app') IS NULL EXEC(N'CREATE SCHEMA [app]');"
    );
  });

  it("unescapes and re-escapes schema names", () => {
    expect(templates.schema("[we]]ird]")).toBe(
      "IF SCHEMA_ID(N'we]ird') IS NULL EXEC(N'CREATE SCHEMA [we]]ird]');"
    );
    expect(templates.schema("[it's]")).toBe(
      "IF SCHEMA_ID(N'it''s') IS NULL EXEC(N'CREATE SCHEMA [it's]');"
    );
  });

  it("renders enum, view, and table statements", () => {
    expect(templates.enum("[app]", "[status]", "'a'")).toBe("");
    expect(templates.view("[app]", "[v]", "SELECT 1")).toBe(
      "CREATE VIEW [app].[v] AS SELECT 1;"
    );
    expect(templates.view("[app]", "[v]", "SELECT 1;")).toBe(
      "CREATE VIEW [app].[v] AS SELECT 1;"
    );
    expect(templates.table("[app]", "[t]", "[id] INT")).toBe(
      "CREATE TABLE [app].[t] (\n  [id] INT\n);"
    );
  });

  it.each([
    [true, "CLUSTERED "],
    [false, "NONCLUSTERED "],
    [undefined, ""],
  ])("renders clustered=%s indexes", (clustered, kind) => {
    expect(
      templates.index("[app]", "[t]", [{ name: "a", sql: "[a]" }], {
        clustered,
      })
    ).toBe(`CREATE ${kind}INDEX [t_a_idx] ON [app].[t] ([a]);`);
  });

  it("escapes a custom index name and applies sort and filter", () => {
    expect(
      templates.index("[app]", "[t]", [{ name: "a", sql: "[a]" }], {
        name: "we]ird",
        sort: "desc",
        where: "[a] is not null",
      })
    ).toBe(
      "CREATE INDEX [we]]ird] ON [app].[t] ([a] DESC) WHERE [a] is not null;"
    );
  });

  it("sanitizes derived index names", () => {
    expect(
      templates.index("[app]", "[weird name!]", [{ name: "a b", sql: "[a]" }])
    ).toContain("[weird_name__a_b_idx]");
  });

  it("renders a unique index", () => {
    expect(templates.uniqueIndex("[app]", "users", "[email]")).toBe(
      "CREATE UNIQUE INDEX [users_email_unique] ON users ([email]);"
    );
  });

  it("uses the field name when no constraint name is provided", () => {
    expect(
      templates.foreignKey({
        namespace: "[app]",
        tableName: "[posts]",
        fieldName: "[user_id]",
        targetNamespace: "[app]",
        targetTable: "[users]",
        targetColumn: "[id]",
      })
    ).toContain("ADD CONSTRAINT [user_id] FOREIGN KEY");
  });

  it("emits ON UPDATE for single and composite foreign keys", () => {
    expect(
      templates.foreignKey({
        namespace: "[app]",
        tableName: "[posts]",
        fieldName: "[user_id]",
        constraintName: "[posts_fk]",
        targetNamespace: "[app]",
        targetTable: "[users]",
        targetColumn: "[id]",
        onDelete: "CASCADE",
        onUpdate: "RESTRICT",
      })
    ).toContain("ON DELETE CASCADE ON UPDATE RESTRICT;");

    expect(
      templates.compositeForeignKey({
        namespace: "[app]",
        tableName: "[items]",
        constraintName: "[items_fk]",
        columns: ["[a]", "[b]"],
        targetNamespace: "[app]",
        targetTable: "[orders]",
        targetColumns: ["[id]", "[region]"],
        onDelete: "CASCADE",
        onUpdate: "SET DEFAULT",
      })
    ).toContain("ON DELETE CASCADE ON UPDATE SET DEFAULT;");
  });

  it("defaults foreign keys to SET NULL", () => {
    expect(
      templates.compositeForeignKey({
        namespace: "[app]",
        tableName: "[items]",
        constraintName: "[items_fk]",
        columns: ["[a]"],
        targetNamespace: "[app]",
        targetTable: "[orders]",
        targetColumns: ["[id]"],
      })
    ).toContain("ON DELETE SET NULL;");
  });
});
