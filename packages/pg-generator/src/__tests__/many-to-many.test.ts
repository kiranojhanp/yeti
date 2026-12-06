import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti/parse";
import { PostgresGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

const schema = `
namespace app:
  entity posts:
    id: serial @pk
    title: varchar(200)!
    tags: tags[] @relation('PostTags', <>)

  entity tags:
    id: serial @pk
    name: varchar(64)!
    posts: posts[] @relation('PostTags', <>)
`;

describe("implicit many-to-many", () => {
  it("generates a join table with both keys", () => {
    const sql = new PostgresGenerator().generateSQL(ast(schema));

    expect(sql).toContain('CREATE TABLE "app"."posts_tags" (');
    expect(sql).toContain('"posts_id" INTEGER NOT NULL');
    expect(sql).toContain('"tags_id" INTEGER NOT NULL');
    expect(sql).toContain('PRIMARY KEY ("posts_id", "tags_id")');
  });

  it("generates foreign keys and an index", () => {
    const sql = new PostgresGenerator().generateSQL(ast(schema));

    expect(sql).toContain(
      'FOREIGN KEY ("posts_id") REFERENCES "app"."posts" ("id") ON DELETE CASCADE'
    );
    expect(sql).toContain(
      'FOREIGN KEY ("tags_id") REFERENCES "app"."tags" ("id") ON DELETE CASCADE'
    );
    expect(sql).toContain(
      'CREATE INDEX "posts_tags_tags_id_idx" ON "app"."posts_tags" ("tags_id");'
    );
  });

  it("does not emit relation fields as columns", () => {
    const sql = new PostgresGenerator().generateSQL(ast(schema));

    expect(sql).not.toMatch(/\n\s+"tags"\s/);
    expect(sql).not.toMatch(/\n\s+"posts"\s/);
  });

  it("uses @map for the join table name", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>, map: 'post_tag_links')
  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>)
`)
    );

    expect(sql).toContain('CREATE TABLE "app"."post_tag_links" (');
    expect(sql).not.toContain('CREATE TABLE "app"."posts_tags"');
  });

  it("honors an explicit through entity", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>, through: post_tags)
  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>, through: post_tags)
  entity post_tags:
    post_id: integer! @fk(> posts.id, onDelete: cascade)
    tag_id: integer! @fk(> tags.id, onDelete: cascade)
    @primary_key(post_id, tag_id)
`)
    );

    expect(sql).toContain('CREATE TABLE "app"."post_tags" (');
    expect(sql).not.toContain('CREATE TABLE "app"."posts_tags"');
  });

  it("supports self many-to-many relations", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    followers: users[] @relation('UserFollows', <>)
    following: users[] @relation('UserFollows', <>)
`)
    );

    expect(sql).toContain('CREATE TABLE "app"."users_users" (');
    expect(sql).toContain('"source_id" INTEGER NOT NULL');
    expect(sql).toContain('"target_id" INTEGER NOT NULL');
    expect(sql).toContain('PRIMARY KEY ("source_id", "target_id")');
  });
});
