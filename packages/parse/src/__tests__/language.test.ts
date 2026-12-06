import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { splitAttributeParams } from "../attribute";

function parseField(body: string) {
  const input = `namespace app:\n  entity t:\n    ${body}`;
  const { ast, errors } = new YetiParser(input).parse();
  return { field: ast[0]?.entities[0]?.fields[0], errors };
}

describe("type arguments and arrays", () => {
  test("parses varchar(255)", () => {
    const { field, errors } = parseField("name: varchar(255)");

    expect(errors).toEqual([]);
    expect(field?.type).toBe("varchar");
    expect(field?.typeArgs).toEqual(["255"]);
  });

  test("parses numeric(10, 2)", () => {
    const { field, errors } = parseField("amount: numeric(10, 2)");

    expect(errors).toEqual([]);
    expect(field?.typeArgs).toEqual(["10", "2"]);
  });

  test("parses arrays", () => {
    const { field, errors } = parseField("tags: text[]");

    expect(errors).toEqual([]);
    expect(field?.isArray).toBe(true);
  });

  test("combines arguments, arrays, and nullability", () => {
    const { field, errors } = parseField("scores: numeric(10, 2)[]!");

    expect(errors).toEqual([]);
    expect(field?.typeArgs).toEqual(["10", "2"]);
    expect(field?.isArray).toBe(true);
    expect(field?.nullability).toBe("not_null");
  });
});

describe("nullability", () => {
  test("parses explicit nullable fields", () => {
    const { field, errors } = parseField("nickname: text?");

    expect(errors).toEqual([]);
    expect(field?.nullability).toBe("nullable");
  });

  test("parses explicit not-null fields", () => {
    const { field, errors } = parseField("email: varchar!");

    expect(errors).toEqual([]);
    expect(field?.nullability).toBe("not_null");
  });

  test("supports @not_null and @null attributes", () => {
    expect(parseField("email: varchar @not_null").field?.nullability).toBe(
      "not_null"
    );
    expect(parseField("email: varchar @null").field?.nullability).toBe(
      "nullable"
    );
  });
});

describe("enum member attributes", () => {
  test("parses map and note on enum members", () => {
    const input = `
namespace app:
  enum role:
    member
    admin @map('ADMIN') @note('Full access')
    editor @map('EDT')
`.trim();

    const { ast, errors } = new YetiParser(input).parse();
    expect(errors).toEqual([]);

    const enumDef = ast[0]?.enums[0];
    expect(enumDef?.values).toEqual(["member", "admin", "editor"]);
    expect(enumDef?.members).toEqual([
      expect.objectContaining({ name: "member", attributes: [] }),
      expect.objectContaining({
        name: "admin",
        map: "ADMIN",
        note: "Full access",
      }),
      expect.objectContaining({ name: "editor", map: "EDT" }),
    ]);
  });

  test("supports quoted enum values with attributes", () => {
    const input = `
namespace app:
  enum status:
    "wait for validation" @map('WAIT')
    active
`.trim();

    const { ast, errors } = new YetiParser(input).parse();
    expect(errors).toEqual([]);

    expect(ast[0]?.enums[0]?.values).toEqual(["wait for validation", "active"]);
    expect(ast[0]?.enums[0]?.members?.[0]?.map).toBe("WAIT");
  });
});

describe("entity-level attributes", () => {
  test("parses composite constraints, map, and note", () => {
    const input = `
namespace app:
  entity bookings @primary_key(id, country) @unique(country, booking_date) @check('debt >= 0') @map('bookings_tbl') @note('bookings'):
    id: integer
    country: varchar
    booking_date: date
`.trim();

    const { ast, errors } = new YetiParser(input).parse();
    expect(errors).toEqual([]);

    const entity = ast[0]?.entities[0];
    expect(entity?.attributes?.map((attribute) => attribute.name)).toEqual([
      "primary_key",
      "unique",
      "check",
      "map",
      "note",
    ]);
    expect(entity?.attributes?.[0].params).toEqual(["id", "country"]);
    expect(entity?.attributes?.[2].params).toEqual(["debt >= 0"]);
  });

  test("parses field-level map and note", () => {
    const { field, errors } = parseField(
      "email: varchar @map('email_address') @note('primary email')"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes.map((attribute) => attribute.name)).toEqual([
      "map",
      "note",
    ]);
    expect(field?.attributes[0].params).toEqual(["email_address"]);
  });
});

describe("constraint and index options", () => {
  test("separates columns from named options", () => {
    const input = `
namespace app:
  entity users @primary_key(id, region, name: 'users_pkey') @unique(email, name: 'users_email_key') @index(created_at, name: 'users_created_idx', type: hash, sort: desc, length: 12, clustered: false) @check('total >= 0', name: 'users_total_positive'):
    id: integer
    region: varchar
    email: varchar
    created_at: timestamp
    total: numeric
`.trim();

    const { ast, errors } = new YetiParser(input).parse();
    expect(errors).toEqual([]);

    const entity = ast[0]?.entities[0];
    const attributes = entity?.attributes ?? [];
    const primary = attributes.find((attr) => attr.name === "primary_key")!;
    const unique = attributes.find((attr) => attr.name === "unique")!;
    const index = attributes.find((attr) => attr.name === "index")!;
    const check = attributes.find((attr) => attr.name === "check")!;

    expect(splitAttributeParams(primary)).toEqual({
      positional: ["id", "region"],
      options: { name: "users_pkey" },
    });
    expect(splitAttributeParams(unique)).toEqual({
      positional: ["email"],
      options: { name: "users_email_key" },
    });
    expect(splitAttributeParams(index)).toEqual({
      positional: ["created_at"],
      options: {
        name: "users_created_idx",
        type: "hash",
        sort: "desc",
        length: "12",
        clustered: "false",
      },
    });
    expect(splitAttributeParams(check)).toEqual({
      positional: ["total >= 0"],
      options: { name: "users_total_positive" },
    });
  });

  test("parses options on field constraints", () => {
    const { field, errors } = parseField(
      "email: varchar @unique(name: 'users_email_key') @index(name: 'users_email_idx', type: btree)"
    );

    expect(errors).toEqual([]);
    expect(splitAttributeParams(field!.attributes[0]!)).toEqual({
      positional: [],
      options: { name: "users_email_key" },
    });
    expect(splitAttributeParams(field!.attributes[1]!)).toEqual({
      positional: [],
      options: { name: "users_email_idx", type: "btree" },
    });
  });
});

describe("native type attributes", () => {
  test("parses dotted attribute names", () => {
    const { field, errors } = parseField(
      "price: decimal(10, 2) @db.Decimal(12, 4)"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0]?.name).toBe("db.Decimal");
    expect(field?.attributes[0]?.params).toEqual(["12", "4"]);
  });
});

describe("doc comments and multiline strings", () => {
  const source = `/// Application schema.
namespace app:
  /// Users.
  entity users:
    /// Login email.
    email: varchar @note('''
      Line one.
      Line two.
    ''')

  /// Roles.
  enum role:
    /// Full access.
    admin
`;

  test("attaches doc comments to declarations", () => {
    const { ast, errors } = new YetiParser(source).parse();
    expect(errors).toEqual([]);

    const namespace = ast[0]!;
    const entity = namespace.entities[0]!;
    const enumDef = namespace.enums[0]!;

    expect(namespace.docComment).toBe("Application schema.");
    expect(entity.docComment).toBe("Users.");
    expect(entity.fields[0]?.docComment).toBe("Login email.");
    expect(enumDef.docComment).toBe("Roles.");
    expect(enumDef.members?.[0]?.docComment).toBe("Full access.");
  });

  test("normalizes a triple-quoted note", () => {
    const { ast, errors } = new YetiParser(source).parse();
    expect(errors).toEqual([]);

    expect(ast[0]?.entities[0]?.fields[0]?.attributes[0]?.params[0]).toBe(
      "Line one.\nLine two."
    );
  });

  test("keeps hash comments as regular comments", () => {
    const { ast, errors } = new YetiParser(
      "namespace app:\n  # regular\n  entity users:\n    id: serial @pk\n"
    ).parse();
    expect(errors).toEqual([]);
    expect(ast[0]?.entities[0]?.docComment).toBeUndefined();
    expect(ast[0]?.entities[0]?.comments?.[0]?.text).toBe("regular");
  });
});
