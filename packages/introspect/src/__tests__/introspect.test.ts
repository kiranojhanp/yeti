import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import Database from "better-sqlite3";
import { YetiParser } from "@yeti/parse";
import { introspectPostgres } from "../postgres";
import { introspectSQLite } from "../sqlite";
import { renderSchema } from "../render";

describe("PostgreSQL introspection", () => {
  it(
    "reconstructs a schema",
    async () => {
      const db = new PGlite();

      try {
        await db.exec(`
          CREATE SCHEMA app;
          CREATE TYPE app.status AS ENUM ('active', 'inactive');
          CREATE TABLE app.users (
            id SERIAL PRIMARY KEY,
            email VARCHAR(255) NOT NULL UNIQUE,
            status app.status,
            tags TEXT[],
            balance NUMERIC(10, 2),
            created_at TIMESTAMP NOT NULL DEFAULT now()
          );
          CREATE TABLE app.posts (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL,
            body TEXT,
            CONSTRAINT posts_user_fk FOREIGN KEY (user_id)
              REFERENCES app.users(id) ON DELETE CASCADE
          );
          CREATE INDEX posts_body_idx ON app.posts (body);
          COMMENT ON TABLE app.users IS 'Application users';
          COMMENT ON COLUMN app.users.email IS 'Login email';
        `);

        const ast = await introspectPostgres(db, { schemas: ["app"] });
        const source = renderSchema(ast);

        expect(source).toContain("namespace app:");
        expect(source).toContain("enum status:");
        expect(source).toContain(
          "entity users @note('Application users'):"
        );
        expect(source).toContain("id: serial @pk");
        expect(source).toContain(
          "email: varchar(255)! @unique @note('Login email')"
        );
        expect(source).toContain("status: status");
        expect(source).toContain("tags: text[]");
        expect(source).toContain("balance: numeric(10, 2)");
        expect(source).toContain(
          "created_at: timestamp! @default(now())"
        );
        expect(source).toContain(
          "user_id: integer! @fk(> users.id, onDelete: cascade)"
        );
        expect(source).toContain("body: text @index");

        const parsed = new YetiParser(source).parse();
        expect(parsed.errors).toEqual([]);
      } finally {
        await db.close();
      }
    },
    30_000
  );
});

describe("SQLite introspection", () => {
  it("reconstructs a schema", () => {
    const db = new Database(":memory:");

    try {
      db.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          active BOOLEAN NOT NULL DEFAULT 1,
          status TEXT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          body TEXT
        );
        CREATE INDEX posts_body_idx ON posts (body);
        CREATE TABLE memberships (
          user_id INTEGER NOT NULL,
          team_id INTEGER NOT NULL,
          PRIMARY KEY (user_id, team_id)
        );
      `);

      const ast = introspectSQLite(db);
      const source = renderSchema(ast);

      expect(source).toContain("namespace main:");
      expect(source).toContain("id: serial @pk");
      expect(source).toContain("email: text! @unique");
      expect(source).toContain("active: boolean! @default(true)");
      expect(source).toContain("status: text");
      expect(source).toContain(
        "created_at: text! @default(now())"
      );
      expect(source).toContain(
        "user_id: integer! @fk(> users.id, onDelete: cascade)"
      );
      expect(source).toContain("body: text @index");
      expect(source).toContain(
        "entity memberships @primary_key(user_id, team_id):"
      );
      expect(source).toContain("user_id: integer");
      expect(source).toContain("team_id: integer");

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
    } finally {
      db.close();
    }
  });
});
