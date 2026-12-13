import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import {
  collectAliases,
  collectCompositeTypes,
  resolveTypeAliases,
} from "../type-resolution";
import type { Namespace } from "../types";

describe("type resolution helpers", () => {
  test("returns a namespace without aliases unchanged", () => {
    const { ast } = new YetiParser(`
namespace app:
  type address:
    street: text!
  entity users:
    id: serial @pk
`).parse();

    const result = resolveTypeAliases(ast);

    expect(result.errors).toEqual([]);
    expect(result.ast[0]).toBe(ast[0]);
  });

  test("collects aliases and composite types case-insensitively", () => {
    const { ast } = new YetiParser(`
namespace app:
  type Email = varchar(255)
  type Point:
    x: integer!
    y: integer!
`).parse();
    const namespace = ast[0]!;

    expect([...collectAliases(namespace).keys()]).toEqual(["email"]);
    expect([...collectCompositeTypes(namespace).keys()]).toEqual(["point"]);
    expect(collectCompositeTypes(namespace).get("point")!.fields).toHaveLength(2);
  });

  test("handles namespaces without type declarations", () => {
    const namespace: Namespace = { name: "app", entities: [], enums: [] };

    expect(collectAliases(namespace)).toEqual(new Map());
    expect(collectCompositeTypes(namespace)).toEqual(new Map());
  });

  test("resolves aliases in view fields", () => {
    const { ast } = new YetiParser(`
namespace app:
  type email = varchar(255)
  view active_users:
    email: email!
`).parse();

    const result = resolveTypeAliases(ast);
    const field = result.ast[0]!.views![0]!.fields[0]!;

    expect(field).toMatchObject({ type: "varchar", typeArgs: ["255"] });
  });

  test("reports alias cycles in a hand-built AST", () => {
    const namespace: Namespace = {
      name: "app",
      entities: [],
      enums: [],
      types: [
        { kind: "alias", name: "a", type: "b" },
        { kind: "alias", name: "b", type: "a" },
      ],
    };

    const result = resolveTypeAliases([namespace]);

    expect(result.errors).toContainEqual(
      expect.objectContaining({ code: "VALIDATE.TYPE_ALIAS_CYCLE" })
    );
  });
});
