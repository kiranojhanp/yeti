import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "@yeti-org/pg-generator";
import { migrateSource } from "../commands/migrate";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function sql(source: string) {
  return new PostgresGenerator().generateSQL(ast(source));
}

describe("migrateSource", () => {
  it("migrates an inline foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade, map: 'posts_author_fk')
`;

    const result = migrateSource(source);

    expect(result.ok).toBe(true);
    expect(result.migrated).toBe(1);
    expect(result.code).toContain(
      "ref posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']"
    );
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("uses the one-to-one operator for a unique foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer! @unique @fk(> users.id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref users.id - profiles.user_id");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a composite body foreign key", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    id: serial @pk
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref order_items.(order_id, region) > orders.(id, region) [onDelete: cascade]"
    );
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("uses the one-to-one operator for a unique composite key", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @unique(order_id, region)
    @fk((order_id, region), > orders.(id, region))
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref orders.(id, region) - order_items.(order_id, region)"
    );
    expect(sql(result.code)).toBe(sql(source));
  });
});
