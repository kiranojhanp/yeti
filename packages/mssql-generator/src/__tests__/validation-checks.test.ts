import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new MSSQLGenerator().generateSQL(ast);
}

describe("validation checks", () => {
  it("emits SQL Server checks and skips regex-only validators", () => {
    const output = sql(`
namespace app:
  entity users:
    id: int @pk
    name: text @length(2, 10)
    handle: text @startsWith('@')
    email: text @email
    age: int @min(0) @max(120)
    status: text @in('a', 'b')
    lowerCode: text @lowercase
    flag: boolean @in(true, false)
`);

    expect(output).toContain("CHECK (LEN([name]) >= 2 AND LEN([name]) <= 10)");
    expect(output).toContain("CHECK (CHARINDEX('@', [handle]) = 1)");
    expect(output).toContain("CHECK ([age] >= 0)");
    expect(output).toContain("CHECK ([status] IN ('a', 'b'))");
    expect(output).toContain("CHECK ([lowerCode] = LOWER([lowerCode]))");
    expect(output).not.toContain("REGEXP");
    expect(output).not.toContain("[email] ~");
  });
});
