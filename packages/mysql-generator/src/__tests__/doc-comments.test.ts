import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

const schema = `
/// Application users.
entity users:
  id: serial @pk
  /// Login email.
  email: varchar
  /// Display name.
  name: text @note('Explicit name note')
`;

describe("MySQL doc comments", () => {
  it("emits comments for doc comments and prefers @note", () => {
    const { ast, errors } = new YetiParser(`namespace app:\n${schema}`).parse();
    expect(errors).toEqual([]);

    const sql = new MySQLGenerator().generateSQL(ast);

    expect(sql).toContain("COMMENT = 'Application users.'");
    expect(sql).toContain("COMMENT 'Login email.'");
    expect(sql).toContain("COMMENT 'Explicit name note'");
  });
});
