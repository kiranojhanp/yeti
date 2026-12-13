import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { expandRefs } from "../refs";
import { resolveRelationships } from "../relationships";

describe("top-level refs", () => {
  test("parses short-form refs with settings", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']
`).parse();

    expect(errors).toEqual([]);
    const ref = ast[0].refs![0]!;
    expect(ref.name).toBe("PostAuthor");
    expect(ref.operator).toBe(">");
    expect(ref.left).toMatchObject({ table: "posts", columns: ["author_id"] });
    expect(ref.right).toMatchObject({ table: "users", columns: ["id"] });
    expect(ref.attributes?.[0]?.params).toEqual([
      "onDelete: cascade",
      "map: posts_author_fk",
    ]);
  });

  test("parses block-form refs", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor {
    posts.author_id > users.id
  }
`).parse();

    expect(errors).toEqual([]);
    expect(ast[0].refs![0]?.name).toBe("PostAuthor");
  });

  test("parses composite and namespaced endpoints", () => {
    const { ast, errors } = new YetiParser(`
namespace auth:
  entity users:
    id: integer!
    region: varchar!
namespace app:
  entity order_items:
    user_id: integer!
    region: varchar!
  ref UserOrder: order_items.(user_id, region) > auth.users.(id, region)
`).parse();

    expect(errors).toEqual([]);
    const ref = ast[1].refs![0]!;
    expect(ref.left.columns).toEqual(["user_id", "region"]);
    expect(ref.right).toMatchObject({
      namespace: "auth",
      table: "users",
      columns: ["id", "region"],
    });
  });

  test("parses <, -, and <> operators", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  entity tags:
    id: serial @pk
  ref UserPosts: users.id < posts.author_id
  ref UserProfile: users.id - posts.author_id
  ref PostTags: posts.id <> tags.id
`).parse();

    expect(errors).toEqual([]);
    expect(ast[0].refs?.map((ref) => ref.operator)).toEqual(["<", "-", "<>"]);
  });

  test("expands a single-column ref into @fk", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']
`).parse();
    const expanded = expandRefs(ast);
    const field = expanded.ast[0].entities[1].fields[1]!;

    expect(expanded.errors).toEqual([]);
    expect(field.attributes).toEqual([
      {
        name: "fk",
        params: ["> users.id", "onDelete: cascade", "map: posts_author_fk"],
      },
    ]);
  });

  test("expands one-to-one refs with a unique constraint", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer!
  ref UserProfile: users.id - profiles.user_id
`).parse();
    const expanded = expandRefs(ast);
    const field = expanded.ast[0].entities[1].fields[1]!;

    expect(field.attributes).toEqual([
      { name: "fk", params: ["> users.id"] },
      { name: "unique", params: [] },
    ]);
  });

  test("expands composite refs into entity body attributes", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
  ref OrderRef: order_items.(order_id, region) > orders.(id, region)
`).parse();
    const expanded = expandRefs(ast);
    const entity = expanded.ast[0].entities[1];

    expect(expanded.errors).toEqual([]);
    expect(entity.bodyAttributes).toEqual(
      expect.arrayContaining([
        {
          name: "fk",
          params: ["(order_id, region)", "> orders.(id, region)"],
        },
      ])
    );
  });

  test("expands many-to-many refs into a join entity", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  ref PostTags: posts.id <> tags.id
`).parse();
    const expanded = expandRefs(ast);
    const join = expanded.ast[0].entities.find(
      (entity) => entity.name === "posts_tags"
    );

    expect(expanded.errors).toEqual([]);
    expect(join?.fields.map((field) => field.name)).toEqual([
      "posts_id",
      "tags_id",
    ]);
    expect(join?.attributes?.[0]).toEqual({
      name: "primary_key",
      params: ["posts_id", "tags_id"],
    });
  });

  test("does not duplicate a primary key for one-to-one composite refs", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
  ref OrderRef: orders.(id, region) - order_items.(order_id, region)
`).parse();
    const expanded = expandRefs(ast);
    const entity = expanded.ast[0].entities[1]!;

    expect(
      entity.attributes?.some((attribute) => attribute.name === "unique")
    ).toBe(false);
  });

  test("does not duplicate an entity-level unique for one-to-one refs", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer!
    @unique(user_id)
  ref UserProfile: users.id - profiles.user_id
`).parse();
    const expanded = expandRefs(ast);
    const field = expanded.ast[0].entities[1]!.fields[1]!;

    expect(
      field.attributes.some((attribute) => attribute.name === "unique")
    ).toBe(false);
  });

  test("does not duplicate an entity-level primary key for one-to-one refs", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles @primary_key(user_id):
    user_id: integer!
  ref UserProfile: users.id - profiles.user_id
`).parse();
    const expanded = expandRefs(ast);
    const field = expanded.ast[0].entities[1]!.fields[0]!;

    expect(
      field.attributes.some((attribute) => attribute.name === "unique")
    ).toBe(false);
  });

  test("adds a unique when a one-to-one composite ref is only part of a key", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    line: integer!
    @primary_key(order_id, region, line)
  ref OrderRef: orders.(id, region) - order_items.(order_id, region)
`).parse();
    const expanded = expandRefs(ast);
    const entity = expanded.ast[0].entities[1]!;

    expect(entity.attributes).toContainEqual({
      name: "unique",
      params: ["order_id", "region"],
    });
  });

  test("attaches comments to refs", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  # Constraint note
  /// Post author.
  ref posts.author_id > users.id # inline note
`).parse();
    const ref = ast[0].refs![0]!;

    expect(ref.docComment).toBe("Post author.");
    expect(ref.comments?.map((comment) => comment.text)).toEqual([
      "Constraint note",
    ]);
    expect(ref.headerComment?.text).toBe("inline note");
  });

  test("resolves a through ref without creating a join entity", () => {
    const source = `
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  entity post_tags:
    post_id: integer! @fk(> posts.id)
    tag_id: integer! @fk(> tags.id)
  ref PostTags: posts.id <> tags.id [through: post_tags]
`;
    const { ast } = new YetiParser(source).parse();
    const expanded = expandRefs(ast);

    expect(expanded.errors).toEqual([]);
    expect(
      expanded.ast[0].entities.some((entity) => entity.name === "posts_tags")
    ).toBe(false);

    const relationship = resolveRelationships(ast).relationships.find(
      (candidate) => candidate.name === "PostTags"
    );
    expect(relationship?.through).toBe("post_tags");
    expect(relationship?.properties.map((property) => property.name)).toEqual([
      "tags",
      "posts",
    ]);
  });

  test("reports an unknown through entity", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  ref PostTags: posts.id <> tags.id [through: missing]
`).parse();
    const expanded = expandRefs(ast);

    expect(
      expanded.errors.some(
        (error) => error.code === "VALIDATE.UNKNOWN_THROUGH_ENTITY"
      )
    ).toBe(true);
  });

  test("parses logical refs", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts.author ~> users [inverse: posts]
`).parse();

    expect(errors).toEqual([]);
    expect(ast[0].refs![0]).toMatchObject({
      operator: "~>",
      left: { table: "posts", columns: ["author"] },
      right: { table: "users", columns: [] },
    });
  });

  test("parses grouped refs", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  refs:
    posts.author_id > users.id
    posts.id <> users.id
`).parse();

    expect(errors).toEqual([]);
    expect(ast[0].refs).toHaveLength(2);
    expect(ast[0].refs?.every((ref) => ref.grouped)).toBe(true);
  });

  test("parses multiline ref settings", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id:
    onDelete: cascade
    map: 'posts_author_fk'
`).parse();

    expect(errors).toEqual([]);
    expect(ast[0].refs![0]?.multiline).toBe(true);
    expect(ast[0].refs![0]?.attributes?.[0]?.params).toEqual([
      "onDelete: cascade",
      "map: posts_author_fk",
    ]);
  });

  test("reports unknown tables and columns", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref Bad: posts.missing > users.id
  ref Worse: posts.id > missing.id
`).parse();
    const expanded = expandRefs(ast);

    expect(
      expanded.errors.some(
        (error) => error.code === "VALIDATE.UNKNOWN_REF_COLUMN"
      )
    ).toBe(true);
    expect(
      expanded.errors.some(
        (error) => error.code === "VALIDATE.UNKNOWN_REF_TABLE"
      )
    ).toBe(true);
  });

  test("parses unnamed refs", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id
`).parse();

    expect(errors).toEqual([]);
    expect(ast[0].refs![0]).toMatchObject({
      name: undefined,
      operator: ">",
      left: { table: "posts", columns: ["author_id"] },
      right: { table: "users", columns: ["id"] },
    });
  });
});
