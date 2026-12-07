import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

const schema = `
namespace app:
  entity users:
    id: serial @pk
    role: role!

  enum role:
    member
    admin @map('ADMIN') @note('Full access')
`;

describe("SQL Server enum member mapping", () => {
  it("uses the physical value in the CHECK constraint", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MSSQLGenerator().generateSQL(ast);

    expect(sql).toContain(`CHECK ([role] IN ('member', 'ADMIN'))`);
  });
});
