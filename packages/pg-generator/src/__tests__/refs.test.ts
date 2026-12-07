import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("top-level refs", () => {
  it("emits a single-column foreign key with settings", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']
`)
    );

    expect(sql).toContain(
      'ADD CONSTRAINT "posts_author_fk" FOREIGN KEY ("author_id") REFERENCES "app"."users" ("id") ON DELETE CASCADE'
    );
  });

  it("reverses the source for the < operator", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref UserPosts: users.id < posts.author_id
`)
    );

    expect(sql).toContain(
      'ALTER TABLE "app"."posts" ADD CONSTRAINT "author_id" FOREIGN KEY ("author_id") REFERENCES "app"."users" ("id")'
    );
  });

  it("adds a unique constraint for one-to-one refs", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer!
  ref UserProfile: users.id - profiles.user_id
`)
    );

    expect(sql).toContain('"user_id" INTEGER UNIQUE NOT NULL');
    expect(sql).toContain(
      'FOREIGN KEY ("user_id") REFERENCES "app"."users" ("id")'
    );
  });

  it("emits composite refs", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
  ref OrderRef: order_items.(order_id, region) > orders.(id, region) [map: 'order_items_order_fk']
`)
    );

    expect(sql).toContain(
      'ADD CONSTRAINT "order_items_order_fk" FOREIGN KEY ("order_id", "region") REFERENCES "app"."orders" ("id", "region")'
    );
  });

  it("emits a join table for <> refs", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  ref PostTags: posts.id <> tags.id
`)
    );

    expect(sql).toContain('CREATE TABLE "app"."posts_tags"');
    expect(sql).toContain('"posts_id" INTEGER NOT NULL');
    expect(sql).toContain('"tags_id" INTEGER NOT NULL');
    expect(sql).toContain('PRIMARY KEY ("posts_id", "tags_id")');
  });

  it("supports namespaced endpoints", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace auth:
  entity users:
    id: serial @pk
namespace app:
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > auth.users.id
`)
    );

    expect(sql).toContain('REFERENCES "auth"."users" ("id")');
  });
});
