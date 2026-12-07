import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { YetiParser } from "@yeti-org/parse";
import { SQLiteDialect, SQLiteGenerator } from "../index";

const schema = `namespace app:
  entity users:
    id: serial @pk
    email: varchar @unique @index
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id, onDelete: cascade)
    status: status

  enum status:
    draft
    published`;

describe("SQLite generator", () => {
  const { ast, errors } = new YetiParser(schema).parse();
  const sql = new SQLiteGenerator().generateSQL(ast);

  it("parses without errors", () => {
    expect(errors).toEqual([]);
  });

  it("emits SQLite-specific SQL", () => {
    expect(sql).toContain("PRAGMA foreign_keys = ON;");
    expect(sql).toContain('"id" INTEGER PRIMARY KEY AUTOINCREMENT');
    expect(sql).toContain('"email" TEXT UNIQUE');
    expect(sql).toContain(`CHECK ("status" IN ('draft', 'published'))`);
    expect(sql).toContain(
      'FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE'
    );
    expect(sql).toContain(
      'CREATE INDEX "users_email_idx" ON "users" ("email");'
    );
  });

  it("applies cleanly to an in-memory database", () => {
    const db = new Database(":memory:");
    db.exec(sql);

    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
      )
      .all() as Array<{ name: string }>;
    expect(
      tables
        .map((table) => table.name)
        .filter((name) => !name.startsWith("sqlite_"))
    ).toEqual(["posts", "users"]);

    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
      .all() as Array<{ name: string }>;
    expect(indexes.length).toBeGreaterThan(0);

    db.close();
  });

  it("honors typed default params", () => {
    const dialect = new SQLiteDialect();

    expect(dialect.generateDefaultConstraint("null", "string")).toBe(
      "DEFAULT 'null'"
    );
    expect(dialect.generateDefaultConstraint("true", "boolean")).toBe(
      "DEFAULT 1"
    );
    expect(dialect.generateDefaultConstraint("uuid()", "expression")).toBe(
      "DEFAULT (uuid())"
    );
  });

  it("rejects empty enums", () => {
    const ast2 = [
      {
        name: "app",
        entities: [
          {
            name: "t",
            fields: [{ name: "x", type: "empty", attributes: [] }],
          },
        ],
        enums: [{ name: "empty", values: [] }],
      },
    ];

    expect(() => new SQLiteGenerator().generateSQL(ast2 as any)).toThrow(
      /must define at least one value/
    );
  });
});

describe("composite foreign keys", () => {
  it("skips composite foreign keys", () => {
    const { ast: parsed, errors } = new YetiParser(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region))
`).parse();

    expect(errors).toEqual([]);
    const sql = new SQLiteGenerator().generateSQL(parsed);
    expect(sql).not.toContain("FOREIGN KEY");
  });
});
