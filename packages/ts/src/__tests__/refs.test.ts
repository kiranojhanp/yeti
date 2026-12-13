import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { generateTypes } from "../typescript";
import { generateZod } from "../zod";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

const schema = `
namespace blog:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!
    editor_id: integer

  ref posts.author_id > users.id [inverse: authored_posts]
  ref posts.editor_id > users.id [inverse: edited_posts]
`;

describe("ref-derived TypeScript properties", () => {
  it("emits forward and inverse properties", () => {
    const output = generateTypes(ast(schema));

    expect(output).toContain("authored_posts?: Posts[];");
    expect(output).toContain("edited_posts?: Posts[];");
    expect(output).toContain("author?: Users;");
    expect(output).toContain("editor?: Users;");
  });

  it("keeps nullable and non-null foreign keys optional", () => {
    const output = generateTypes(ast(schema));

    expect(output).toContain("author_id: number;");
    expect(output).toContain("editor_id: number | null;");
    expect(output).toContain("author?: Users;");
    expect(output).toContain("editor?: Users;");
    expect(output).not.toContain("author?: Users | null;");
  });

  it("does not duplicate a legacy relation field", () => {
    const output = generateTypes(
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: users
`)
    );

    expect(output.match(/author\?: Users;/g)).toHaveLength(1);
  });

  it("omits ref properties when relations are disabled", () => {
    const output = generateTypes(ast(schema), { relations: false });

    expect(output).not.toContain("author?: Users;");
    expect(output).not.toContain("authored_posts?: Posts[];");
  });

  it("uses namespace-prefixed type names", () => {
    const output = generateTypes(
      ast(`
namespace auth:
  entity users:
    id: serial @pk
namespace app:
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > auth.users.id
`)
    );

    expect(output).toContain("author?: AuthUsers;");
    expect(output).toContain("posts?: AppPosts[];");
  });

  it("emits array properties for many-to-many refs", () => {
    const output = generateTypes(
      ast(`
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  ref posts.id <> tags.id
`)
    );

    expect(output).toContain("tags?: Tags[];");
    expect(output).toContain("posts?: Posts[];");
  });

  it("emits ref doc comments as JSDoc", () => {
    const output = generateTypes(
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  /// Post author.
  ref posts.author_id > users.id
`)
    );

    expect(output).toContain("/** Post author. */");
  });
});

describe("ref-derived Zod properties", () => {
  it("omits ref properties by default", () => {
    const output = generateZod(ast(schema));

    expect(output).not.toContain("authored_posts");
    expect(output).not.toContain("author:");
  });

  it("emits lazy optional ref properties when enabled", () => {
    const output = generateZod(ast(schema), { relations: true });

    expect(output).toContain("author: z.lazy(() => Users).optional(),");
    expect(output).toContain("editor: z.lazy(() => Users).optional(),");
    expect(output).toContain(
      "authored_posts: z.lazy(() => z.array(Posts)).optional(),"
    );
    expect(output).toContain(
      "edited_posts: z.lazy(() => z.array(Posts)).optional(),"
    );
  });
});
