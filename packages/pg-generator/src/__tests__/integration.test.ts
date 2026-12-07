import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

const schema = `namespace app:
  entity users:
    id: serial @pk
    email: varchar @unique @index
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id, onDelete: cascade)
    status: status

  enum status:
    draft
    published

namespace auth:
  entity people:
    id: serial @pk
  entity sessions:
    id: serial @pk
    person_id: integer @fk(> auth.people.id)`;

describe("PostgreSQL integration", () => {
  it(
    "applies generated SQL to a real PostgreSQL engine",
    async () => {
      const { ast, errors } = new YetiParser(schema).parse();
      expect(errors).toEqual([]);

      const sql = new PostgresGenerator().generateSQL(ast);
      const db = new PGlite();

      try {
        await db.exec(sql);

        const tables = await db.query<{ table_name: string }>(
          `select table_name
             from information_schema.tables
            where table_schema in ('app', 'auth')
            order by table_name`
        );
        expect(tables.rows.map((row) => row.table_name)).toEqual([
          "people",
          "posts",
          "sessions",
          "users",
        ]);

        const foreignKeys = await db.query<{ constraint_name: string }>(
          `select constraint_name
             from information_schema.table_constraints
            where constraint_type = 'FOREIGN KEY'
            order by constraint_name`
        );
        expect(foreignKeys.rows.map((row) => row.constraint_name)).toEqual([
          "person_id",
          "user_id",
        ]);
      } finally {
        await db.close();
      }
    },
    30_000
  );
});
