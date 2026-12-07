import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { YetiParser } from "@yeti-org/parse";
import { SQLiteGenerator } from "@yeti-org/sqlite-generator";
import { diffSQLite } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("SQLite diff integration", () => {
  it("applies a diff to a real SQLite database", () => {
    const oldAst = ast(`
namespace main:
  entity users:
    id: serial @pk
    name: text
`);
    const newAst = ast(`
namespace main:
  entity users:
    id: serial @pk
    name: text
    email: text @index
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
    body: text
`);

    const db = new Database(":memory:");

    try {
      db.pragma("foreign_keys = ON");
      db.exec(new SQLiteGenerator().generateSQL(oldAst));

      const { statements, diagnostics } = diffSQLite(oldAst, newAst);
      expect(diagnostics).toEqual([]);

      db.exec(
        statements.map((statement) => statement.sql).join("\n\n")
      );

      const columns = db
        .prepare(`PRAGMA table_info("users")`)
        .all() as { name: string }[];
      expect(columns.map((column) => column.name)).toEqual([
        "id",
        "name",
        "email",
      ]);

      const indexes = db
        .prepare(`PRAGMA index_list("users")`)
        .all() as { name: string }[];
      expect(indexes.map((index) => index.name)).toContain(
        "users_email_idx"
      );

      const foreignKeys = db
        .prepare(`PRAGMA foreign_key_list("posts")`)
        .all() as { table: string; from: string; to: string }[];
      expect(foreignKeys).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            table: "users",
            from: "user_id",
            to: "id",
          }),
        ])
      );
    } finally {
      db.close();
    }
  });
});
