import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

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
