import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

const schema = `
namespace app:
  entity users:
    id: integer! @pk @default(autoincrement())
    token: uuid! @default(dbgenerated('gen_random_uuid()'))
    slug: text! @default(cuid())
    updated_at: timestamp! @updated_at
`;

describe("MySQL lifecycle defaults", () => {
  it("maps autoincrement and dbgenerated, and drops application defaults", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MySQLGenerator().generateSQL(ast);

    expect(sql).toContain("`id` INT AUTO_INCREMENT PRIMARY KEY");
    expect(sql).toContain("`token` CHAR(36) DEFAULT gen_random_uuid()");
    expect(sql).toContain("`slug` TEXT NOT NULL");
    expect(sql).not.toContain("DEFAULT cuid()");
  });
});
