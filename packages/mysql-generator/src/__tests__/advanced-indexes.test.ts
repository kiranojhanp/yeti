import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new MySQLGenerator().generateSQL(ast);
}

const schema = `
namespace app:
  entity users @index(created_at: desc, id: asc, name: 'users_created_id_idx') @index(lower(email), name: 'users_email_lower_idx') @index(status, where: 'status is not null', name: 'users_active_idx') @index(body, fulltext: true, name: 'users_body_fts_idx'):
    id: int @pk
    email: text
    created_at: timestamp
    status: text
    body: text
`;

describe("advanced indexes", () => {
  it("supports per-column sort", () => {
    const output = sql(schema);
    expect(output).toContain(
      "CREATE INDEX `users_created_id_idx` ON `app`.`users` (`created_at` DESC, `id` ASC);"
    );
  });

  it("emits expression indexes with functional key parentheses", () => {
    const output = sql(schema);
    expect(output).toContain(
      "CREATE INDEX `users_email_lower_idx` ON `app`.`users` ((lower(email)));"
    );
  });

  it("ignores partial predicates MySQL cannot express", () => {
    const output = sql(schema);
    expect(output).toContain(
      "CREATE INDEX `users_active_idx` ON `app`.`users` (`status`);"
    );
    expect(output).not.toContain("WHERE status");
  });

  it("emits FULLTEXT indexes", () => {
    const output = sql(schema);
    expect(output).toContain(
      "CREATE FULLTEXT INDEX `users_body_fts_idx` ON `app`.`users` (`body`);"
    );
  });

  it("rejects full-text indexes over expressions", () => {
    expect(() =>
      sql(`
namespace app:
  entity users @index(lower(body), fulltext: true):
    id: int @pk
    body: text
`)
    ).toThrow(/full-text.*expression/i);
  });

  it("derives names for advanced indexes", () => {
    const output = sql(`
namespace app:
  entity users @index(lower(email)) @index(body, fulltext: true):
    id: int @pk
    email: text
    body: text
`);

    expect(output).toContain(
      "CREATE INDEX `users_lower_email_idx` ON `app`.`users` ((lower(email)));"
    );
    expect(output).toContain(
      "CREATE FULLTEXT INDEX `users_body_fts_idx` ON `app`.`users` (`body`);"
    );
  });
});
