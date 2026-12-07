import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("partials", () => {
  it("expands partial fields into the table", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updatedAt

  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    ~timestamps
`)
    );

    expect(sql).toContain(
      '"created_at" TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL'
    );
    expect(sql).toContain('"updated_at" TIMESTAMP NOT NULL');
    expect(sql).not.toContain("~timestamps");
  });

  it("expands foreign keys declared in a partial", () => {
    const sql = new PostgresGenerator().generateSQL(
      ast(`
namespace app:
  partial ownership:
    user_id: integer! @fk(> users.id, onDelete: cascade)

  entity posts:
    id: serial @pk
    ~ownership

  entity users:
    id: serial @pk
`)
    );

    expect(sql).toContain('"user_id" INTEGER NOT NULL');
    expect(sql).toContain(
      'ALTER TABLE "app"."posts" ADD CONSTRAINT "user_id" FOREIGN KEY ("user_id") REFERENCES "app"."users" ("id") ON DELETE CASCADE'
    );
  });
});
