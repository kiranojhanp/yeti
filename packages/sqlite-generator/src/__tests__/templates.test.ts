import { describe, it, expect } from "vitest";
import { SQLiteTemplates } from "../templates";

describe("SQLite templates", () => {
  const templates = new SQLiteTemplates();

  it("renders schema comments, views, and tables without a namespace", () => {
    expect(templates.schema("app")).toBe("-- schema: app");
    expect(templates.enum("app", "status", "'a'")).toBe("");
    expect(templates.view("app", "v", "SELECT 1")).toBe(
      "CREATE VIEW v AS SELECT 1;"
    );
    expect(templates.view("app", "v", "SELECT 1;")).toBe(
      "CREATE VIEW v AS SELECT 1;"
    );
    expect(templates.table("app", "t", '"id" INTEGER')).toBe(
      'CREATE TABLE t (\n  "id" INTEGER\n);'
    );
  });

  it("renders derived and named indexes", () => {
    expect(
      templates.index("app", "users", [
        { name: "email", sql: '"email"' },
        { name: "id", sql: '"id"' },
      ])
    ).toBe(
      'CREATE INDEX "users_email_id_idx" ON users ("email", "id");'
    );
    expect(
      templates.index("app", "users", [{ name: "a", sql: '"a"' }], {
        name: 'we"ird',
        sort: "desc",
        where: '"a" is not null',
      })
    ).toBe(
      'CREATE INDEX "we""ird" ON users ("a" DESC) WHERE "a" is not null;'
    );
  });

  it("sanitizes derived index names", () => {
    expect(
      templates.index("app", 'we"ird table', [{ name: "a b", sql: '"a"' }])
    ).toContain('"weird_table_a_b_idx"');
  });

  it("renders a unique index", () => {
    expect(templates.uniqueIndex("app", "users", '"email"')).toBe(
      'CREATE UNIQUE INDEX users_email_unique ON users ("email");'
    );
  });

  it("omits foreign keys because SQLite declares them inline", () => {
    expect(
      templates.foreignKey({
        namespace: "app",
        tableName: "posts",
        fieldName: "user_id",
        targetNamespace: "app",
        targetTable: "users",
        targetColumn: "id",
      })
    ).toBe("");
    expect(
      templates.compositeForeignKey({
        namespace: "app",
        tableName: "posts",
        constraintName: "fk",
        columns: ["a"],
        targetNamespace: "app",
        targetTable: "users",
        targetColumns: ["id"],
      })
    ).toBe("");
  });
});
