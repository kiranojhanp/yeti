import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

const schema = `
namespace app:
  entity users @primary_key(id, region, name: 'users_pkey') @unique(email, name: 'users_email_key') @index(created_at, name: 'users_created_idx', type: hash, sort: desc) @index(email, name: 'users_email_idx', length: 12) @check('total >= 0', name: 'users_total_positive'):
    id: integer
    region: varchar
    email: varchar
    handle: varchar @unique(name: 'users_handle_key')
    created_at: timestamp
    total: numeric

  entity things:
    id: integer @pk(name: 'things_pkey')
`;

describe("MySQL named constraints and index options", () => {
  it("uses custom names, index types, sort, and prefix length", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new MySQLGenerator().generateSQL(ast);

    expect(sql).toContain(
      "CONSTRAINT `users_pkey` PRIMARY KEY (`id`, `region`)"
    );
    expect(sql).toContain("CONSTRAINT `users_email_key` UNIQUE (`email`)");
    expect(sql).toContain(
      "`handle` VARCHAR(255) CONSTRAINT `users_handle_key` UNIQUE"
    );
    expect(sql).toContain(
      "CONSTRAINT `users_total_positive` CHECK (total >= 0)"
    );
    expect(sql).toContain(
      "CREATE INDEX `users_created_idx` USING HASH ON `app`.`users` (`created_at` DESC);"
    );
    expect(sql).toContain(
      "CREATE INDEX `users_email_idx` ON `app`.`users` (`email`(12));"
    );
  });
});
