import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new PostgresGenerator().generateSQL(ast);
}

const schema = `
namespace app:
  entity users @index(created_at: desc, id: asc, name: 'users_created_id_idx') @index(lower(email), name: 'users_email_lower_idx') @index(status, where: 'status is not null', name: 'users_active_idx') @index(body, fulltext: true, language: 'english', name: 'users_body_fts_idx'):
    id: serial @pk
    email: text
    created_at: timestamp
    status: text
    body: text
`;

describe("advanced indexes", () => {
  it("supports per-column sort", () => {
    const output = sql(schema);
    expect(output).toContain(
      `CREATE INDEX "users_created_id_idx" ON "app"."users" ("created_at" DESC, "id" ASC);`
    );
  });

  it("emits expression indexes", () => {
    const output = sql(schema);
    expect(output).toContain(
      `CREATE INDEX "users_email_lower_idx" ON "app"."users" (lower(email));`
    );
  });

  it("emits partial indexes", () => {
    const output = sql(schema);
    expect(output).toContain(
      `CREATE INDEX "users_active_idx" ON "app"."users" ("status") WHERE status is not null;`
    );
  });

  it("emits full-text indexes with a language config", () => {
    const output = sql(schema);
    expect(output).toContain(
      `CREATE INDEX "users_body_fts_idx" ON "app"."users" USING GIN (to_tsvector('english', "body"::text));`
    );
  });

  it("uses GIN for full-text indexes even with another access method", () => {
    const output = sql(`
namespace app:
  entity users @index(body, fulltext: true, type: hash):
    id: serial @pk
    body: text
`);

    expect(output).toContain(
      `CREATE INDEX "users_body_fts_idx" ON "app"."users" USING GIN (to_tsvector('english', "body"::text));`
    );
  });

  it("casts full-text columns to text", () => {
    const output = sql(`
namespace app:
  entity users @index(metadata, fulltext: true):
    id: serial @pk
    metadata: jsonb
`);

    expect(output).toContain(
      `CREATE INDEX "users_metadata_fts_idx" ON "app"."users" USING GIN (to_tsvector('english', "metadata"::text));`
    );
  });

  it("combines multiple full-text columns", () => {
    const output = sql(`
namespace app:
  entity users @index(title, body, fulltext: true):
    id: serial @pk
    title: varchar(200)
    body: text
`);

    expect(output).toContain(
      `to_tsvector('english', COALESCE("title"::text, '') || ' ' || COALESCE("body"::text, ''))`
    );
  });

  it("derives names for advanced indexes", () => {
    const output = sql(`
namespace app:
  entity users @index(lower(email)) @index(body, fulltext: true):
    id: serial @pk
    email: text
    body: text
`);

    expect(output).toContain(
      `CREATE INDEX "users_lower_email_idx" ON "app"."users" (lower(email));`
    );
    expect(output).toContain(
      `CREATE INDEX "users_body_fts_idx" ON "app"."users" USING GIN (to_tsvector('english', "body"::text));`
    );
  });
});
