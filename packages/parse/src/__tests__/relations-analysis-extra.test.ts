import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { analyzeRelations, findEntity } from "../relations-analysis";

function parse(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return ast[0]!;
}

describe("relation analysis edge cases", () => {
  test("keeps an explicit relation to an unknown entity as written", () => {
    const namespace = parse(`
namespace app:
  entity posts:
    id: serial @pk
    author: ghost @relation('PostAuthor')
`);
    const relation = analyzeRelations(namespace).get(
      namespace.entities[0]!.fields[1]!
    );

    expect(relation).toMatchObject({
      kind: "relation",
      target: "ghost",
      name: "PostAuthor",
    });
  });

  test("does not infer many-to-many for an explicit < array relation", () => {
    const namespace = parse(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('UserPosts', <)
  entity posts:
    id: serial @pk
`);
    const relation = analyzeRelations(namespace).get(
      namespace.entities[0]!.fields[1]!
    );

    expect(relation?.kind).toBe("relation");
  });

  test("does not infer many-to-many when the target entity is missing", () => {
    const namespace = parse(`
namespace app:
  entity posts:
    id: serial @pk
    tags: ghost[] @relation('PostTags')
`);
    const relation = analyzeRelations(namespace).get(
      namespace.entities[0]!.fields[1]!
    );

    expect(relation?.kind).toBe("relation");
    expect(relation?.target).toBe("ghost");
  });

  test("does not infer many-to-many for a one-sided array", () => {
    const namespace = parse(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
`);
    const relation = analyzeRelations(namespace).get(
      namespace.entities[0]!.fields[1]!
    );

    expect(relation?.kind).toBe("relation");
  });

  test("does not infer many-to-many when the reverse side is <", () => {
    const namespace = parse(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    users: users[] @relation('UserPosts', <)
`);
    const relation = analyzeRelations(namespace).get(
      namespace.entities[0]!.fields[1]!
    );

    expect(relation?.kind).toBe("relation");
  });

  test("keeps duplicate entity definitions from breaking inference", () => {
    const namespace = parse(`
namespace app:
  entity dup:
    a: dup[]
  entity dup:
    id: serial @pk
`);
    const [, second] = namespace.entities;
    const field = namespace.entities[0]!.fields[0]!;

    expect(second?.name).toBe("dup");
    expect(analyzeRelations(namespace).get(field)?.kind).toBe("relation");
  });

  test("finds entities case-insensitively", () => {
    const namespace = parse(`
namespace app:
  entity Users:
    id: serial @pk
`);

    expect(findEntity(namespace, "USERS")?.name).toBe("Users");
    expect(findEntity(namespace, "missing")).toBeUndefined();
  });
});
