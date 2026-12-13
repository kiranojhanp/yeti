import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { expandPartials } from "../partials";
import type { Namespace } from "../types";

function parse(source: string): Namespace[] {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return ast;
}

describe("expandPartials edge cases", () => {
  test("returns a namespace without partials unchanged", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
`);

    const result = expandPartials(ast);

    expect(result.errors).toEqual([]);
    expect(result.ast[0]).toBe(ast[0]);
  });

  test("keeps entities that do not include a partial", () => {
    const ast = parse(`
namespace app:
  partial timestamps:
    created_at: timestamp!
  entity users:
    id: serial @pk
`);
    const originalEntity = ast[0]!.entities[0]!;

    const result = expandPartials(ast);

    expect(result.errors).toEqual([]);
    expect(result.ast[0]!.entities[0]).toBe(originalEntity);
    expect(result.ast[0]!.entities[0]!.fields.map((field) => field.name)).toEqual(
      ["id"]
    );
  });

  test("resolves includes on an AST without a partials key", () => {
    const namespace: Namespace = {
      name: "app",
      enums: [],
      entities: [
        {
          name: "users",
          fields: [],
          includes: [{ name: "missing" }],
        },
      ],
    };

    const result = expandPartials([namespace]);

    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: "VALIDATE.UNKNOWN_PARTIAL",
        message: 'Unknown partial "missing" in namespace "app"',
      })
    );
  });

  test("orders fields before includes for ASTs without locations", () => {
    const namespace: Namespace = {
      name: "app",
      enums: [],
      partials: [
        {
          name: "timestamps",
          fields: [{ name: "created_at", type: "timestamp", attributes: [] }],
        },
        {
          name: "audited",
          fields: [{ name: "updated_by", type: "integer", attributes: [] }],
        },
      ],
      entities: [
        {
          name: "users",
          fields: [
            { name: "id", type: "serial", attributes: [] },
            { name: "email", type: "text", attributes: [] },
          ],
          includes: [{ name: "timestamps" }, { name: "audited" }],
        },
      ],
    };

    const result = expandPartials([namespace]);

    expect(result.errors).toEqual([]);
    expect(
      result.ast[0]!.entities[0]!.fields.map((field) => field.name)
    ).toEqual(["id", "email", "created_at", "updated_by"]);
  });

  test("merges a field and include written on the same line", () => {
    const ast = parse(`
namespace app:
  partial timestamps:
    created_at: timestamp!
  entity users: id: serial @pk ~timestamps
`);

    const result = expandPartials(ast);

    expect(result.errors).toEqual([]);
    expect(
      result.ast[0]!.entities[0]!.fields.map((field) => field.name)
    ).toEqual(["id", "created_at"]);
  });

  test("uses the partial location when a cycle include has none", () => {
    const loc = { startLine: 2, endLine: 2, startColumn: 3, endColumn: 18 };
    const namespace: Namespace = {
      name: "app",
      enums: [],
      entities: [],
      partials: [
        {
          name: "a",
          fields: [],
          includes: [{ name: "a" }],
          loc,
        },
      ],
    };

    const result = expandPartials([namespace]);

    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: "VALIDATE.PARTIAL_CYCLE",
        loc,
      })
    );
  });
});
