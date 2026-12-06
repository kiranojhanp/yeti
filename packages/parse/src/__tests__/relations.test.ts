import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { getRelation, isRelationField } from "../relations";

const schema = `
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor')

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    author: users @relation('PostAuthor', from: author_id, references: id)
`;

describe("relation fields", () => {
  test("parses relation metadata", () => {
    const { ast, errors } = new YetiParser(schema).parse();

    expect(errors).toEqual([]);
    const posts = ast[0].entities[1];
    const author = posts.fields.find((field) => field.name === "author")!;
    const relation = getRelation(author)!;

    expect(isRelationField(author)).toBe(true);
    expect(relation).toMatchObject({
      kind: "relation",
      target: "users",
      name: "PostAuthor",
      from: "author_id",
      references: "id",
    });
  });

  test("parses back-relation arrays", () => {
    const { ast } = new YetiParser(schema).parse();
    const users = ast[0].entities[0];
    const posts = users.fields.find((field) => field.name === "posts")!;
    const relation = getRelation(posts)!;

    expect(relation.kind).toBe("relation");
    expect(relation.isArray).toBe(true);
    expect(relation.target).toBe("posts");
    expect(relation.name).toBe("PostAuthor");
  });

  test("parses many-to-many metadata", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation('PostTags', <>)
  entity tags:
    id: serial @pk
    posts: posts[] @relation('PostTags', <>)
`).parse();

    const relation = getRelation(ast[0].entities[0].fields[1])!;
    expect(relation.kind).toBe("manyToMany");
    expect(relation.name).toBe("PostTags");
    expect(relation.isArray).toBe(true);
  });

  test("parses <, >, and <> relation operators", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)

  entity posts:
    id: serial @pk
    author_id: integer!
    author: users @relation('PostAuthor', >, from: author_id, references: id)
    tags: tags[] @relation(<>)

  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>)
`).parse();

    expect(errors).toEqual([]);
    const users = ast[0].entities[0];
    const posts = ast[0].entities[1];

    expect(getRelation(users.fields[1])?.operator).toBe("<");
    expect(getRelation(posts.fields[2])?.operator).toBe(">");
    expect(getRelation(posts.fields[3])?.kind).toBe("manyToMany");
    expect(getRelation(posts.fields[3])?.operator).toBe("<>");
  });

  test("scalar fields have no relation", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
`).parse();

    expect(getRelation(ast[0].entities[0].fields[0])).toBeUndefined();
  });
});
