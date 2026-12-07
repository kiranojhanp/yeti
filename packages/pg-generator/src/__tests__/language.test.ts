import { describe, it, expect } from "vitest";
import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function field(
  name: string,
  type: string,
  attributes: Attribute[] = [],
  extra: Partial<Field> = {}
): Field {
  return { name, type, attributes, ...extra };
}

function entity(
  name: string,
  fields: Field[],
  attributes: Attribute[] = []
): Entity {
  return { name, fields, attributes };
}

function namespace(name: string, entities: Entity[]): Namespace {
  return { name, entities, enums: [] };
}

describe("type arguments, arrays, and nullability", () => {
  it("emits parameterized types, arrays, and NOT NULL", () => {
    const ast = [
      namespace("app", [
        entity("t", [
          field("id", "serial", [{ name: "pk", params: [] }]),
          field("name", "varchar", [], {
            typeArgs: ["255"],
            nullability: "not_null",
          }),
          field("scores", "integer", [], { isArray: true }),
          field("amount", "numeric", [], { typeArgs: ["10", "2"] }),
          field("nickname", "text", [], { nullability: "nullable" }),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('"name" VARCHAR(255) NOT NULL');
    expect(sql).toContain('"scores" INTEGER[]');
    expect(sql).toContain('"amount" NUMERIC(10, 2)');
    expect(sql).toContain('"nickname" TEXT');
  });
});

describe("entity-level constraints, map, and note", () => {
  it("emits composite constraints and physical names", () => {
    const ast = [
      namespace("app", [
        entity(
          "bookings",
          [
            field("id", "integer", [{ name: "map", params: ["booking_id"] }]),
            field("country", "varchar"),
            field("booking_date", "date"),
            field("debt", "integer"),
            field("email", "varchar", [
              { name: "map", params: ["email_address"] },
              { name: "note", params: ["primary email"] },
            ]),
          ],
          [
            { name: "primary_key", params: ["id", "country"] },
            { name: "unique", params: ["country", "email"] },
            { name: "index", params: ["country"] },
            { name: "check", params: ["debt >= 0"] },
            { name: "map", params: ["bookings_tbl"] },
            { name: "note", params: ["bookings table"] },
          ]
        ),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('CREATE TABLE "app"."bookings_tbl"');
    expect(sql).toContain('PRIMARY KEY ("booking_id", "country")');
    expect(sql).toContain('UNIQUE ("country", "email_address")');
    expect(sql).toContain("CHECK (debt >= 0)");
    expect(sql).toContain('"email_address" VARCHAR(255)');
    expect(sql).toContain(
      'CREATE INDEX "bookings_tbl_country_idx" ON "app"."bookings_tbl" ("country");'
    );
    expect(sql).toContain(
      `COMMENT ON TABLE "app"."bookings_tbl" IS 'bookings table';`
    );
    expect(sql).toContain(
      `COMMENT ON COLUMN "app"."bookings_tbl"."email_address" IS 'primary email';`
    );
  });

  it("resolves mapped names in foreign keys", () => {
    const ast = [
      namespace("app", [
        entity(
          "users",
          [
            field("id", "serial", [
              { name: "pk", params: [] },
              { name: "map", params: ["user_id"] },
            ]),
          ],
          [{ name: "map", params: ["app_users"] }]
        ),
        entity("posts", [
          field("id", "serial", [{ name: "pk", params: [] }]),
          field("user_id", "integer", [
            { name: "fk", params: ["> users.id"] },
          ]),
        ]),
      ]),
    ];

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain('REFERENCES "app"."app_users" ("user_id")');
  });
});
