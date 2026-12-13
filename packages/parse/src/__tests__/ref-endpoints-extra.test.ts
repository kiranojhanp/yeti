import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import {
  buildRefIndex,
  isRefEndpoint,
  resolveRefEndpoint,
} from "../ref-endpoints";

describe("ref endpoint helpers", () => {
  test("recognizes only well-formed endpoints", () => {
    expect(isRefEndpoint(undefined)).toBe(false);
    expect(isRefEndpoint(null)).toBe(false);
    expect(isRefEndpoint("users")).toBe(false);
    expect(isRefEndpoint({ table: "", columns: ["id"] })).toBe(false);
    expect(isRefEndpoint({ table: "users", columns: [] })).toBe(false);
    expect(isRefEndpoint({ table: "users", columns: [""] })).toBe(false);
    expect(isRefEndpoint({ table: "users", columns: ["id"] })).toBe(true);
  });

  test("keeps the first entity when a namespace repeats a name", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    first: integer
  entity users:
    second: integer
`).parse();
    expect(errors).toEqual([]);

    const index = buildRefIndex(ast);
    const entity = index.entities.get("app")!.get("users")!;

    expect(entity.fields.map((field) => field.name)).toEqual(["first"]);
  });

  test("reports an unknown namespace when resolving an endpoint", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: integer
`).parse();
    const index = buildRefIndex(ast);
    const errors: Parameters<typeof resolveRefEndpoint>[3] = [];

    const resolved = resolveRefEndpoint(
      { namespace: "missing", table: "users", columns: ["id"] },
      ast[0]!,
      index,
      errors
    );

    expect(resolved).toBeUndefined();
    expect(errors).toContainEqual(
      expect.objectContaining({
        code: "VALIDATE.UNKNOWN_REF_NAMESPACE",
        message: 'Ref endpoint references unknown namespace "missing"',
      })
    );
  });
});
