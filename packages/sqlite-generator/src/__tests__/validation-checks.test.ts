import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti/parse";
import { SQLiteGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new SQLiteGenerator().generateSQL(ast);
}

describe("validation checks", () => {
  it("emits SQLite checks and skips regex-only validators", () => {
    const output = sql(`
namespace app:
  entity users:
    id: integer @pk
    name: text @length(2, 10)
    handle: text @startsWith('@')
    email: text @email
`);

    expect(output).toContain(
      'CHECK (LENGTH("name") >= 2 AND LENGTH("name") <= 10)'
    );
    expect(output).toContain("CHECK (INSTR(\"handle\", '@') = 1)");
    expect(output).not.toContain('"email" ~');
    expect(output).not.toContain("REGEXP");
  });
});
