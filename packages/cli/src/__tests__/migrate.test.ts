import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "@yeti-org/pg-generator";
import { generateTypes } from "@yeti-org/ts";
import { migrateSource } from "../commands/migrate";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function sql(source: string) {
  return new PostgresGenerator().generateSQL(ast(source));
}

describe("migrateSource", () => {
  it("migrates an inline foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade, map: 'posts_author_fk')
`;

    const result = migrateSource(source);

    expect(result.ok).toBe(true);
    expect(result.migrated).toBe(1);
    expect(result.code).toContain(
      "ref posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']"
    );
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("uses the one-to-one operator for a unique foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer! @unique @fk(> users.id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref users.id - profiles.user_id");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a composite body foreign key", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    id: serial @pk
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref order_items.(order_id, region) > orders.(id, region) [onDelete: cascade]"
    );
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("uses the one-to-one operator for a unique composite key", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @unique(order_id, region)
    @fk((order_id, region), > orders.(id, region))
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref orders.(id, region) - order_items.(order_id, region)"
    );
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a relation field and its paired back-relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.author_id > users.id [as: author, inverse: posts]"
    );
    expect(result.code).not.toContain("author: users");
    expect(result.code).not.toContain("posts: posts[]");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("carries @relation metadata onto the ref", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('PostAuthor', >, from: author_id, map: 'posts_author_fk', onDelete: restrict)
`;

    const result = migrateSource(source);

    expect(result.code).toContain("as: author");
    expect(result.code).toContain("inverse: posts");
    expect(result.code).toContain("map: 'posts_author_fk'");
    expect(result.code).toContain("onDelete: restrict");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("preserves comments when migrating a relation field", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    # Back relation note
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    /// Author of the post.
    author: users # inline author
`;

    const result = migrateSource(source);

    expect(result.skipped).not.toContainEqual(
      expect.objectContaining({ reason: "comment" })
    );
    expect(result.code).toContain("/// Author of the post.");
    expect(result.code).toContain("# Back relation note");
    expect(result.code).toContain("inline author");
    expect(result.code).toContain(
      "ref posts.author_id > users.id [as: author, inverse: posts]"
    );
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates an implicit many-to-many pair", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref posts.id <> tags.id");
    expect(result.code).not.toContain("tags: tags[]");
    expect(result.code).not.toContain("posts: posts[]");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a through relation to a through ref", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
  entity post_tags:
    post_id: integer! @fk(> posts.id)
    tag_id: integer! @fk(> tags.id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.id <> tags.id [through: post_tags]"
    );
    expect(result.code).not.toContain("tags: tags[]");
    expect(result.skipped).not.toContainEqual(
      expect.objectContaining({ reason: "through-unsupported" })
    );
    expect(sql(result.code)).toBe(sql(source));
    expect(sql(result.code)).not.toContain('"posts_tags"');
    expect(generateTypes(ast(result.code))).toContain("tags?: Tags[];");
    expect(generateTypes(ast(result.code))).toContain("posts?: Posts[];");
  });

  it("migrates a logical-only relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref posts.author ~> users");
    expect(result.code).not.toContain("author: users");
    expect(result.skipped).toEqual([]);
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a logical back-relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref users.posts ~< posts");
    expect(result.code).not.toContain("posts: posts[]");
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a logical one-to-one pair", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    user: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref users.account ~- profiles [inverse: user]"
    );
    expect(result.code).not.toContain("account: profiles");
    expect(result.code).not.toContain("user: users");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("preserves logical property names and types", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author: users
`;

    const result = migrateSource(source);
    const output = generateTypes(ast(result.code));

    expect(result.code).toContain("ref posts.author ~> users [inverse: posts]");
    expect(output).toContain("author?: Users;");
    expect(output).toContain("posts?: Posts[];");
  });

  it("is idempotent", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
`;

    const once = migrateSource(source);
    const twice = migrateSource(once.code);

    expect(twice.code).toBe(once.code);
    expect(twice.changed).toBe(false);
    expect(twice.migrated).toBe(0);
  });

  it("preserves imports", () => {
    const source = `use * from './shared.yeti'

namespace app:
  entity users:
    id: serial @pk
`;

    const result = migrateSource(source);

    expect(result.code.startsWith("use * from './shared.yeti'\n\n")).toBe(true);
  });

  it("preserves import syntax and comments", () => {
    const source = `import './shared.yeti' # shared definitions

namespace app:
  entity users:
    id: serial @pk
`;

    const result = migrateSource(source);

    expect(
      result.code.startsWith("import './shared.yeti' # shared definitions\n\n")
    ).toBe(true);
  });

  it("reports an unsupported field-level foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(users)
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unresolved-target" })
    );
    expect(result.code).toContain("@fk(users)");
  });

  it("does not duplicate an entity-level unique constraint", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer! @fk(> users.id)
    @unique(user_id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref users.id - profiles.user_id");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a paired M:N relation with through:", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[] @relation(through: post_tags)
  entity post_tags:
    post_id: integer! @fk(> posts.id)
    tag_id: integer! @fk(> tags.id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.id <> tags.id [through: post_tags]"
    );
    expect(result.code).not.toContain("tags: tags[]");
    expect(result.code).not.toContain("posts: posts[]");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("does not emit duplicate refs for a self many-to-many pair", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    friends: users[]
    friend_of: users[]
`;

    const result = migrateSource(source);

    expect(result.code).not.toContain("<>");
    expect(result.migrated).toBe(0);
    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("skips M:N when primary keys are not named id", () => {
    const source = `namespace app:
  entity posts:
    key: serial @pk
    tags: tags[]
  entity tags:
    key: serial @pk
    posts: posts[]
`;

    const result = migrateSource(source);

    expect(result.code).not.toContain("<>");
    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("disambiguates two bare foreign keys to the same target", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    editor_id: integer! @fk(> users.id)
`;

    const result = migrateSource(source);

    expect(result.migrated).toBe(2);
    expect(result.code).toContain("inverse:");
    expect(result.skipped).toEqual([]);
    expect(sql(result.code)).toBe(sql(source));
    expect(generateTypes(ast(result.code))).toContain("posts?: Posts[];");
    expect(generateTypes(ast(result.code))).toContain(
      "posts_editor?: Posts[];"
    );
  });

  it("skips a foreign key whose property collides with a scalar field", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user: text
    user_id: integer! @fk(> users.id)
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("@fk(> users.id)");
  });

  it("does not create a ref that collides with an imported relation field", () => {
    const source = `use * from './users.yeti'

namespace app:
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("author: users");
    expect(result.code).toContain("@fk(> users.id)");
  });

  it("uses map: from the paired M:N side", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[] @relation(map: 'custom_join')
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.id <> tags.id [map: 'custom_join']"
    );
    expect(sql(result.code)).toBe(sql(source));
  });

  it("keeps an array inverse when a unique FK has an array back-relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @unique @fk(> users.id)
    author: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.author_id > users.id [as: author, inverse: posts]"
    );
    expect(generateTypes(ast(result.code))).toContain("posts?: Posts[];");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("preserves a scalar one-to-one back-relation name", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    user_id: integer! @unique @fk(> users.id)
    user: users @relation(from: user_id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref users.id - profiles.user_id [as: user, inverse: account]"
    );
    expect(result.code).not.toContain("account: profiles");
    expect(result.code).not.toContain("user: users");
    expect(result.skipped).toEqual([]);
    expect(sql(result.code)).toBe(sql(source));
  });
});
