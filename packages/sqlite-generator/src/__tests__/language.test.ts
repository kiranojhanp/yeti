import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { YetiParser } from "@yeti-org/parse";
import { SQLiteGenerator } from "../index";

describe("SQLite language depth", () => {
  it("emits type arguments, nullability, composite constraints, and maps", () => {
    const schema = `namespace app:
  entity bookings @primary_key(id, country) @unique(country) @check('debt >= 0') @map('bookings_tbl'):
    id: integer
    country: varchar(2)!
    debt: integer
    name: text? @map('display_name')`;

    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new SQLiteGenerator().generateSQL(ast);

    expect(sql).toContain('CREATE TABLE "bookings_tbl"');
    expect(sql).toContain('"country" TEXT(2) NOT NULL');
    expect(sql).toContain('"display_name" TEXT');
    expect(sql).toContain('PRIMARY KEY ("id", "country")');
    expect(sql).toContain('UNIQUE ("country")');
    expect(sql).toContain("CHECK (debt >= 0)");
    expect(sql).not.toContain("COMMENT ON");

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
    ).toEqual(["bookings_tbl"]);
    db.close();
  });

  it("rejects arrays because SQLite does not support them", () => {
    const ast = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            fields: [
              { name: "tags", type: "text", isArray: true, attributes: [] },
            ],
          },
        ],
      },
    ];

    expect(() => new SQLiteGenerator().generateSQL(ast as any)).toThrow(
      /Arrays are not supported/
    );
  });
});
