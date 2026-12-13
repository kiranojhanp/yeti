import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import {
  getRelationForField,
  isManyToManyField,
  isPersistedField,
} from "../relations";

describe("relation helpers", () => {
  test("finds the relation that owns a scalar foreign key", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: users @relation('PostAuthor', from: author_id, references: id)
`).parse();
    expect(errors).toEqual([]);
    const posts = ast[0].entities[1]!;
    const author = posts.fields.find((field) => field.name === "author")!;

    expect(getRelationForField(posts, "author_id")).toMatchObject({
      target: "users",
      name: "PostAuthor",
      from: "author_id",
      references: "id",
    });
    expect(getRelationForField(posts, "id")).toBeUndefined();
    expect(isPersistedField(author)).toBe(false);
    expect(isPersistedField(posts.fields[1]!)).toBe(true);
  });

  test("detects many-to-many relation fields", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation('PostTags', <>)
  entity tags:
    id: serial @pk
    posts: posts[] @relation('PostTags', <>)
`).parse();
    expect(errors).toEqual([]);

    expect(isManyToManyField(ast[0].entities[0]!.fields[1]!)).toBe(true);
    expect(isManyToManyField(ast[0].entities[0]!.fields[0]!)).toBe(false);
  });
});
