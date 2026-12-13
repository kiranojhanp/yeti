import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { expandRefs } from "../refs";
import type { Namespace, YetiError } from "../types";

function parse(source: string): Namespace[] {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return ast;
}

function hasCode(errors: YetiError[], code: string): boolean {
  return errors.some((error) => error.code === code);
}

describe("expandRefs edge cases", () => {
  test("returns the input AST when there are no refs", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
`);

    const result = expandRefs(ast);

    expect(result.ast).toBe(ast);
    expect(result.errors).toEqual([]);
  });

  test("handles a namespace without a refs array", () => {
    const ast: Namespace[] = [{ name: "app", entities: [], enums: [] }];

    const result = expandRefs(ast);

    expect(result.ast).toBe(ast);
    expect(result.errors).toEqual([]);
  });

  test("expands an unnamed ref without duplicate-name diagnostics", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id
`);

    const result = expandRefs(ast);
    const field = result.ast[0]!.entities[1]!.fields[1]!;

    expect(result.errors).toEqual([]);
    expect(field.attributes).toEqual([
      { name: "fk", params: ["> users.id"] },
    ]);
  });

  test("only expands ref-origin relationships", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: users
  ref PostAuthor: posts.author_id > users.id
`);

    const result = expandRefs(ast);
    const posts = result.ast[0]!.entities[1]!;

    expect(posts.fields.find((field) => field.name === "author")!.attributes).toEqual(
      []
    );
    expect(
      posts.fields.find((field) => field.name === "author_id")!.attributes
    ).toEqual([{ name: "fk", params: ["> users.id"] }]);
  });

  test("reports duplicate ref names case-insensitively", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    editor_id: integer!
  ref Dup: posts.author_id > users.id
  ref dup: posts.editor_id > users.id
`);

    expect(hasCode(expandRefs(ast).errors, "VALIDATE.DUPLICATE_REF_NAME")).toBe(
      true
    );
  });

  test("drops relationship property errors that the resolver reports", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: text
  ref PostAuthor: posts.author_id > users.id
`);

    const result = expandRefs(ast);

    expect(
      hasCode(result.errors, "VALIDATE.RELATION_PROPERTY_COLLISION")
    ).toBe(false);
    expect(
      result.ast[0]!.entities[1]!.fields.find(
        (field) => field.name === "author_id"
      )!.attributes
    ).toEqual([{ name: "fk", params: ["> users.id"] }]);
  });

  test("skips FK creation when through: is set on a non-many-to-many ref", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id [through: post_tags]
`);

    const field = expandRefs(ast).ast[0]!.entities[1]!.fields[1]!;

    expect(field.attributes).toEqual([]);
  });

  test("leaves mismatched ref endpoints alone", () => {
    const ast = parse(`
namespace app:
  entity orders:
    a: integer!
    b: integer!
  entity items:
    a: integer!
    b: integer!
  ref Bad: items.(a, b) > orders.(a)
`);

    const result = expandRefs(ast);
    const items = result.ast[0]!.entities[1]!;

    expect(
      hasCode(result.errors, "VALIDATE.REF_COLUMN_COUNT_MISMATCH")
    ).toBe(true);
    expect(items.bodyAttributes ?? []).toEqual([]);
  });

  test("reports a ref whose target endpoint has no columns", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts.id > users
`);

    expect(hasCode(expandRefs(ast).errors, "VALIDATE.INCOMPLETE_REF")).toBe(
      true
    );
  });

  test("clones entities that omit attribute arrays", () => {
    const ast: Namespace[] = [
      {
        name: "empty",
        enums: [],
        entities: [
          {
            name: "users",
            fields: [
              {
                name: "id",
                type: "serial",
                attributes: [{ name: "pk", params: [] }],
              },
            ],
          },
        ],
      },
      {
        name: "app",
        enums: [],
        entities: [],
        refs: [
          {
            name: "UserRef",
            operator: ">",
            left: { namespace: "empty", table: "users", columns: ["id"] },
            right: { namespace: "empty", table: "users", columns: ["id"] },
          },
        ],
      },
    ];

    const result = expandRefs(ast);

    expect(result.errors).toEqual([]);
    const users = result.ast[0]!.entities[0]!;
    expect(users.attributes).toEqual([]);
    expect(users.bodyAttributes).toEqual([]);
    expect(
      users.fields[0]!.attributes.map((attribute) => attribute.name)
    ).toEqual(["pk", "fk"]);
  });

  test("maps serial primary key types in join columns", () => {
    const ast = parse(`
namespace app:
  entity a:
    id: bigserial @pk
  entity b:
    id: smallserial @pk
  entity c:
    id: text @pk
  ref AB: a.id <> b.id
  ref BC: b.id <> c.id
`);

    const result = expandRefs(ast);
    const aB = result.ast[0]!.entities.find((entity) => entity.name === "a_b");
    const bC = result.ast[0]!.entities.find((entity) => entity.name === "b_c");

    expect(result.errors).toEqual([]);
    expect(aB?.fields.map((field) => field.type)).toEqual([
      "bigint",
      "smallint",
    ]);
    expect(bC?.fields.map((field) => field.type)).toEqual(["smallint", "text"]);
  });

  test("warns on column type mismatches but accepts serial equivalents", () => {    const ast = parse(`
namespace app:
  entity parents:
    big: bigint!
    small: smallint!
    int: integer!
  entity a:
    id: serial @pk
    big: bigserial!
    small: smallserial!
    bad: bigserial!
  ref BigOk: a.big > parents.big [inverse: bigChildren]
  ref SmallOk: a.small > parents.small [inverse: smallChildren]
  ref a.bad > parents.int [inverse: badChildren]
`);

    const errors = expandRefs(ast).errors;
    const mismatches = errors.filter(
      (error) => error.code === "VALIDATE.REF_TYPE_MISMATCH"
    );

    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]!.message).toContain("bigserial");
    expect(mismatches[0]!.message).toContain("integer");
  });

  test("qualifies a namespaced target reference", () => {
    const ast = parse(`
namespace auth:
  entity users:
    id: serial @pk
namespace app:
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > auth.users.id
`);

    const field = expandRefs(ast).ast.find(
      (namespace) => namespace.name === "app"
    )!.entities[0]!.fields[1]!;

    expect(field.attributes).toEqual([
      { name: "fk", params: ["> auth.users.id"] },
    ]);
  });

  test("carries onUpdate and name options into the FK", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id [onUpdate: no_action, name: 'post_author_fk']
`);

    const field = expandRefs(ast).ast[0]!.entities[1]!.fields[1]!;

    expect(field.attributes).toEqual([
      {
        name: "fk",
        params: ["> users.id", "onUpdate: no_action", "name: post_author_fk"],
      },
    ]);
  });

  test("does not add a unique when the field is already unique", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer! @unique
  ref UserProfile: users.id - profiles.user_id
`);

    const field = expandRefs(ast).ast[0]!.entities[1]!.fields[1]!;

    expect(
      field.attributes.filter((attribute) => attribute.name === "unique")
    ).toHaveLength(1);
  });

  test("does not add a unique when an entity attribute already covers it", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles @map('profiles_tbl') @unique(user_id):
    id: serial @pk
    user_id: integer!
  ref UserProfile: users.id - profiles.user_id
`);

    const entity = expandRefs(ast).ast[0]!.entities[1]!;

    expect(
      (entity.attributes ?? []).filter(
        (attribute) => attribute.name === "unique"
      )
    ).toHaveLength(1);
  });

  test("reports a field that already has a foreign key", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
  ref posts.author_id > users.id
`);

    expect(hasCode(expandRefs(ast).errors, "VALIDATE.DUPLICATE_REF_FK")).toBe(
      true
    );
  });

  test("reports a duplicate composite foreign key", () => {
    const ast = parse(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region))
  ref items.(order_id, region) > orders.(id, region)
`);

    expect(hasCode(expandRefs(ast).errors, "VALIDATE.DUPLICATE_REF_FK")).toBe(
      true
    );
  });

  test("labels an unnamed through-ref error as unnamed", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  ref posts.id <> tags.id [through: missing]
`);

    const error = expandRefs(ast).errors.find(
      (candidate) => candidate.code === "VALIDATE.UNKNOWN_THROUGH_ENTITY"
    );

    expect(error?.message).toContain('Ref "unnamed"');
  });

  test("reports a join table that collides with an entity", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  entity posts_tags:
    id: serial @pk
  ref posts.id <> tags.id
`);

    expect(
      hasCode(expandRefs(ast).errors, "VALIDATE.REF_JOIN_COLLISION")
    ).toBe(true);
  });

  test("renames duplicate columns for a self many-to-many ref", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  ref users.id <> users.id
`);
    const join = expandRefs(ast).ast[0]!.entities.find(
      (entity) => entity.name === "users_users"
    );

    expect(join?.fields.map((field) => field.name)).toEqual([
      "users_id",
      "users_id_2",
    ]);
  });

  test("keeps renaming past the fourth duplicate join column", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
  ref users.(id, id) <> users.(id, id)
`);
    const join = expandRefs(ast).ast[0]!.entities.find(
      (entity) => entity.name === "users_users"
    );

    expect(join?.fields.map((field) => field.name)).toEqual([
      "users_id",
      "users_id_2",
      "users_id_3",
      "users_id_4",
    ]);
  });
});
