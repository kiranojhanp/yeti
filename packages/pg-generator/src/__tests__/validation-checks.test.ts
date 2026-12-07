import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

function sql(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return new PostgresGenerator().generateSQL(ast);
}

describe("validation checks", () => {
  const schema = `
namespace app:
  entity users:
    id: serial @pk
    email: text @email
    name: text @length(2, 10)
    code: text @regex('^[a-z]+$')
    handle: text @startsWith('@')
    website: text @url
    token: uuid @uuid
    phone: varchar(32) @phone
    age: integer @gte(0) @lte(120)
    score: integer @gt(0) @lt(100)
    tags: text[] @length(1, 5)
    nickname: text @trim @lower
`;

  it("emits length, numeric, string, and regex checks", () => {
    const output = sql(schema);

    expect(output).toContain(
      'CONSTRAINT "users_name_length_check" CHECK (CHAR_LENGTH("name") >= 2 AND CHAR_LENGTH("name") <= 10)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_age_gte_check" CHECK ("age" >= 0)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_age_lte_check" CHECK ("age" <= 120)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_handle_startswith_check" CHECK (POSITION(\'@\' IN "handle") = 1)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_code_regex_check" CHECK ("code" ~ \'^[a-z]+$\')'
    );
    expect(output).toContain(
      'CONSTRAINT "users_email_email_check" CHECK ("email" ~ \'^[^@]+@[^@]+[.][^@]+$\')'
    );
    expect(output).toContain(
      'CONSTRAINT "users_tags_length_check" CHECK (CARDINALITY("tags") >= 1 AND CARDINALITY("tags") <= 5)'
    );
  });

  it("does not emit checks for transformations", () => {
    const output = sql(schema);

    expect(output).not.toContain('"nickname" = LOWER');
    expect(output).not.toContain('"nickname" = TRIM');
  });
});

describe("extended validation checks", () => {
  it("emits numeric, string, date, array, and cross-field checks", () => {
    const output = sql(`
namespace app:
  entity users:
    id: serial @pk
    age: integer @min(0) @max(120)
    score: integer @between(1, 10)
    count: integer @positive @int @multipleOf(2)
    eq_count: integer @compareField('count', '=')
    neq_count: integer @compareField('count', '<>')
    status: text @in('a', 'b')
    code: text @notBlank @equals('X')
    tags: text[] @minItems(1) @maxItems(5) @nonEmpty
    birthday: date @past
    start: date @beforeDate('2030-01-01')
    handle: text @slug
    ip: text @ipv4
    password: text @equalsField('confirm')
    confirm: text
    finish: date @afterField('birthday')
    role: text @requiredIf('status', 'active')
    phone: text
    email: text
    price: decimal(10, 2) @check('price >= 0')
`);

    expect(output).toContain(
      'CONSTRAINT "users_age_min_check" CHECK ("age" >= 0)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_score_between_check" CHECK ("score" BETWEEN 1 AND 10)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_count_positive_check" CHECK ("count" > 0)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_count_int_check" CHECK ("count" = FLOOR("count"))'
    );
    expect(output).toContain(
      'CONSTRAINT "users_count_multipleof_check" CHECK (MOD("count", 2) = 0)'
    );
    expect(output).toContain(
      "CONSTRAINT \"users_status_in_check\" CHECK (\"status\" IN ('a', 'b'))"
    );
    expect(output).toContain(
      'CONSTRAINT "users_code_notblank_check" CHECK (NOT ("code" ~ \'^[ \\t\\r\\n]*$\'))'
    );
    expect(output).toContain(
      'CONSTRAINT "users_code_equals_check" CHECK ("code" = \'X\')'
    );
    expect(output).toContain(
      'CONSTRAINT "users_tags_minitems_check" CHECK (CARDINALITY("tags") >= 1)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_tags_nonempty_check" CHECK (CARDINALITY("tags") >= 1)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_birthday_past_check" CHECK ("birthday" < CURRENT_TIMESTAMP)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_start_beforedate_check" CHECK ("start" < \'2030-01-01\')'
    );
    expect(output).toContain(
      'CONSTRAINT "users_password_equalsfield_check" CHECK ("password" = "confirm")'
    );
    expect(output).toContain(
      'CONSTRAINT "users_finish_afterfield_check" CHECK ("finish" > "birthday")'
    );
    expect(output).toContain(
      'CONSTRAINT "users_role_requiredif_check" CHECK (NOT ("status" = \'active\') OR "role" IS NOT NULL)'
    );
    expect(output).toContain(
      'CONSTRAINT "users_eq_count_comparefield_check" CHECK ("eq_count" = "count")'
    );
    expect(output).toContain(
      'CONSTRAINT "users_neq_count_comparefield_check" CHECK ("neq_count" <> "count")'
    );
    expect(output).toContain(
      'CONSTRAINT "users_price_check" CHECK (price >= 0)'
    );
  });

  it("emits exactly-one-of and at-least-one-of checks", () => {
    const output = sql(`
namespace app:
  entity users:
    id: serial @pk
    phone: text @exactlyOneOf('phone', 'email')
    email: text
    backup: text @atLeastOneOf('phone', 'email')
`);

    expect(output).toContain(
      'CHECK ((CASE WHEN "phone" IS NOT NULL THEN 1 ELSE 0 END + CASE WHEN "email" IS NOT NULL THEN 1 ELSE 0 END) = 1)'
    );
    expect(output).toContain(
      'CHECK (("phone" IS NOT NULL OR "email" IS NOT NULL))'
    );
  });
});
