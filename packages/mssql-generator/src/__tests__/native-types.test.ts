import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

const schema = `
namespace app:
  entity t:
    id: serial @pk
    name: text @db.NVarChar(100)
    created_at: timestamp @db.DateTime2
    payload: text @db.Timestamptz(3)
`;

describe("SQL Server native types", () => {
  it("uses SQL Server native types and ignores others", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MSSQLGenerator().generateSQL(ast);

    expect(sql).toContain("[name] NVARCHAR(100)");
    expect(sql).toContain("[created_at] DATETIME2");
    expect(sql).toContain("[payload] NVARCHAR(MAX)");
  });
});
