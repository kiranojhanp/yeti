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
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor')

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    author: users @relation('PostAuthor', from: author_id, references: id)
`;

describe("relation fields", () => {
  it("does not emit relation fields as columns", () => {
    const sql = new PostgresGenerator().generateSQL(ast(schema));

    expect(sql).toContain('"author_id" INTEGER NOT NULL');
    expect(sql).not.toMatch(/\n\s+"author"\s/);
    expect(sql).not.toMatch(/\n\s+"posts"\s/);
  });

  it("keeps the scalar FK as the DDL source of truth", () => {
    const sql = new PostgresGenerator().generateSQL(ast(schema));

    expect(sql).toContain(
      'ALTER TABLE "app"."posts" ADD CONSTRAINT "author_id" FOREIGN KEY ("author_id") REFERENCES "app"."users" ("id") ON DELETE CASCADE'
    );
  });
});

describe("relation metadata", () => {
  it("uses the relation map and referential actions for the FK", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('PostAuthor', >, from: author_id, map: 'posts_author_fk', onDelete: restrict, onUpdate: cascade)
`)
    );

    expect(sql).toContain(
      'ADD CONSTRAINT "posts_author_fk" FOREIGN KEY ("author_id") REFERENCES "app"."users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE'
    );
  });
});
