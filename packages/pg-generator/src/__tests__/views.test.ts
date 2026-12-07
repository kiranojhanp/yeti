import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("views", () => {
  it("emits CREATE VIEW from a sql body", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text!

  view active_users:
    sql('SELECT id, email FROM app.users')
`)
    );

    expect(sql).toContain(
      'CREATE VIEW "app"."active_users" AS SELECT id, email FROM app.users;'
    );
    expect(sql.indexOf('CREATE TABLE "app"."users"')).toBeLessThan(
      sql.indexOf('CREATE VIEW "app"."active_users"')
    );
  });

  it("uses @map for the physical view name", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  view active_users @map('active_users_v'):
    sql('SELECT 1 AS id')
`)
    );

    expect(sql).toContain(
      'CREATE VIEW "app"."active_users_v" AS SELECT 1 AS id;'
    );
  });

  it("skips views without sql", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  view existing @map('existing'):
    id: integer!
`)
    );

    expect(sql).not.toContain("CREATE VIEW");
  });

  it("does not duplicate a trailing semicolon", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  view active_users:
    sql('SELECT 1 AS id;')
`)
    );

    expect(sql).toContain(
      'CREATE VIEW "app"."active_users" AS SELECT 1 AS id;'
    );
    expect(sql).not.toContain(";;");
  });
});
