import { describe, it, expect } from "vitest";
import { expandManyToMany } from "../many-to-many";
import { YetiParser } from "../parse";
import type { Namespace } from "../types";

function parse(source: string): Namespace[] {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return ast;
}

describe("expandManyToMany", () => {
  it("creates a join entity for an implicit pair", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
`);

    const result = expandManyToMany(ast);
    const join = result.ast[0]!.entities.find(
      (entity) => entity.name === "posts_tags"
    );

    expect(result.errors).toEqual([]);
    expect(join?.fields.map((field) => field.name)).toEqual([
      "posts_id",
      "tags_id",
    ]);
    expect(join?.attributes).toEqual([
      { name: "primary_key", params: ["posts_id", "tags_id"] },
      { name: "index", params: ["tags_id"] },
    ]);
    expect(join?.docComment).toBe(
      "Many-to-many join for posts and tags."
    );
  });

  it("uses source_id and target_id for a self relation", () => {
    const ast = parse(`
namespace app:
  entity users:
    id: serial @pk
    friends: users[]
    friend_of: users[]
`);

    const result = expandManyToMany(ast);
    const join = result.ast[0]!.entities.find(
      (entity) => entity.name === "users_users"
    );

    expect(join?.fields.map((field) => field.name)).toEqual([
      "source_id",
      "target_id",
    ]);
  });

  it("honors a join table map", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(map: 'post_tag_links')
  entity tags:
    id: serial @pk
    posts: posts[]
`);

    const result = expandManyToMany(ast);
    const join = result.ast[0]!.entities.find(
      (entity) => entity.name === "post_tag_links"
    );

    expect(join).toBeDefined();
  });

  it("reports conflicting map names", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(map: 'one')
  entity tags:
    id: serial @pk
    posts: posts[] @relation(map: 'two')
`);

    const result = expandManyToMany(ast);

    expect(
      result.errors.some((error) => error.code === "VALIDATE.M2M_CONFLICTING_MAP")
    ).toBe(true);
  });

  it("reports conflicting through entities", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
    posts: posts[] @relation(through: other_tags)
  entity post_tags:
    post_id: integer!
    tag_id: integer!
  entity other_tags:
    post_id: integer!
    tag_id: integer!
`);

    const result = expandManyToMany(ast);

    expect(
      result.errors.some(
        (error) => error.code === "VALIDATE.M2M_CONFLICTING_THROUGH"
      )
    ).toBe(true);
  });

  it("skips an explicit through join", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
    posts: posts[]
  entity post_tags:
    post_id: integer!
    tag_id: integer!
`);

    const result = expandManyToMany(ast);

    expect(
      result.ast[0]!.entities.some((entity) => entity.name === "posts_tags")
    ).toBe(false);
    expect(result.errors).toEqual([]);
  });

  it("reports a missing single-column primary key", () => {
    const ast = parse(`
namespace app:
  entity posts:
    slug: text
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
`);

    const result = expandManyToMany(ast);

    expect(
      result.errors.some((error) => error.code === "VALIDATE.M2M_TARGET_KEY")
    ).toBe(true);
  });

  it("reports a join table collision", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
  entity posts_tags:
    id: serial @pk
`);

    const result = expandManyToMany(ast);

    expect(
      result.errors.some(
        (error) => error.code === "VALIDATE.M2M_TABLE_COLLISION"
      )
    ).toBe(true);
  });

  it("leaves scalar arrays alone", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: text[]
`);

    const result = expandManyToMany(ast);

    expect(result.ast[0]).toBe(ast[0]);
    expect(result.errors).toEqual([]);
  });

  it("returns the input when there are no arrays", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
`);

    const result = expandManyToMany(ast);

    expect(result.ast).toBe(ast);
  });
});
