import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

function parse(source: string) {
  return new YetiParser(source).parse();
}

function parseField(body: string) {
  const { ast, errors } = parse(`namespace app:\n  entity t:\n    ${body}`);
  return { field: ast[0]?.entities[0]?.fields[0], errors };
}

describe("parser syntax extras", () => {
  test("parses an empty file", () => {
    expect(parse("")).toEqual({ ast: [], errors: [] });
  });

  test("decodes carriage return and null escapes", () => {
    expect(
      parseField("x: text @default('a\\rb')").field?.attributes[0]?.params
    ).toEqual(["a\rb"]);
    expect(
      parseField("x: text @default('a\\0b')").field?.attributes[0]?.params
    ).toEqual(["a\0b"]);
  });

  test("normalizes CRLF multiline strings", () => {
    const { ast, errors } = parse(
      "namespace app:\n  view v:\n    sql('''\r\nSELECT 1\r\n''')"
    );

    expect(errors).toEqual([]);
    expect(ast[0]?.views?.[0]?.sql).toBe("SELECT 1");
  });

  test("keeps a multiline string that starts on the opening line", () => {
    const { ast, errors } = parse(
      "namespace app:\n  view v:\n    sql('''SELECT 1''')"
    );

    expect(errors).toEqual([]);
    expect(ast[0]?.views?.[0]?.sql).toBe("SELECT 1");
  });

  test("trims a trailing newline inside a multiline string", () => {
    const { ast, errors } = parse(
      "namespace app:\n  view v:\n    sql('''\nSELECT 1\n''')"
    );

    expect(errors).toEqual([]);
    expect(ast[0]?.views?.[0]?.sql).toBe("SELECT 1");
  });

  test("normalizes an empty multiline string", () => {
    const { field, errors } = parseField("x: text @note('''\n\n''')");

    expect(errors).toEqual([]);
    expect(field?.attributes[0]?.params).toEqual([""]);
  });

  test("parses an empty composite type", () => {
    const { ast, errors } = parse("namespace app:\n  type empty:");

    expect(errors).toEqual([]);
    expect(ast[0]?.types?.[0]).toMatchObject({
      kind: "composite",
      name: "empty",
      fields: [],
    });
  });

  test("parses identifier type arguments", () => {
    const { field, errors } = parseField("x: custom(locale)");

    expect(errors).toEqual([]);
    expect(field?.typeArgs).toEqual(["locale"]);
  });

  test("parses true and false as attribute names", () => {
    const { field, errors } = parseField("x: int @true @false");

    expect(errors).toEqual([]);
    expect(field?.attributes.map((attribute) => attribute.name)).toEqual([
      "true",
      "false",
    ]);
  });

  test("parses boolean and null option values", () => {
    const { field, errors } = parseField(
      "x: int @opt(a: true, b: false, c: null)"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0]?.params).toEqual([
      "a: true",
      "b: false",
      "c: null",
    ]);
    expect(field?.attributes[0]?.paramKinds).toEqual([
      "keyValue",
      "keyValue",
      "keyValue",
    ]);
  });

  test("parses a bare false parameter", () => {
    const { field, errors } = parseField("x: int @flag(false)");

    expect(errors).toEqual([]);
    expect(field?.attributes[0]?.params).toEqual(["false"]);
    expect(field?.attributes[0]?.paramKinds).toEqual(["boolean"]);
  });

  test("parses a namespaced reference with a tuple tail", () => {
    const { field, errors } = parseField(
      "a: integer @fk(> auth.users.(id, region))"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0]?.params).toEqual([
      "> auth.users.(id, region)",
    ]);
  });

  test("parses an empty refs block", () => {
    const { ast, errors } = parse(`
namespace app:
  refs:
  entity users:
    id: serial @pk
`);

    expect(errors).toEqual([]);
    expect(ast[0]?.refs).toEqual([]);
    expect(ast[0]?.entities[0]?.name).toBe("users");
  });

  test("recovers from a malformed type declaration", () => {
    const { ast, errors } = parse("namespace app:\n  type\n");

    expect(errors.some((error) => error.code === "PARSE.SYNTAX_ERROR")).toBe(
      true
    );
    expect(ast[0]?.types?.[0]).toMatchObject({
      kind: "alias",
      name: "",
      type: "",
    });
  });

  test("parses an entity body attribute before any field", () => {
    const { ast, errors } = parse(`
namespace app:
  entity bookings:
    @check('total >= 0')
    id: integer
`);

    expect(errors).toEqual([]);
    const entity = ast[0]?.entities[0];
    expect(entity?.bodyAttributes).toHaveLength(1);
    expect(entity?.bodyAttributes?.[0]).toMatchObject({
      name: "check",
      params: ["total >= 0"],
    });
    expect(entity?.fields.map((field) => field.name)).toEqual(["id"]);
  });

  test("parses the logical one-to-many and one-to-one operators", () => {
    const { ast, errors } = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts.author ~< users [inverse: posts]
  ref posts.editor ~- users [inverse: edits]
`);

    expect(errors).toEqual([]);
    expect(ast[0]?.refs?.map((ref) => ref.operator)).toEqual(["~<", "~-"]);
  });
});
