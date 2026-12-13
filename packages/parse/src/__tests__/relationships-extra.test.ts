import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { resolveRelationships } from "../relationships";
import type { Namespace, YetiError } from "../types";

function resolve(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return resolveRelationships(ast);
}

function hasCode(errors: YetiError[], code: string): boolean {
  return errors.some((error) => error.code === code);
}

describe("resolveRelationships edge cases", () => {
  test("accepts a namespace without a refs array", () => {
    const namespace: Namespace = { name: "app", entities: [], enums: [] };

    expect(resolveRelationships([namespace])).toEqual({
      relationships: [],
      errors: [],
    });
  });

  test("reports a logical ref without a property column", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts ~> users
`);

    expect(hasCode(result.errors, "VALIDATE.INCOMPLETE_REF")).toBe(true);
  });

  test("reports a logical ref to an unknown entity", () => {
    const result = resolve(`
namespace app:
  entity posts:
    id: serial @pk
  ref posts.author ~> ghosts [inverse: posts]
`);

    expect(hasCode(result.errors, "VALIDATE.UNKNOWN_REF_TABLE")).toBe(true);
  });

  test("emits a logical ref without an inverse", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts.author ~> users
`);

    expect(result.errors).toEqual([]);
    expect(result.relationships).toHaveLength(1);
    expect(result.relationships[0]).toMatchObject({ logical: true });
    expect(
      result.relationships[0]!.properties.map((property) => property.name)
    ).toEqual(["author"]);
  });

  test("skips a logical relationship when the property name collides", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author: text
  ref posts.author ~> users
`);

    expect(
      hasCode(result.errors, "VALIDATE.RELATION_PROPERTY_COLLISION")
    ).toBe(true);
    expect(result.relationships).toEqual([]);
  });

  test("reports refs with a missing left or right endpoint", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref LeftBad: posts > users
  ref RightBad: posts.id > users
`);

    expect(
      result.errors.filter(
        (error) => error.code === "VALIDATE.INCOMPLETE_REF"
      )
    ).toHaveLength(2);
  });

  test("reports mismatched source and target column counts", () => {
    const result = resolve(`
namespace app:
  entity orders:
    a: integer!
    b: integer!
  entity items:
    a: integer!
    b: integer!
  ref items.(a, b) > orders.(a)
`);

    expect(
      hasCode(result.errors, "VALIDATE.REF_COLUMN_COUNT_MISMATCH")
    ).toBe(true);
  });

  test("requires an explicit forward name when none can be inferred", () => {
    const result = resolve(`
namespace app:
  entity s:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts.id > s.id
`);

    expect(hasCode(result.errors, "VALIDATE.RELATION_NAME_REQUIRED")).toBe(true);
    const s = result.relationships.flatMap(
      (relationship) => relationship.properties
    );
    expect(s).toContainEqual(
      expect.objectContaining({ entity: "s", name: "posts", array: true })
    );
  });

  test("carries explicit relation field columns into the relationship", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: users @relation(from: author_id, references: id)
`);
    const legacy = result.relationships.find(
      (relationship) => relationship.origin === "relation-field"
    );

    expect(legacy).toMatchObject({
      source: { namespace: "app", entity: "posts", columns: ["author_id"] },
      target: { namespace: "app", entity: "users", columns: ["id"] },
    });
  });

  test.each([
    ["categories", "category"],
    ["statuses", "status"],
    ["person", "person"],
  ])("singularizes %s to %s for the forward name", (target, expected) => {
    const result = resolve(`
namespace app:
  entity posts:
    id: serial @pk
  entity ${target}:
    id: serial @pk
  ref posts.id > ${target}.id
`);

    const postsProperties = result.relationships
      .flatMap((relationship) => relationship.properties)
      .filter((property) => property.entity === "posts");

    expect(postsProperties.map((property) => property.name)).toEqual([expected]);
  });

  test("falls back to the target name when a column strips to nothing", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    _id: integer!
  ref posts._id > users.id
`);

    const postsProperties = result.relationships
      .flatMap((relationship) => relationship.properties)
      .filter((property) => property.entity === "posts");

    expect(postsProperties.map((property) => property.name)).toEqual(["user"]);
  });
});
