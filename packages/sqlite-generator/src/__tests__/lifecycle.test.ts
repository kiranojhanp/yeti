import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { SQLiteGenerator } from "../index";

const schema = `
namespace app:
  entity users:
    id: integer! @pk @default(autoincrement())
    token: uuid! @default(dbgenerated('gen_random_uuid()'))
    slug: text! @default(cuid())
    updated_at: timestamp! @updated_at
`;

describe("SQLite lifecycle defaults", () => {
  it("maps autoincrement and dbgenerated, and drops application defaults", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new SQLiteGenerator().generateSQL(ast);

    expect(sql).toContain(`"id" INTEGER PRIMARY KEY AUTOINCREMENT`);
    expect(sql).toContain(`"token" TEXT DEFAULT gen_random_uuid()`);
    expect(sql).toContain(`"slug" TEXT NOT NULL`);
    expect(sql).not.toContain("DEFAULT cuid()");
  });
});
