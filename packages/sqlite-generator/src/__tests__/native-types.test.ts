import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { SQLiteGenerator } from "../index";

const schema = `
namespace app:
  entity t:
    id: serial @pk
    name: text @db.VarChar(100)
    created_at: timestamp @db.Timestamptz(3)
`;

describe("SQLite native types", () => {
  it("ignores native type attributes and uses logical types", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new SQLiteGenerator().generateSQL(ast);

    expect(sql).toContain(`"name" TEXT`);
    expect(sql).toContain(`"created_at" TEXT`);
  });
});
