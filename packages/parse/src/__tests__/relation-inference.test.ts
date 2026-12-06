import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { analyzeRelations } from "../relations-analysis";

function analyze(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return analyzeRelations(ast[0]);
}

describe("relation inference", () => {
  test("infers to-one and to-many relations from entity types", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[]

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
`).parse();
    const relations = analyzeRelations(ast[0]);
    const [usersNode, postsNode] = ast[0].entities;

    const postsRelation = relations.get(usersNode.fields[1])!;
    const authorRelation = relations.get(postsNode.fields[2])!;

    expect(postsRelation).toMatchObject({
      target: "posts",
      isArray: true,
      inferred: true,
    });
    expect(authorRelation).toMatchObject({
      target: "users",
      isArray: false,
      inferred: true,
    });
    expect(relations.get(postsNode.fields[1])).toBeUndefined();
  });

  test("infers many-to-many from two array fields", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]

  entity tags:
    id: serial @pk
    posts: posts[]
`).parse();
    const relations = analyzeRelations(ast[0]);
    const posts = ast[0].entities[0];
    const tags = ast[0].entities[1];

    expect(relations.get(posts.fields[1])?.kind).toBe("manyToMany");
    expect(relations.get(tags.fields[1])?.kind).toBe("manyToMany");
  });

  test("does not infer many-to-many when one side is singular", () => {
    const relations = analyze(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[]

  entity posts:
    id: serial @pk
    author: users
`);

    expect(
      [...relations.values()].every((rel) => rel.kind === "relation")
    ).toBe(true);
  });

  test("explicit <> forces many-to-many", () => {
    const relations = analyze(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation('PostTags', <>)

  entity tags:
    id: serial @pk
`);

    expect([...relations.values()][0]?.kind).toBe("manyToMany");
  });
});
