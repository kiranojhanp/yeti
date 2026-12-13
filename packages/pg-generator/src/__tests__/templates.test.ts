import { describe, it, expect } from "vitest";
import { PostgresTemplates } from "../templates";

describe("PostgreSQL templates", () => {
  const templates = new PostgresTemplates();

  it("renders a unique index for the field", () => {
    expect(templates.uniqueIndex("app", "users", "email")).toBe(
      'CREATE UNIQUE INDEX email ON app.users (email);'
    );
  });

  it("honors GIN and GiST for full-text indexes", () => {
    const columns = [{ name: "body", sql: '"body"', expression: false }];

    expect(
      templates.index("app", "posts", columns, { fulltext: true, type: "gin" })
    ).toContain("USING GIN");
    expect(
      templates.index("app", "posts", columns, {
        fulltext: true,
        type: "gist",
      })
    ).toContain("USING GIST");
  });

  it("ignores unknown non-full-text access methods", () => {
    const columns = [{ name: "body", sql: '"body"' }];

    expect(
      templates.index("app", "posts", columns, { type: "hash" })
    ).toContain("USING HASH");
    expect(
      templates.index("app", "posts", columns, { type: "unknown" })
    ).not.toContain("USING");
  });

  it("escapes a provided index name", () => {
    expect(
      templates.index("app", "posts", [{ name: "body", sql: '"body"' }], {
        name: 'we"ird',
      })
    ).toContain('CREATE INDEX "we""ird"');
  });

  it("emits ON UPDATE for composite foreign keys", () => {
    const sql = templates.compositeForeignKey({
      namespace: "app",
      tableName: "order_items",
      constraintName: "order_fk",
      columns: ["order_id", "region"],
      targetNamespace: "app",
      targetTable: "orders",
      targetColumns: ["id", "region"],
      onDelete: "CASCADE",
      onUpdate: "RESTRICT",
    });

    expect(sql).toContain("ON DELETE CASCADE ON UPDATE RESTRICT;");
  });

  it("defaults composite foreign keys to SET NULL", () => {
    const sql = templates.compositeForeignKey({
      namespace: "app",
      tableName: "order_items",
      constraintName: "order_fk",
      columns: ["order_id"],
      targetNamespace: "app",
      targetTable: "orders",
      targetColumns: ["id"],
    });

    expect(sql).toContain("ON DELETE SET NULL;");
  });

  it("defaults single foreign keys to SET NULL", () => {
    expect(
      templates.foreignKey({
        namespace: "app",
        tableName: "posts",
        fieldName: "user_id",
        targetNamespace: "app",
        targetTable: "users",
        targetColumn: "id",
      })
    ).toContain("ON DELETE SET NULL;");
  });
});
