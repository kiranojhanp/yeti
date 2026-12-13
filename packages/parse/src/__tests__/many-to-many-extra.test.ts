import { describe, it, expect } from "vitest";
import { expandManyToMany } from "../many-to-many";
import { YetiParser } from "../parse";
import type { Namespace } from "../types";

function parse(source: string): Namespace[] {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return ast;
}

describe("expandManyToMany edge cases", () => {
  it("ignores a many-to-many relation with an unknown target", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: ghost[] @relation('PostTags', <>)
`);

    const result = expandManyToMany(ast);

    expect(result.errors).toEqual([]);
    expect(result.ast[0]).toBe(ast[0]);
    expect(
      result.ast[0]!.entities.some((entity) => entity.name === "posts_tags")
    ).toBe(false);
  });

  it("uses a single-column entity-level primary key", () => {
    const ast = parse(`
namespace app:
  entity posts:
    slug: text!
    @primary_key(slug)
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
    expect(join?.fields).toMatchObject([
      { name: "posts_id", type: "text" },
      { name: "tags_id", type: "integer" },
    ]);
  });

  it("reports an entity-level key that names a relation field", () => {
    const ast = parse(`
namespace app:
  entity posts:
    slug: text!
    @primary_key(tags)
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

  it("maps serial primary key types to their integer forms", () => {
    const ast = parse(`
namespace app:
  entity posts:
    id: bigserial @pk
    tags: tags[]
  entity tags:
    id: smallserial @pk
    posts: posts[]
`);

    const join = expandManyToMany(ast).ast[0]!.entities.find(
      (entity) => entity.name === "posts_tags"
    );

    expect(join?.fields.map((field) => field.type)).toEqual([
      "bigint",
      "smallint",
    ]);
  });
});
