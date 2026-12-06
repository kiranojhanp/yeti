import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti/parse";
import { MySQLGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new MySQLGenerator().generateSQL(ast);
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
`);

    expect(output).toContain(
      "CHECK (CHAR_LENGTH(`name`) >= 2 AND CHAR_LENGTH(`name`) <= 10)"
    );
    expect(output).toContain("CHECK (POSITION('@' IN `handle`) = 1)");
    expect(output).toContain("CHECK (`email` REGEXP '^[^@]+@[^@]+[.][^@]+$')");
    expect(output).toContain("CHECK (`code` REGEXP '^[a-z]+$')");
  });
});
