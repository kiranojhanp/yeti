import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

const schema = `
/// Application users.
entity users:
  id: serial @pk
  /// Login email.
  email: varchar
  /// Display name.
  name: text @note('Explicit name note')
`;

describe("SQL Server doc comments", () => {
  it("emits extended properties for doc comments and prefers @note", () => {
    const { ast, errors } = new YetiParser(`namespace app:\n${schema}`).parse();
    expect(errors).toEqual([]);

    const sql = new MSSQLGenerator().generateSQL(ast);

    expect(sql).toContain("Application users");
    expect(sql).toContain("Login email");
    expect(sql).toContain("Explicit name note");
  });
});
