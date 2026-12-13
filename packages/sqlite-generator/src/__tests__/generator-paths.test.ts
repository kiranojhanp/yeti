import { describe, it, expect } from "vitest";
import type { Namespace } from "@yeti-org/parse";
import { SQLiteGenerator } from "../index";

function generate(ast: Namespace[]): string {
  return new SQLiteGenerator().generateSQL(ast);
}

describe("SQLite inline foreign keys", () => {
  it("resolves mapped target table and column names", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "users",
            attributes: [{ name: "map", params: ["app_users"] }],
            fields: [
              {
                name: "id",
                type: "serial",
                attributes: [
                  { name: "pk", params: [] },
                  { name: "map", params: ["user_id"] },
                ],
              },
            ],
          },
          {
            name: "posts",
            attributes: [],
            fields: [
              {
                name: "author",
                type: "integer",
                attributes: [
                  {
                    name: "fk",
                    params: ["> users.id", "onDelete: cascade", "onUpdate: restrict"],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    const sql = generate(ast);

    expect(sql).toContain(
      'FOREIGN KEY ("author") REFERENCES "app_users" ("user_id") ON DELETE CASCADE ON UPDATE RESTRICT'
    );
  });

  it("defaults to SET NULL and keeps an unresolved target name", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "posts",
            fields: [
              {
                name: "ghost_id",
                type: "integer",
                attributes: [{ name: "fk", params: ["> ghosts.id"] }],
              },
            ],
          },
        ],
      },
    ];

    expect(generate(ast)).toContain(
      'FOREIGN KEY ("ghost_id") REFERENCES "ghosts" ("id") ON DELETE SET NULL'
    );
  });

  it("ignores foreign key attributes without parameters", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            fields: [
              {
                name: "x",
                type: "integer",
                attributes: [{ name: "fk", params: [] }],
              },
            ],
          },
        ],
      },
    ];

    expect(generate(ast)).not.toContain("FOREIGN KEY");
  });

  it("rejects a foreign key without a reference", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            fields: [
              {
                name: "x",
                type: "integer",
                attributes: [{ name: "fk", params: ["onDelete: cascade"] }],
              },
            ],
          },
        ],
      },
    ];

    expect(() => generate(ast)).toThrow(
      /Foreign key on "t.x" is missing a reference/
    );
  });
});

describe("SQLite enum columns", () => {
  it("keeps enum attributes and adds the CHECK constraint", () => {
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
                  { name: "default", params: ["member"], paramKinds: ["string"] },
                ],
              },
            ],
          },
        ],
      },
    ];

    const sql = generate(ast);

    expect(sql).toContain(
      `"role" TEXT DEFAULT 'member' NOT NULL CHECK ("role" IN ('member', 'ADMIN'))`
    );
  });
});
