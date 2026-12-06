import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti/parse";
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
