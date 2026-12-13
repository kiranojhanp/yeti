import { describe, it, expect } from "vitest";
import type { Namespace } from "@yeti-org/parse";
import { MSSQLGenerator } from "../index";

function generate(ast: Namespace[]): string {
  return new MSSQLGenerator().generateSQL(ast);
}

describe("SQL Server enum columns", () => {
  it("applies field attributes, nullability, and CHECK constraints", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [
          {
            name: "role",
            values: ["member", "admin"],
            members: [
              { name: "member", attributes: [] },
              { name: "admin", map: "ADMIN", attributes: [] },
            ],
          },
        ],
        entities: [
          {
            name: "users",
            fields: [
              {
                name: "role",
                type: "role",
                nullability: "not_null",
                attributes: [
                  {
                    name: "default",
                    params: ["member"],
                    paramKinds: ["string"],
                  },
                  { name: "unique", params: [] },
                  { name: "note", params: ["Role"] },
                ],
              },
            ],
          },
        ],
      },
    ];

    const sql = generate(ast);

    expect(sql).toContain(
      "[role] NVARCHAR(255) DEFAULT 'member' UNIQUE CHECK ([role] IN ('member', 'ADMIN')) NOT NULL"
    );
  });

  it("rejects enums with no values", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [{ name: "empty", values: [] }],
        entities: [
          {
            name: "t",
            fields: [{ name: "status", type: "empty", attributes: [] }],
          },
        ],
      },
    ];

    expect(() => generate(ast)).toThrow(/must define at least one value/);
  });
});

describe("SQL Server extended properties", () => {
  it("omits extended properties when no note exists", () => {
    const sql = generate([
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            fields: [{ name: "id", type: "integer", attributes: [] }],
          },
        ],
      },
    ]);

    expect(sql).not.toContain("sp_addextendedproperty");
  });

  it("escapes quotes in schema, table, column, and note values", () => {
    const ast: Namespace[] = [
      {
        name: "we'ird",
        enums: [],
        entities: [
          {
            name: "t",
            attributes: [{ name: "map", params: ["ta'ble"] }],
            fields: [
              {
                name: "c",
                type: "text",
                attributes: [
                  { name: "map", params: ["co'lumn"] },
                  { name: "note", params: ["O'Brien"] },
                ],
              },
            ],
          },
        ],
      },
    ];

    const sql = generate(ast);

    expect(sql).toContain("@value = N'O''Brien',");
    expect(sql).toContain("@level0name = N'we''ird',");
    expect(sql).toContain("@level1name = N'ta''ble',");
    expect(sql).toContain("@level2name = N'co''lumn';");
  });

  it("uses doc comments for table notes and @note for columns", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            docComment: "Table docs",
            fields: [
              {
                name: "a",
                type: "text",
                docComment: "Column docs",
                attributes: [],
              },
              {
                name: "b",
                type: "text",
                attributes: [{ name: "note", params: ["Explicit"] }],
              },
            ],
          },
        ],
      },
    ];

    const sql = generate(ast);

    expect(sql).toContain("@value = N'Table docs'");
    expect(sql).toContain("@level2name = N'a';");
    expect(sql).toContain("@value = N'Explicit'");
    expect(sql).toContain("@level2name = N'b';");
  });
});
