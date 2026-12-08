import { describe, it, expect } from "vitest";
import type { Attribute, Entity, Enum, Field, Namespace } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function field(
  name: string,
  type: string,
  attributes: Attribute[] = []
): Field {
  return { name, type, attributes };
}

function entity(name: string, fields: Field[]): Entity {
  return { name, fields };
}

function namespace(
  name: string,
  entities: Entity[] = [],
  enums: Enum[] = []
): Namespace {
  return { name, entities, enums };
}

describe("cross-namespace foreign keys", () => {
  it("references the target namespace", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("posts", [
          field("user_id", "integer", [
            { name: "fk", params: ["> auth.users.id"] },
          ]),
        ]),
      ]),
      namespace("auth", [
        entity("users", [
          field("id", "serial", [{ name: "pk", params: [] }]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('REFERENCES "auth"."users" ("id")');
    expect(sql.indexOf('CREATE TABLE "auth"."users"')).toBeLessThan(
      sql.indexOf('ALTER TABLE "app"."posts"')
    );
  });

  it("resolves an unqualified reference to a unique imported entity", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("posts", [
          field("user_id", "integer", [
            { name: "fk", params: ["> users.id"] },
          ]),
        ]),
      ]),
      namespace("auth", [
        entity("users", [
          field("id", "serial", [{ name: "pk", params: [] }]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('REFERENCES "auth"."users" ("id")');
  });

  it("keeps same-namespace references working", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("posts", [
          field("user_id", "integer", [
            { name: "fk", params: ["> users.id"] },
          ]),
        ]),
        entity("users", [
          field("id", "serial", [{ name: "pk", params: [] }]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('REFERENCES "app"."users" ("id")');
  });

  it("throws on malformed references", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("posts", [
          field("user_id", "integer", [{ name: "fk", params: ["> users"] }]),
        ]),
      ]),
    ];

    expect(() => new PostgresGenerator().generateSQL(ast)).toThrow(
      /Invalid foreign key reference/
    );
  });
});

describe("referential actions", () => {
  it("supports onDelete and onUpdate", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("posts", [
          field("user_id", "integer", [
            {
              name: "fk",
              params: [
                "> users.id",
                "onDelete: cascade",
                "onUpdate: no_action",
              ],
            },
          ]),
        ]),
        entity("users", [
          field("id", "serial", [{ name: "pk", params: [] }]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain("ON DELETE CASCADE ON UPDATE NO ACTION");
  });

  it("normalizes set_null", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("posts", [
          field("user_id", "integer", [
            { name: "fk", params: ["> users.id", "onDelete: set_null"] },
          ]),
        ]),
        entity("users", [
          field("id", "serial", [{ name: "pk", params: [] }]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain("ON DELETE SET NULL");
  });

  it("throws on invalid actions", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("posts", [
          field("user_id", "integer", [
            { name: "fk", params: ["> users.id", "onDelete: explode"] },
          ]),
        ]),
        entity("users", [
          field("id", "serial", [{ name: "pk", params: [] }]),
        ]),
      ]),
    ];

    expect(() => new PostgresGenerator().generateSQL(ast)).toThrow(
      /Invalid onDelete value/
    );
  });
});

describe("field indexes", () => {
  it("emits @index as a standalone index", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("users", [
          field("email", "varchar", [{ name: "index", params: [] }]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain(
      'CREATE INDEX "users_email_idx" ON "app"."users" ("email");'
    );
  });

  it("does not emit @unique as a separate index", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("users", [
          field("email", "varchar", [{ name: "unique", params: [] }]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain("UNIQUE");
    expect(sql).not.toContain("CREATE INDEX");
  });
});

describe("enum and type resolution", () => {
  it("matches enum names case-insensitively", () => {
    const ast: Namespace[] = [
      namespace(
        "app",
        [entity("t", [field("status", "status")])],
        [{ name: "Status", values: ["active", "inactive"] }]
      ),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('CREATE TYPE "app"."Status" AS ENUM');
    expect(sql).toContain('"status" "app"."Status"');
  });

  it("throws for empty enums", () => {
    const ast: Namespace[] = [
      namespace("app", [], [{ name: "Empty", values: [] }]),
    ];

    expect(() => new PostgresGenerator().generateSQL(ast)).toThrow(
      /must define at least one value/
    );
  });

  it("maps common type aliases", () => {
    const ast: Namespace[] = [
      namespace("app", [
        entity("t", [
          field("a", "string"),
          field("b", "int"),
          field("c", "bool"),
          field("d", "datetime"),
          field("e", "uuid"),
          field("f", "bigserial"),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('"a" TEXT');
    expect(sql).toContain('"b" INTEGER');
    expect(sql).toContain('"c" BOOLEAN');
    expect(sql).toContain('"d" TIMESTAMP');
    expect(sql).toContain('"e" UUID');
    expect(sql).toContain('"f" BIGSERIAL');
  });
});
