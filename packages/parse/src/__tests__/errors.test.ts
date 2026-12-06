import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

function parse(input: string) {
  return new YetiParser(input).parse();
}

describe("error reporting", () => {
  test("malformed attributes do not throw", () => {
    const input = `namespace app:\n  entity t:\n    x: integer @@@`;

    expect(() => parse(input)).not.toThrow();

    const { errors } = parse(input);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.code === "PARSE.SYNTAX_ERROR")).toBe(true);
    expect(
      errors.find((e) => e.code === "PARSE.SYNTAX_ERROR")?.loc
    ).toBeDefined();
  });

  test("lexer errors carry line/column locations", () => {
    const { errors } = parse(`namespace app:\n  entity t:\n    x: ;;;`);
    const lexError = errors.find((e) => e.code === "PARSE.LEXER_ERROR");

    expect(lexError).toBeDefined();
    expect(lexError?.loc).toMatchObject({
      startLine: 3,
      startColumn: 8,
      endLine: 3,
    });
  });

  test("missing colon reports a located syntax error", () => {
    const { errors } = parse(`namespace app\n  entity t:\n    x: integer`);
    const syntaxError = errors.find((e) => e.code === "PARSE.SYNTAX_ERROR");

    expect(syntaxError).toBeDefined();
    expect(syntaxError?.loc).toBeDefined();
  });

  test("unterminated strings report a lexer error", () => {
    const { errors } = parse(
      `namespace app:\n  entity t:\n    x: text @default('abc)`
    );

    expect(
      errors.some((e) => e.code === "PARSE.LEXER_ERROR" && e.loc)
    ).toBe(true);
  });
});
