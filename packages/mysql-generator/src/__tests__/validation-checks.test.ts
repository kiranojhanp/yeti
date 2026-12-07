import { describe, it, expect } from "vitest";
import { IPV4_PATTERN, WHITESPACE_PATTERN, YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new MySQLGenerator().generateSQL(ast);
}

function sqlLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "''");
}

describe("validation checks", () => {
  it("emits MySQL checks", () => {
    const output = sql(`
namespace app:
  entity users:
    id: int @pk
    name: text @length(2, 10)
    handle: text @startsWith('@')
    email: text @email
    code: text @regex('^[a-z]+$')
    age: integer @min(0) @max(120)
    status: text @in('a', 'b')
    lowerCode: text @lowercase
    ip: text @ipv4
    bio: text @notBlank
`);

    expect(output).toContain(
      "CHECK (CHAR_LENGTH(`name`) >= 2 AND CHAR_LENGTH(`name`) <= 10)"
    );
    expect(output).toContain("CHECK (POSITION('@' IN `handle`) = 1)");
    expect(output).toContain("CHECK (`email` REGEXP '^[^@]+@[^@]+[.][^@]+$')");
    expect(output).toContain("CHECK (`code` REGEXP '^[a-z]+$')");
    expect(output).toContain(
      `CHECK (\`ip\` REGEXP '${sqlLiteral(IPV4_PATTERN)}')`
    );
    expect(output).toContain(
      `CHECK (NOT (\`bio\` REGEXP '^${sqlLiteral(WHITESPACE_PATTERN)}*$'))`
    );
  });
});
