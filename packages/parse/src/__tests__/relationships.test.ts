import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { resolveRelationships } from "../relationships";
import type { RelationshipProperty } from "../relationships";
import type { YetiError } from "../types";

function resolve(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return resolveRelationships(ast);
}

function properties(
  result: ReturnType<typeof resolveRelationships>,
  entity: string,
  namespace = "app"
): RelationshipProperty[] {
  return result.relationships
    .flatMap((relationship) => relationship.properties)
    .filter(
      (property) =>
        property.entity === entity && property.namespace === namespace
    );
}

function hasCode(errors: YetiError[], code: string): boolean {
  return errors.some((error) => error.code === code);
}

describe("resolveRelationships", () => {
  test("infers forward and inverse properties from a ref", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id
`);

    expect(result.errors).toEqual([]);
    expect(properties(result, "posts")).toContainEqual({
      namespace: "app",
      entity: "posts",
      name: "author",
      targetNamespace: "app",
      targetEntity: "users",
      array: false,
      origin: "ref",
    });
    expect(properties(result, "users")).toContainEqual({
      namespace: "app",
      entity: "users",
      name: "posts",
      targetNamespace: "app",
      targetEntity: "posts",
      array: true,
      origin: "ref",
    });
  });

  test("honors as and inverse overrides", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id [as: writer, inverse: written_posts]
`);

    expect(
      properties(result, "posts").map((property) => property.name)
    ).toEqual(["writer"]);
    expect(
      properties(result, "users").map((property) => property.name)
    ).toEqual(["written_posts"]);
  });

  test("infers one-to-one properties from the - operator", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer!
  ref users.id - profiles.user_id
`);

    expect(properties(result, "profiles")).toContainEqual(
      expect.objectContaining({ name: "user", array: false })
    );
    expect(properties(result, "users")).toContainEqual(
      expect.objectContaining({ name: "profile", array: false })
    );
  });

  test("infers array properties for many-to-many refs", () => {
    const result = resolve(`
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  ref posts.id <> tags.id
`);

    expect(properties(result, "posts")).toContainEqual(
      expect.objectContaining({ name: "tags", array: true })
    );
    expect(properties(result, "tags")).toContainEqual(
      expect.objectContaining({ name: "posts", array: true })
    );
  });

  test("infers names for composite endpoints", () => {
    const result = resolve(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
  ref order_items.(order_id, region) > orders.(id, region)
`);

    expect(properties(result, "order_items")).toContainEqual(
      expect.objectContaining({ name: "order", array: false })
    );
    expect(properties(result, "orders")).toContainEqual(
      expect.objectContaining({ name: "order_items", array: true })
    );
  });

  test("resolves cross-namespace refs", () => {
    const result = resolve(`
namespace auth:
  entity users:
    id: serial @pk
namespace app:
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > auth.users.id
`);

    expect(properties(result, "posts")).toContainEqual(
      expect.objectContaining({
        name: "author",
        targetNamespace: "auth",
        targetEntity: "users",
      })
    );
    expect(properties(result, "users", "auth")).toContainEqual(
      expect.objectContaining({
        name: "posts",
        targetNamespace: "app",
        targetEntity: "posts",
        array: true,
      })
    );
  });

  test("handles self-references with explicit names", () => {
    const result = resolve(`
namespace app:
  entity employees:
    id: serial @pk
    manager_id: integer
  ref employees.manager_id > employees.id [as: manager, inverse: reports]
`);

    expect(
      properties(result, "employees").map((property) => property.name)
    ).toEqual(["manager", "reports"]);
    expect(
      properties(result, "employees").find(
        (property) => property.name === "reports"
      )?.array
    ).toBe(true);
  });

  test("omits a self-reference inverse without inverse:", () => {
    const result = resolve(`
namespace app:
  entity employees:
    id: serial @pk
    manager_id: integer
  ref employees.manager_id > employees.id [as: manager]
`);

    expect(
      properties(result, "employees").map((property) => property.name)
    ).toEqual(["manager"]);
    expect(hasCode(result.errors, "VALIDATE.SELF_REF_INVERSE_MISSING")).toBe(
      true
    );
  });

  test("reports a collision with a scalar field", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: text
  ref posts.author_id > users.id
`);

    expect(hasCode(result.errors, "VALIDATE.RELATION_PROPERTY_COLLISION")).toBe(
      true
    );
    expect(
      properties(result, "posts").some(
        (property) => property.name === "author" && property.origin === "ref"
      )
    ).toBe(false);
  });

  test("reports colliding inverse names without numeric suffixes", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    editor_id: integer
  ref posts.author_id > users.id
  ref posts.editor_id > users.id
`);

    expect(hasCode(result.errors, "VALIDATE.RELATION_PROPERTY_COLLISION")).toBe(
      true
    );
    expect(
      properties(result, "users").map((property) => property.name)
    ).not.toContain("posts_2");
  });

  test("reports invalid override names", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id [as: "author-name"]
`);

    expect(
      hasCode(result.errors, "VALIDATE.INVALID_RELATION_PROPERTY_NAME")
    ).toBe(true);
  });

  test("wraps legacy relation fields as relation-field origin", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: users
`);

    const legacy = result.relationships.find(
      (relationship) => relationship.origin === "relation-field"
    );

    expect(legacy).toBeDefined();
    expect(legacy?.properties).toContainEqual(
      expect.objectContaining({
        entity: "posts",
        name: "author",
        targetEntity: "users",
        origin: "relation-field",
      })
    );
  });

  test("infers an inverse for same-named entities in different namespaces", () => {
    const result = resolve(`
namespace auth:
  entity users:
    id: serial @pk
namespace app:
  entity users:
    id: serial @pk
    author_id: integer!
  ref users.author_id > auth.users.id
`);

    expect(properties(result, "users", "app")).toContainEqual(
      expect.objectContaining({ name: "author", array: false })
    );
    expect(properties(result, "users", "auth")).toContainEqual(
      expect.objectContaining({
        name: "users",
        targetNamespace: "app",
        array: true,
      })
    );
  });

  test("warns and omits the inverse for self many-to-many refs", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  ref users.id <> users.id
`);

    expect(properties(result, "users")).toHaveLength(1);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: "VALIDATE.SELF_REF_INVERSE_MISSING",
        severity: "warning",
      })
    );
  });

  test("keeps explicit self many-to-many properties", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  ref users.id <> users.id [as: follows, inverse: followers]
`);

    expect(
      properties(result, "users").map((property) => property.name)
    ).toEqual(["follows", "followers"]);
    expect(result.errors).toEqual([]);
  });

  test("resolves logical refs without a foreign key", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts.author ~> users [inverse: posts]
`);

    expect(result.errors).toEqual([]);
    expect(properties(result, "posts")).toContainEqual(
      expect.objectContaining({
        name: "author",
        targetEntity: "users",
        array: false,
        origin: "ref",
      })
    );
    expect(properties(result, "users")).toContainEqual(
      expect.objectContaining({
        name: "posts",
        targetEntity: "posts",
        array: true,
        origin: "ref",
      })
    );
    expect(result.relationships[0]?.logical).toBe(true);
  });

  test("mirrors the FK side for the < operator", () => {
    const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref users.id < posts.author_id
`);

    expect(properties(result, "posts")).toContainEqual(
      expect.objectContaining({ name: "author", array: false })
    );
    expect(properties(result, "users")).toContainEqual(
      expect.objectContaining({ name: "posts", array: true })
    );
  });
});
