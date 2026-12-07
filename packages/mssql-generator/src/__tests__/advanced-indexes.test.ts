import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new MSSQLGenerator().generateSQL(ast);
}

const schema = `
namespace app:
  entity users @index(created_at: desc, id: asc, name: 'users_created_id_idx') @index(status, where: 'status is not null', name: 'users_active_idx'):
    id: int @pk
    created_at: datetime2
    status: varchar
`;

describe("advanced indexes", () => {
  it("supports per-column sort", () => {
    const output = sql(schema);
    expect(output).toContain(
      "CREATE INDEX [users_created_id_idx] ON [app].[users] ([created_at] DESC, [id] ASC);"
    );
  });

  it("emits filtered indexes", () => {
    const output = sql(schema);
    expect(output).toContain(
      "CREATE INDEX [users_active_idx] ON [app].[users] ([status]) WHERE status is not null;"
    );
  });

  it("rejects expression indexes", () => {
    expect(() =>
      sql(`
namespace app:
  entity users @index(lower(email)):
    id: int @pk
    email: varchar
`)
    ).toThrow(/expression/i);
  });

  it("rejects full-text indexes", () => {
    expect(() =>
      sql(`
namespace app:
  entity users @index(body, fulltext: true):
    id: int @pk
    body: varchar
`)
    ).toThrow(/full-text/i);
  });
});
