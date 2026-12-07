import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

const schema = `
namespace app:
  entity users:
    id: integer! @pk @default(autoincrement())
    token: uuid! @default(dbgenerated('gen_random_uuid()'))
    slug: text! @default(cuid())
    updated_at: timestamp! @updated_at
`;

describe("SQL Server lifecycle defaults", () => {
  it("maps autoincrement and dbgenerated, and drops application defaults", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MSSQLGenerator().generateSQL(ast);

    expect(sql).toContain("[id] INT IDENTITY(1,1) PRIMARY KEY");
    expect(sql).toContain("[token] UNIQUEIDENTIFIER DEFAULT gen_random_uuid()");
    expect(sql).toContain("[slug] NVARCHAR(MAX) NOT NULL");
    expect(sql).not.toContain("DEFAULT cuid()");
  });
});
