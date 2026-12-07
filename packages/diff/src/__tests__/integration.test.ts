import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "@yeti-org/pg-generator";
import { diffPostgres } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("PostgreSQL diff integration", () => {
  it(
    "applies a diff to a real PostgreSQL engine",
    async () => {
      const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: varchar
`);
      const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: text!
    email: varchar @unique @index
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
`);

      const db = new PGlite();

      try {
        await db.exec(new PostgresGenerator().generateSQL(oldAst));

        const { statements, diagnostics } = diffPostgres(oldAst, newAst);
        expect(diagnostics).toEqual([]);

        await db.exec(
          statements.map((statement) => statement.sql).join("\n\n")
        );

        const columns = await db.query<{
          column_name: string;
          data_type: string;
          is_nullable: string;
        }>(
          `select column_name, data_type, is_nullable
             from information_schema.columns
            where table_schema = 'app' and table_name = 'users'
            order by ordinal_position`
        );

        expect(columns.rows).toEqual([
          { column_name: "id", data_type: "integer", is_nullable: "NO" },
          { column_name: "name", data_type: "text", is_nullable: "NO" },
          {
            column_name: "email",
            data_type: "character varying",
            is_nullable: "YES",
          },
        ]);

        const indexes = await db.query<{ indexname: string }>(
          `select indexname from pg_indexes
            where schemaname = 'app' and tablename = 'users'`
        );
        expect(indexes.rows.map((row) => row.indexname)).toContain(
          "users_email_idx"
        );

        const foreignKeys = await db.query<{ constraint_name: string }>(
          `select constraint_name
             from information_schema.table_constraints
            where table_schema = 'app'
              and table_name = 'posts'
              and constraint_type = 'FOREIGN KEY'`
        );
        expect(foreignKeys.rows.map((row) => row.constraint_name)).toContain(
          "user_id"
        );
      } finally {
        await db.close();
      }
    },
    30_000
  );
});
