import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresDialect } from "../dialect";
import { PostgresGenerator } from "../index";

describe("PostgreSQL default constraints", () => {
  const dialect = new PostgresDialect();

  it.each([
    ["null", "string", "DEFAULT 'null'"],
    ["42", "string", "DEFAULT '42'"],
    ["true", "string", "DEFAULT 'true'"],
    ["null", "null", "DEFAULT NULL"],
    ["42", "number", "DEFAULT 42"],
    ["true", "boolean", "DEFAULT true"],
    ["uuid()", "expression", "DEFAULT uuid()"],
    [
      "CURRENT_TIMESTAMP",
      "identifier",
      "DEFAULT CURRENT_TIMESTAMP",
    ],
  ])("honors param kind for %s (%s)", (value, kind, expected) => {
    expect(
      dialect.generateDefaultConstraint(value, kind as any)
    ).toBe(expected);
  });

  it.each([
    ["null", "DEFAULT NULL"],
    ["CURRENT_TIMESTAMP", "DEFAULT CURRENT_TIMESTAMP"],
    ["current_date", "DEFAULT CURRENT_DATE"],
    ["now()", "DEFAULT CURRENT_TIMESTAMP"],
    ["uuid()", "DEFAULT uuid()"],
    ["gen_random_uuid()", "DEFAULT gen_random_uuid()"],
    ["42", "DEFAULT 42"],
    ["-1", "DEFAULT -1"],
    ["3.14", "DEFAULT 3.14"],
    ["1e9", "DEFAULT 1e9"],
    ["true", "DEFAULT true"],
    ["false", "DEFAULT false"],
    ["hello", "DEFAULT 'hello'"],
    ["it's", "DEFAULT 'it''s'"],
    [
      "https://example.com/a/b?x=1",
      "DEFAULT 'https://example.com/a/b?x=1'",
    ],
  ])("maps %s", (input, expected) => {
    expect(dialect.generateDefaultConstraint(input)).toBe(expected);
  });

  it("keeps string defaults that look like keywords or numbers", () => {
    const input = `
namespace app:
  entity t:
    a: text @default('null')
    b: text @default('42')
    c: text @default('true')
`.trim();

    const { ast, errors } = new YetiParser(input).parse();
    expect(errors).toEqual([]);

    const sql = new PostgresGenerator().generateSQL(ast);
    expect(sql).toContain(`"a" TEXT DEFAULT 'null'`);
    expect(sql).toContain(`"b" TEXT DEFAULT '42'`);
    expect(sql).toContain(`"c" TEXT DEFAULT 'true'`);
  });

  it("generates defaults from parsed schemas end to end", () => {
    const input = `
namespace app:
  entity t:
    n: integer @default(42)
    u: uuid @default(uuid())
    x: text @default(null)
    s: text @default('it\\'s')
`.trim();

    const { ast, errors } = new YetiParser(input).parse();
    expect(errors).toEqual([]);

    const sql = new PostgresGenerator().generateSQL(ast);
    expect(sql).toContain('"n" INTEGER DEFAULT 42');
    expect(sql).toContain('"u" UUID DEFAULT uuid()');
    expect(sql).toContain('"x" TEXT DEFAULT NULL');
    expect(sql).toContain(`"s" TEXT DEFAULT 'it''s'`);
  });
});
