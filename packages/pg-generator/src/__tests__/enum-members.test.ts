import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

const schema = `
namespace app:
  entity users:
    id: serial @pk
    role: role!

  enum role:
    member
    admin @map('ADMIN') @note('Full access')
`;

describe("PostgreSQL enum member mapping", () => {
  it("uses the physical value in CREATE TYPE", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain(
      `CREATE TYPE "app"."role" AS ENUM ('member', 'ADMIN');`
    );
  });
});
