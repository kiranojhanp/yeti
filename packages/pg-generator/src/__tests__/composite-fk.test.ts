import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("composite foreign keys", () => {
  it("emits a tuple foreign key", () => {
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
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`)
    );

    expect(sql).toContain(
      'ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_order_id_region_fkey" FOREIGN KEY ("order_id", "region") REFERENCES "app"."orders" ("id", "region") ON DELETE CASCADE;'
    );
  });

  it("resolves an unqualified composite target to a unique imported entity", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace auth:
  entity accounts:
    id: integer!
    region: varchar!
    @primary_key(id, region)

namespace app:
  entity order_items:
    account_id: integer!
    region: varchar!
    @fk((account_id, region), > accounts.(id, region))
`)
    );

    expect(sql).toContain(
      'FOREIGN KEY ("account_id", "region") REFERENCES "auth"."accounts" ("id", "region")'
    );
  });

  it("uses a named constraint and namespace-qualified target", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace auth:
  entity accounts:
    id: integer!
    region: varchar!
    @primary_key(id, region)

namespace app:
  entity order_items:
    account_id: integer!
    region: varchar!
    @fk((account_id, region), > auth.accounts.(id, region), name: 'order_items_account_fk')
`)
    );

    expect(sql).toContain(
      'ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_account_fk" FOREIGN KEY ("account_id", "region") REFERENCES "auth"."accounts" ("id", "region")'
    );
  });
});
