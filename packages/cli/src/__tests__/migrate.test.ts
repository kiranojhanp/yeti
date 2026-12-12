import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "@yeti-org/pg-generator";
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

  it("skips a relation field with a doc comment", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    /// Author of the post.
    author: users
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "comment" })
    );
    expect(result.code).toContain("author: users");
    expect(result.code).toContain("@fk(> users.id)");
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

  it("skips a through relation", () => {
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

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "through-unsupported" })
    );
    expect(result.code).toContain("through: post_tags");
  });

  it("reports logical-only relations and leaves them alone", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author: users
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "logical-only" })
    );
    expect(result.code).toContain("author: users");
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
});
