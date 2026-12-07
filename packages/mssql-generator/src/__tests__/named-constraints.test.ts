import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

const schema = `
namespace app:
  entity users @primary_key(id, region, name: 'users_pkey') @unique(email, name: 'users_email_key') @index(created_at, name: 'users_created_idx', clustered: true, sort: desc) @check('total >= 0', name: 'users_total_positive'):
    id: integer
    region: varchar
    email: varchar
    handle: varchar @unique(name: 'users_handle_key')
    created_at: timestamp
    total: numeric

  entity things:
    id: integer @pk(name: 'things_pkey')
`;

describe("SQL Server named constraints and index options", () => {
  it("uses custom names and a clustered index", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MSSQLGenerator().generateSQL(ast);

    expect(sql).toContain(
      "CONSTRAINT [users_pkey] PRIMARY KEY ([id], [region])"
    );
    expect(sql).toContain("CONSTRAINT [users_email_key] UNIQUE ([email])");
    expect(sql).toContain(
      "[handle] NVARCHAR(255) CONSTRAINT [users_handle_key] UNIQUE"
    );
    expect(sql).toContain(
      "CONSTRAINT [users_total_positive] CHECK (total >= 0)"
    );
    expect(sql).toContain(
      "CREATE CLUSTERED INDEX [users_created_idx] ON [app].[users] ([created_at] DESC);"
    );
  });
});
