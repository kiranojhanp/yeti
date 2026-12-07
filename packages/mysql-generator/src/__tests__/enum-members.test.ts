import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

const schema = `
namespace app:
  entity users:
    id: serial @pk
    role: role!

  enum role:
    member
    admin @map('ADMIN') @note('Full access')
`;

describe("MySQL enum member mapping", () => {
  it("uses the physical value in the inline ENUM", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MySQLGenerator().generateSQL(ast);

    expect(sql).toContain("ENUM('member', 'ADMIN')");
  });
});
