import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { diffSQLite } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function sql(result: ReturnType<typeof diffSQLite>) {
  return result.statements.map((statement) => statement.sql).join("\n");
}

describe("SQLite tables", () => {
  it("creates new tables with inline foreign keys", () => {
    const oldAst = ast(`
namespace main:
  entity users:
    id: serial @pk
`);
    const newAst = ast(`
namespace main:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
    body: text
`);

    const result = diffSQLite(oldAst, newAst);
    const output = sql(result);

    expect(result.diagnostics).toEqual([]);
    expect(output).toContain('CREATE TABLE "posts"');
    expect(output).toContain('"id" INTEGER PRIMARY KEY AUTOINCREMENT');
    expect(output).toContain(
      'FOREIGN KEY ("user_id") REFERENCES "users" ("id")'
    );
    expect(output).not.toContain("PRAGMA foreign_keys");
    expect(output).not.toContain("-- schema:");
    expect(output).not.toContain("CREATE SCHEMA");
  });

  it("drops removed tables destructively", () => {
    const oldAst = ast(`
namespace main:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
`);
    const newAst = ast(`
namespace main:
  entity users:
    id: serial @pk
`);

    const result = diffSQLite(oldAst, newAst);
    const drop = result.statements.find((statement) =>
      statement.sql.includes('DROP TABLE "posts"')
    );

    expect(drop).toBeDefined();
    expect(drop?.destructive).toBe(true);
  });

  it("renames tables and columns", () => {
    const oldAst = ast(`
namespace main:
  entity people:
    id: serial @pk
    full_name: text
`);
    const newAst = ast(`
namespace main:
  entity users @renamed_from('people'):
    id: serial @pk
    name: text @renamed_from('full_name')
`);

    const result = diffSQLite(oldAst, newAst);
    const output = sql(result);

    expect(output).toContain('ALTER TABLE "people" RENAME TO "users";');
    expect(output).toContain(
      'ALTER TABLE "users" RENAME COLUMN "full_name" TO "name";'
    );
    expect(output).not.toContain("DROP TABLE");
    expect(output).not.toContain("CREATE TABLE");
  });
});

describe("SQLite columns", () => {
  it("adds columns and indexes", () => {
    const oldAst = ast(`
namespace main:
  entity users:
    id: serial @pk
`);
    const newAst = ast(`
namespace main:
  entity users:
    id: serial @pk
    email: text @index
    status: text @default('active')
`);

    const result = diffSQLite(oldAst, newAst);
    const output = sql(result);

    expect(result.diagnostics).toEqual([]);
    expect(output).toContain('ALTER TABLE "users" ADD COLUMN "email" TEXT;');
    expect(output).toContain(
      'ALTER TABLE "users" ADD COLUMN "status" TEXT DEFAULT \'active\';'
    );
    expect(output).toContain(
      'CREATE INDEX "users_email_idx" ON "users" ("email");'
    );
  });

  it("drops columns destructively", () => {
    const oldAst = ast(`
namespace main:
  entity users:
    id: serial @pk
    legacy: text
`);
    const newAst = ast(`
namespace main:
  entity users:
    id: serial @pk
`);

    const result = diffSQLite(oldAst, newAst);
    const drop = result.statements.find((statement) =>
      statement.sql.includes('DROP COLUMN "legacy"')
    );

    expect(drop).toBeDefined();
    expect(drop?.destructive).toBe(true);
  });

  it("reports type and nullability changes as rebuilds", () => {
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
    name: text!
`);

    const result = diffSQLite(oldAst, newAst);

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "DIFF.SQLITE_REBUILD_REQUIRED",
          severity: "error",
        }),
      ])
    );
  });

  it("refuses NOT NULL columns without a default", () => {
    const oldAst = ast(`
namespace main:
  entity users:
    id: serial @pk
`);
    const newAst = ast(`
namespace main:
  entity users:
    id: serial @pk
    email: text!
`);

    const result = diffSQLite(oldAst, newAst);

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "DIFF.NOT_NULL_WITHOUT_DEFAULT",
          severity: "error",
        }),
      ])
    );
    expect(sql(result)).not.toContain("ADD COLUMN");
  });
});

describe("SQLite indexes", () => {
  it("drops removed field indexes", () => {
    const oldAst = ast(`
namespace main:
  entity users:
    id: serial @pk
    email: text @index
`);
    const newAst = ast(`
namespace main:
  entity users:
    id: serial @pk
    email: text
`);

    const result = diffSQLite(oldAst, newAst);

    expect(sql(result)).toContain('DROP INDEX IF EXISTS "users_email_idx";');
  });

  it("adds composite entity indexes", () => {
    const oldAst = ast(`
namespace main:
  entity posts:
    id: serial @pk
    user_id: integer
    status: text
`);
    const newAst = ast(`
namespace main:
  entity posts @index(user_id, status):
    id: serial @pk
    user_id: integer
    status: text
`);

    const result = diffSQLite(oldAst, newAst);

    expect(result.diagnostics).toEqual([]);
    expect(sql(result)).toContain(
      'CREATE INDEX "posts_user_id_status_idx" ON "posts" ("user_id", "status");'
    );
  });
});

describe("advanced entity indexes", () => {
  const base = `
namespace app:
  entity users:
    id: integer @pk
    email: text
    status: text
`;

  it("creates expression indexes", () => {
    const oldAst = ast(`${base}  entity other:\n    id: integer @pk\n`);
    const newAst = ast(`
namespace app:
  entity users @index(lower(email)):
    id: integer @pk
    email: text
    status: text
  entity other:
    id: integer @pk
`);

    const output = sql(diffSQLite(oldAst, newAst));

    expect(output).toContain(
      'CREATE INDEX "users_lower_email_idx" ON "users" (lower(email));'
    );
  });

  it("creates partial indexes", () => {
    const oldAst = ast(`${base}  entity other:\n    id: integer @pk\n`);
    const newAst = ast(`
namespace app:
  entity users @index(status, where: 'status is not null'):
    id: integer @pk
    email: text
    status: text
  entity other:
    id: integer @pk
`);

    const output = sql(diffSQLite(oldAst, newAst));

    expect(output).toContain(
      'CREATE INDEX "users_status_idx" ON "users" ("status") WHERE status is not null;'
    );
  });
});

describe("unsupported SQLite indexes", () => {
  it("reports full-text indexes instead of silently creating one", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: integer @pk
    body: text
  entity other:
    id: integer @pk
`);
    const newAst = ast(`
namespace app:
  entity users @index(body, fulltext: true):
    id: integer @pk
    body: text
  entity other:
    id: integer @pk
`);

    const result = diffSQLite(oldAst, newAst);

    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "DIFF.UNSUPPORTED_INDEX"
    );
    expect(sql(result)).not.toContain("users_body");
  });
});

describe("unsupported SQLite indexes on new tables", () => {
  it("reports full-text indexes instead of throwing", () => {
    const oldAst = ast(`
namespace app:
  entity other:
    id: integer @pk
`);
    const newAst = ast(`
namespace app:
  entity users @index(body, fulltext: true):
    id: integer @pk
    body: text
  entity other:
    id: integer @pk
`);

    expect(() => diffSQLite(oldAst, newAst)).not.toThrow();

    const result = diffSQLite(oldAst, newAst);

    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "DIFF.UNSUPPORTED_INDEX"
    );
    expect(sql(result)).toContain('CREATE TABLE "users"');
    expect(sql(result)).not.toContain("users_body");
  });
});
