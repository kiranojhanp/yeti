import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

const schema = `
namespace app:
  entity t:
    id: serial @pk
    name: text @db.VarChar(100)
    count: integer @db.UnsignedInt
    created_at: timestamp @db.Timestamptz(3)
`;

describe("MySQL native types", () => {
  it("uses MySQL native types and ignores others", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MySQLGenerator().generateSQL(ast);

    expect(sql).toContain("`name` VARCHAR(100)");
    expect(sql).toContain("`count` INT UNSIGNED");
    expect(sql).toContain("`created_at` DATETIME");
  });
});
