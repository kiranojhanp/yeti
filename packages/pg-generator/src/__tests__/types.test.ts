import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

const schema = `
namespace app:
  type email = varchar(255)

  type address:
    street: text!
    city: text!
    postal_code: varchar(16)

  entity users:
    id: serial @pk
    email: email!
    home: address
`;

describe("type aliases and composite types", () => {
  it("inlines simple aliases into column definitions", () => {
    const sql = new PostgresGenerator().generateSQL(ast(schema));

    expect(sql).toContain('"email" VARCHAR(255) NOT NULL');
    expect(sql).not.toContain('"email" EMAIL');
  });

  it("emits CREATE TYPE for composite types", () => {
    const sql = new PostgresGenerator().generateSQL(ast(schema));

    expect(sql).toContain('CREATE TYPE "app"."address" AS (');
    expect(sql).toContain('"street" TEXT');
    expect(sql).toContain('"postal_code" VARCHAR(16)');
    expect(sql).toContain('"home" "app"."address"');
    expect(sql.indexOf('CREATE TYPE "app"."address"')).toBeLessThan(
      sql.indexOf('CREATE TABLE "app"."users"')
    );
  });

  it("inlines aliases in columns", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  type slug = varchar(80)
  entity posts:
    id: serial @pk
    slug: slug!
`)
    );

    expect(sql).toContain('"slug" VARCHAR(80) NOT NULL');
  });
});
