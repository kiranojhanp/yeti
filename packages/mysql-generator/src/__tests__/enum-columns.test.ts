import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("MySQL enum columns", () => {
  it("applies field attributes, nullability, and notes to enum columns", () => {
    const sql = new MySQLGenerator().generateSQL(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    role: role! @default('member') @unique @note('Access level')

  enum role:
    member
    admin @map('ADMIN')
`)
    );

    expect(sql).toContain(
      "`role` ENUM('member', 'ADMIN') UNIQUE DEFAULT 'member' NOT NULL COMMENT 'Access level'"
    );
  });

  it("escapes single quotes in enum values and notes", () => {
    const generator = new MySQLGenerator();
    const input = {
      name: "app",
      entities: [
        {
          name: "t",
          fields: [
            {
              name: "status",
              type: "status",
              attributes: [{ name: "note", params: ["it's fine"] }],
            },
          ],
        },
      ],
      enums: [{ name: "status", values: ["it's", "ok"] }],
    };

    const sql = generator.generateSQL([input as never]);

    expect(sql).toContain("ENUM('it''s', 'ok')");
    expect(sql).toContain("COMMENT 'it''s fine'");
  });

  it("rejects enums with no values", () => {
    const generator = new MySQLGenerator();
    const input = {
      name: "app",
      entities: [
        {
          name: "t",
          fields: [{ name: "status", type: "empty", attributes: [] }],
        },
      ],
      enums: [{ name: "empty", values: [] }],
    };

    expect(() => generator.generateSQL([input as never])).toThrow(
      /must define at least one value/
    );
  });
});
