import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { SQLiteGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new SQLiteGenerator().generateSQL(ast);
}

const schema = `
namespace app:
  entity users @index(created_at: desc, id: asc, name: 'users_created_id_idx') @index(lower(email), name: 'users_email_lower_idx') @index(status, where: 'status is not null', name: 'users_active_idx'):
    id: integer @pk
    email: text
    created_at: text
    status: text
`;

describe("advanced indexes", () => {
  it("supports per-column sort", () => {
    const output = sql(schema);
    expect(output).toContain(
      `CREATE INDEX "users_created_id_idx" ON "users" ("created_at" DESC, "id" ASC);`
    );
  });

  it("emits expression indexes", () => {
    const output = sql(schema);
    expect(output).toContain(
      `CREATE INDEX "users_email_lower_idx" ON "users" (lower(email));`
    );
  });

  it("emits partial indexes", () => {
    const output = sql(schema);
    expect(output).toContain(
      `CREATE INDEX "users_active_idx" ON "users" ("status") WHERE status is not null;`
    );
  });

  it("rejects full-text indexes", () => {
    expect(() =>
      sql(`
namespace app:
  entity users @index(body, fulltext: true):
    id: integer @pk
    body: text
`)
    ).toThrow(/full-text/i);
  });
});
