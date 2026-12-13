import { describe, expect, it } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import type { Namespace } from "@yeti-org/parse";
import { formatAst, formatSource } from "../index";

function format(source: string) {
  const result = formatSource(source);
  expect(result.errors).toEqual([]);
  return result.code;
}

describe("view formatting", () => {
  it("formats view attributes and a multiline body", () => {
    const code = format(`
namespace app:
  view active_users @map('active_users_v') @note('Live rows'):
    sql('''
      SELECT id, email
      FROM app.users
      WHERE active
    ''')
    id: integer!
`);

    expect(code).toContain(
      "view active_users @map('active_users_v') @note('Live rows'):"
    );
    expect(code).toContain("    sql('''");
    expect(code).toContain("      SELECT id, email");
    expect(code).toContain("    ''')");
  });

  it("formats a view without a sql body", () => {
    const code = format(`
namespace app:
  view existing_view:
    id: integer!
`);

    expect(code).toContain("  view existing_view:");
    expect(code).not.toContain("sql(");
  });
});

describe("trailing comments", () => {
  it("keeps trailing comments after a refs block", () => {
    const code = format(`
namespace app:
  entity users:
    id: serial @pk
  ref posts_author {
    users.id > users.id
    # trailing one
    # trailing two
  }
`);

    expect(code).toContain("# trailing one");
    expect(code).toContain("# trailing two");
  });

  it("keeps trailing comments on declarations", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [
          {
            name: "role",
            values: ["admin"],
            trailingComments: [{ text: "enum tail" }],
          },
        ],
        entities: [
          {
            name: "users",
            fields: [
              {
                name: "id",
                type: "serial",
                attributes: [{ name: "pk", params: [] }],
              },
            ],
            trailingComments: [{ text: "entity tail" }],
          },
        ],
        partials: [
          {
            name: "audit",
            fields: [],
            trailingComments: [{ text: "partial tail" }],
          },
        ],
        types: [
          {
            kind: "composite",
            name: "address",
            fields: [],
            trailingComments: [{ text: "type tail" }],
          },
        ],
        views: [
          {
            name: "active_users",
            sql: "SELECT 1",
            fields: [],
            trailingComments: [{ text: "view tail" }],
          },
        ],
        trailingComments: [{ text: "namespace tail" }],
      },
    ];

    const code = formatAst(ast);

    expect(code).toContain("# enum tail");
    expect(code).toContain("# entity tail");
    expect(code).toContain("# partial tail");
    expect(code).toContain("# type tail");
    expect(code).toContain("# view tail");
    expect(code).toContain("# namespace tail");
  });
});

describe("partial includes", () => {
  it("formats an included partial", () => {
    const code = format(`
namespace app:
  partial audit:
    created_at: timestamp!
  partial timestamps:
    ~audit
    updated_at: timestamp!
`);

    expect(code).toContain("    ~audit");
  });
});

describe("primary key rendering", () => {
  it("omits not-null markers on pk and composite pk fields", () => {
    const code = format(`
namespace app:
  entity single:
    id: serial! @pk
  entity composite @primary_key(id, country):
    id: integer!
    country: varchar!
    label: text!
`);

    expect(code).toContain("id: serial @pk");
    expect(code).toContain("country: varchar");
    expect(code).toContain("label: text!");
  });
});

describe("quoted identifiers", () => {
  it("quotes names that are not plain identifiers", () => {
    const code = format(`
namespace app:
  entity "a""b":
    id: serial @pk
    "user name": text
    "true": boolean
`);

    expect(code).toContain('entity "a""b":');
    expect(code).toContain('"user name": text');
    expect(code).toContain('"true": boolean');
  });
});

describe("ref formatting", () => {
  it("formats namespace-qualified and composite endpoints", () => {
    const code = format(`
namespace app:
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > auth.users.id
  ref posts.(id, author_id) > auth.users.(id, id)
`);

    expect(code).toContain("ref posts.author_id > auth.users.id");
    expect(code).toContain("ref posts.(id, author_id) > auth.users.(id, id)");
  });
});

describe("type aliases", () => {
  it("formats type arguments and arrays together", () => {
    const code = format(`
namespace app:
  type codes = varchar(10)[]
  type plain = text
`);

    expect(code).toContain("type codes = varchar(10)[]");
    expect(code).toContain("type plain = text");
  });
});

describe("default value formatting", () => {
  it("keeps SQL keywords and quotes plain identifiers", () => {
    const code = format(`
namespace app:
  entity t:
    id: serial @pk
    a: timestamp @default(CURRENT_TIMESTAMP)
    b: text @default(some_identifier)
`);

    expect(code).toContain("@default(CURRENT_TIMESTAMP)");
    expect(code).toContain("@default('some_identifier')");
  });

  it("quotes native type parameters that arrive as strings", () => {
    const code = format(`
namespace app:
  entity t:
    id: serial @pk
    a: text @db.VarChar('255')
`);

    expect(code).toContain("@db.VarChar('255')");
  });
});

describe("index and attribute ordering", () => {
  it("formats bare identifier index columns and keyword attributes", () => {
    const code = format(`
namespace app:
  entity t @index(email):
    id: serial @pk
    email: text @length(1, 20) @unique
`);

    expect(code).toContain("@index(email)");
    expect(code).toContain("@unique @length(1, 20)");
  });
});

describe("attributes without parser-provided kinds", () => {
  it("falls back to value heuristics when formatting defaults", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            attributes: [
              {
                name: "primary_key",
                params: ["lower(email)"],
                paramKinds: ["expression"],
              },
              { name: "unique", params: ["lower(email)"] },
            ],
            fields: [
              { name: "id", type: "serial", attributes: [] },
              {
                name: "integer_value",
                type: "integer",
                attributes: [
                  { name: "default", params: ["42"] },
                ],
              },
              {
                name: "scientific_value",
                type: "numeric",
                attributes: [
                  { name: "default", params: ["1.2e3"] },
                ],
              },
              {
                name: "boolean_value",
                type: "boolean",
                attributes: [
                  { name: "default", params: ["true"] },
                ],
              },
              {
                name: "keyword",
                type: "timestamp",
                attributes: [
                  { name: "default", params: ["now()"] },
                ],
              },
              {
                name: "sql_keyword",
                type: "timestamp",
                attributes: [
                  { name: "default", params: ["CURRENT_TIMESTAMP"] },
                ],
              },
              {
                name: "function_value",
                type: "text",
                attributes: [
                  { name: "default", params: ["dbgenerated(now())"] },
                ],
              },
              {
                name: "url_value",
                type: "text",
                attributes: [
                  { name: "default", params: ["https://example.com"] },
                ],
              },
              {
                name: "plain_value",
                type: "text",
                attributes: [
                  { name: "default", params: ["hello"] },
                ],
              },
              {
                name: "identifier_keyword",
                type: "date",
                attributes: [
                  {
                    name: "default",
                    params: ["CURRENT_DATE"],
                    paramKinds: ["identifier"],
                  },
                ],
              },
              {
                name: "identifier_value",
                type: "text",
                attributes: [
                  {
                    name: "default",
                    params: ["some_identifier"],
                    paramKinds: ["identifier"],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    const code = formatAst(ast);

    expect(code).toContain("@primary_key(lower(email)) @unique(lower(email))");
    expect(code).toContain("@default(42)");
    expect(code).toContain("@default(1.2e3)");
    expect(code).toContain("@default(true)");
    expect(code).toContain("@default(now())");
    expect(code).toContain("@default(CURRENT_TIMESTAMP)");
    expect(code).toContain("@default(dbgenerated(now()))");
    expect(code).toContain("@default(https://example.com)");
    expect(code).toContain("@default('hello')");
    expect(code).toContain("@default(CURRENT_DATE)");
    expect(code).toContain("@default('some_identifier')");
  });
});

describe("doc comments with blank lines", () => {
  it("keeps blank doc lines empty", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        docComment: "Users.\n\nOne row per person.",
        entities: [],
      },
    ];

    expect(formatAst(ast)).toContain(
      "/// Users.\n///\n/// One row per person.\nnamespace app:"
    );
  });
});

describe("sorting and composite keys", () => {
  it("sorts known attributes before unknown ones", () => {
    const code = format(`
namespace app:
  entity t:
    id: serial @pk
    email: text @unique @bogus @length(1, 20)
`);

    expect(code).toContain("@unique @bogus");
  });

  it("ignores non-primary-key body attributes when caching the key", () => {
    const code = format(`
namespace app:
  entity t @primary_key(id) @note('rows'):
    id: integer!
    label: text!
`);

    expect(code).toContain("id: integer");
    expect(code).toContain("label: text");
  });
});

describe("comments without text", () => {
  it("renders bare leading and inline comments", () => {
    const ast: Namespace[] = [
      {
        name: "app",
        enums: [],
        comments: [{ text: "" }],
        entities: [
          {
            name: "t",
            fields: [
              {
                name: "id",
                type: "serial",
                attributes: [{ name: "pk", params: [] }],
                trailingComment: { text: "" },
              },
            ],
          },
        ],
      },
    ];

    const code = formatAst(ast);

    expect(code).toContain("#\nnamespace app:");
    expect(code).toContain("id: serial @pk #");
  });
});
