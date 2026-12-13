import { describe, it, expect } from "vitest";
import type {
  Attribute,
  Entity,
  Field,
  Namespace,
  Ref,
  View,
} from "@yeti-org/parse";
import {
  quoteString,
  renderIdentifier,
  renderSchema,
} from "../render";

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
  attributes: Attribute[] = [],
  extra: Partial<Entity> = {}
): Entity {
  return { name, fields, attributes, ...extra };
}

function namespace(overrides: Partial<Namespace> = {}): Namespace {
  return {
    name: "app",
    entities: [],
    enums: [],
    ...overrides,
  };
}

describe("renderSchema", () => {
  it("omits the generated header when requested", () => {
    const source = renderSchema([namespace()], { header: false });

    expect(source.startsWith("namespace app:")).toBe(true);
  });

  it("renders composite types", () => {
    const source = renderSchema([
      namespace({
        types: [
          {
            kind: "composite",
            name: "address",
            fields: [
              field("street", "text"),
              field("zip", "varchar", [], { typeArgs: ["10"] }),
            ],
          },
          {
            kind: "enum",
            name: "ignored",
            members: [],
          },
        ] as Namespace["types"],
      }),
    ]);

    expect(source).toContain("type address:\n    street: text\n    zip: varchar(10)");
    expect(source).not.toContain("type ignored");
  });

  it("renders enum members with sorted attributes and synthesized members", () => {
    const source = renderSchema([
      namespace({
        enums: [
          {
            name: "role",
            values: ["member", "admin"],
            members: [
              {
                name: "member",
                attributes: [],
              },              {
                name: "admin",
                attributes: [
                  { name: "note", params: ["Full access"] },
                  { name: "map", params: ["ADMIN"] },
                ],
              },
              {
                name: "owner",
                attributes: [
                  { name: "check", params: ["name: owner_check"] },
                  { name: "index", params: ["map: owner_idx"] },
                ],
              },
              {
                name: "guest",
                attributes: [
                  { name: "unique", params: ["name: guest_key"] },
                  { name: "primary_key", params: ["map: guest_pk"] },
                  { name: "note", params: ["map: not_an_option"] },
                ],
              },
            ],
          },
          { name: "state", values: ["on", "off"] },
        ],
      }),
    ]);

    expect(source).toContain("enum role:\n    member\n    admin @map('ADMIN') @note('Full access')");
    expect(source).toContain(
      "owner @check(name: 'owner_check') @index(map: 'owner_idx')"
    );
    expect(source).toContain(
      "guest @note('map: not_an_option') @unique(name: 'guest_key') @primary_key(map: 'guest_pk')"
    );
    expect(source).toContain("enum state:\n    on\n    off");
  });

  it("renders entities, fields, and body attributes in order", () => {
    const source = renderSchema([
      namespace({
        entities: [
          entity(
            "users",
            [
              field("id", "serial", [{ name: "pk", params: [] }], {
                nullability: "not_null",
              }),
              field("email", "varchar", [], {
                typeArgs: ["255"],
                nullability: "not_null",
                attributes: [
                  { name: "unique", params: [] },
                  { name: "index", params: [] },
                  { name: "default", params: ["x"] },
                  { name: "note", params: ["Login"] },
                ],
              }),
              field("tags", "text", [], {
                isArray: true,
                nullability: "not_null",
              }),
              field("nickname", "text", [], {
                attributes: [{ name: "map", params: ["nick"] }],
              }),
            ],
            [
              { name: "check", params: ["id > 0"] },
              { name: "primary_key", params: ["id"] },
            ],
            { bodyAttributes: [{ name: "index", params: ["email"] }] }
          ),
        ],
      }),
    ]);

    expect(source).toContain(
      "entity users @primary_key(id) @check('id > 0'):"
    );
    expect(source).toContain("id: serial @pk");
    expect(source).toContain(
      "email: varchar(255)! @unique @index @default('x') @note('Login')"
    );
    expect(source).toContain("tags: text[]!");
    expect(source).toContain("nickname: text @map('nick')");
    expect(source).toContain("    @index(email)");
  });

  it("renders an entity without an attributes property", () => {
    const source = renderSchema([
      namespace({
        entities: [
          {
            name: "bare",
            fields: [field("id", "integer", [], { nullability: "not_null" })],
          } as Entity,
        ],
      }),
    ]);

    expect(source).toContain("entity bare:\n    id: integer!");
  });

  it("suppresses the not-null marker for entity primary key fields", () => {
    const source = renderSchema([
      namespace({
        entities: [
          entity(
            "pairs",
            [
              field("a", "integer", [], { nullability: "not_null" }),
              field("b", "integer"),
            ],
            [{ name: "primary_key", params: ["a"] }]
          ),
        ],
      }),
    ]);

    expect(source).toContain("entity pairs @primary_key(a):");
    expect(source).toContain("    a: integer");
    expect(source).not.toContain("a: integer!");
  });

  it("renders views with and without sql and fields", () => {
    const views: View[] = [
      {
        name: "simple",
        fields: [field("id", "integer")],
        attributes: [
          { name: "note", params: ["ignored"] },
          { name: "map", params: ["simple_v"] },
        ],
        sql: "SELECT 1 AS id",
      },
      {
        name: "multi",
        fields: [],
        attributes: [],
        sql: "SELECT 1\nFROM t   \nWHERE x = 1",
      },
      {
        name: "no_sql",
        fields: [field("id", "integer", [], { typeArgs: ["3"] })],
        attributes: [],
      },
    ];

    const source = renderSchema([namespace({ views })]);

    expect(source).toContain(
      "view simple @map('simple_v'):\n    sql('SELECT 1 AS id')\n    id: integer"
    );
    expect(source).toContain("view multi:\n    sql('''");
    expect(source).toContain("      SELECT 1");
    expect(source).toContain("      FROM t");
    expect(source).toContain("    ''')");
    expect(source).toContain("view no_sql:\n    id: integer(3)");
  });

  it("renders views without an attributes property", () => {
    const source = renderSchema([
      namespace({
        views: [
          {
            name: "plain",
            fields: [
              field("tags", "text", [], {
                isArray: true,
                nullability: "not_null",
              }),
            ],
          } as View,
        ],
      }),
    ]);

    expect(source).toContain("view plain:\n    tags: text[]!");
  });

  it("renders named and unnamed refs with composite endpoints and settings", () => {
    const refs: Ref[] = [
      {
        name: "PostAuthor",
        operator: ">",
        left: { table: "posts", columns: ["author_id", "region"] },
        right: { namespace: "auth", table: "users", columns: ["id"] },
        attributes: [
          {
            name: "ref",
            params: ["name: posts_fk", "map: posts_map", "onDelete: cascade"],
          },
        ],
      },
      {
        operator: ">",
        left: { table: "a", columns: ["x"] },
        right: { table: "b", columns: ["y", "z"] },
      },
    ];

    const source = renderSchema([namespace({ refs })]);

    expect(source).toContain(
      "ref PostAuthor: posts.(author_id, region) > auth.users.id [name: 'posts_fk', map: 'posts_map', onDelete: cascade]"
    );
    expect(source).toContain("ref a.x > b.(y, z)");
    expect(source).not.toContain("ref a.x > b.(y, z) [");
  });

  it("renders attributes without params and with all param kinds", () => {
    const source = renderSchema([
      namespace({
        entities: [
          entity("t", [
            field("id", "integer", [
              { name: "pk", params: [] },
              { name: "default", params: ["42"] },
            ]),
          ]),
          entity(
            "u",
            [
              field("a", "text", [
                { name: "check", params: ["a > 0"] },
                { name: "renamed_from", params: ["old_a"] },
                { name: "custom", params: ["x"] },
                { name: "fk", params: ["> users.id", "map: fk_map"] },
              ]),
            ],
            [
              {
                name: "unique",
                params: ["a"],
                paramKinds: ["identifier"],
              },
            ]
          ),
        ],
      }),
    ]);

    expect(source).toContain("id: integer @pk");
    expect(source).toContain("@default(42)");
    expect(source).toContain("@check('a > 0')");
    expect(source).toContain("@renamed_from('old_a')");
    expect(source).toContain("@custom('x')");
    expect(source).toContain("@fk(> users.id, map: 'fk_map')");
    expect(source).toContain("@unique(a)");
  });

  it.each([
    ["0", "0"],
    ["3.14", "3.14"],
    ["true", "true"],
    ["false", "false"],
    ["null", "null"],
    ["now()", "now()"],
    ["current_timestamp()", "current_timestamp()"],
    ["CURRENT_DATE", "CURRENT_DATE"],
    ["CURRENT_TIME", "CURRENT_TIME"],
    ["gen_random_uuid()", "gen_random_uuid()"],
    ["https://example.com/x", "https://example.com/x"],
    ["hello", "'hello'"],
    ["it's", "'it\\'s'"],
    ["back\\slash", "'back\\\\slash'"],
  ])("renders default %s as %s", (value, expected) => {
    const source = renderSchema([
      namespace({
        entities: [
          entity("t", [field("x", "text", [{ name: "default", params: [value] }])]),
        ],
      }),
    ]);

    expect(source).toContain(`@default(${expected})`);
  });
});

describe("renderIdentifier", () => {
  it("keeps plain identifiers", () => {
    expect(renderIdentifier("users")).toBe("users");
  });

  it("quotes keywords and invalid identifiers", () => {
    expect(renderIdentifier("entity")).toBe('"entity"');
    expect(renderIdentifier("user name")).toBe('"user name"');
    expect(renderIdentifier('a"b')).toBe('"a""b"');
  });
});

describe("quoteString", () => {
  it("escapes backslashes and quotes", () => {
    expect(quoteString("it's")).toBe("'it\\'s'");
    expect(quoteString("a\\b")).toBe("'a\\\\b'");
  });
});
