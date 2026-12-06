import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

function parseField(body: string) {
  const input = `namespace app:\n  entity t:\n    ${body}`;
  const { ast, errors } = new YetiParser(input).parse();
  return { field: ast[0]?.entities[0]?.fields[0], errors };
}

describe("numeric and null literals", () => {
  test.each(["0", "42", "3.14", "-1", "+2", "1e9", "1.5e-3"])(
    "parses @default(%s)",
    (value) => {
      const { field, errors } = parseField(`x: integer @default(${value})`);

      expect(errors).toEqual([]);
      expect(field?.attributes[0]).toMatchObject({
        name: "default",
        params: [value],
      });
    }
  );

  test("parses @default(null)", () => {
    const { field, errors } = parseField("x: text @default(null)");

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual(["null"]);
  });
});

describe("string literal escapes", () => {
  test("decodes escaped quotes", () => {
    const { field, errors } = parseField("x: text @default('it\\'s')");

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual(["it's"]);
  });

  test("decodes escaped newlines, tabs, and backslashes", () => {
    const { field } = parseField("x: text @default('a\\nb\\tc\\\\d')");

    expect(field?.attributes[0].params).toEqual(["a\nb\tc\\d"]);
  });

  test("decodes unicode escapes", () => {
    const { field } = parseField("x: text @default('\\u0041')");

    expect(field?.attributes[0].params).toEqual(["A"]);
  });
});

describe("URL defaults", () => {
  test("keeps a URL with path/query as a single parameter", () => {
    const { field, errors } = parseField(
      "url: text @default(https://example.com/a/b?x=1#frag)"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual([
      "https://example.com/a/b?x=1#frag",
    ]);
  });

  test("does not create phantom fields", () => {
    const input = `namespace app:\n  entity t:\n    url: text @default(https://example.com/a/b)`;
    const { ast, errors } = new YetiParser(input).parse();

    expect(errors).toEqual([]);
    expect(ast[0]?.entities[0]?.fields).toHaveLength(1);
  });

  test("still parses plain URLs", () => {
    const { field, errors } = parseField(
      "url: text @default(https://example.com)"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual(["https://example.com"]);
  });
});

describe("quoted identifiers", () => {
  test("supports field names with spaces", () => {
    const { field, errors } = parseField(`"user name": varchar`);

    expect(errors).toEqual([]);
    expect(field?.name).toBe("user name");
    expect(field?.type).toBe("varchar");
  });

  test("supports exact keyword field names", () => {
    const { field, errors } = parseField(`"true": boolean`);

    expect(errors).toEqual([]);
    expect(field?.name).toBe("true");
  });

  test("unescapes doubled quotes in quoted identifiers", () => {
    const { field } = parseField(`"a""b": text`);

    expect(field?.name).toBe('a"b');
  });

  test("supports quoted namespace and entity names", () => {
    const input = `namespace "my schema":\n  entity "user data":\n    id: integer`;
    const { ast, errors } = new YetiParser(input).parse();

    expect(errors).toEqual([]);
    expect(ast[0]?.name).toBe("my schema");
    expect(ast[0]?.entities[0]?.name).toBe("user data");
  });
});

describe("keyword-prefixed identifiers", () => {
  test("namespace and entity names may start with keywords", () => {
    const input = `namespace namespacefoo:\n  entity entityx:\n    id: integer`;
    const { ast, errors } = new YetiParser(input).parse();

    expect(errors).toEqual([]);
    expect(ast[0]?.name).toBe("namespacefoo");
    expect(ast[0]?.entities[0]?.name).toBe("entityx");
  });

  test("field names may start with keywords", () => {
    const { field, errors } = parseField("trueValue: boolean");

    expect(errors).toEqual([]);
    expect(field?.name).toBe("trueValue");
  });
});
