import { describe, it, expect } from "vitest";
import { validationChecks } from "../checks";
import type { SQLDialect } from "../types";
import type {
  Attribute,
  AttributeParamKind,
  Entity,
  Field,
} from "@yeti-org/parse";

function makeDialect(name: string): SQLDialect {
  return {
    name,
    typeMap: new Map(),
    nativeTypeMap: new Map(),
    quoteIdentifier: (id: string) => `"${id}"`,
    serialType: "SERIAL",
    supportsArrays: true,
    generateConstraint: () => null,
  };
}

const pg = makeDialect("PostgreSQL");
const mysql = makeDialect("MySQL");
const sqlite = makeDialect("SQLite");
const mssql = makeDialect("SQL Server");
const other = makeDialect("Cassandra");

function field(
  name: string,
  attributes: Attribute[],
  options: { isArray?: boolean } = {}
): Field {
  return {
    name,
    type: options.isArray ? "text" : "varchar",
    isArray: options.isArray,
    attributes,
  };
}

function attr(
  name: string,
  params: string[] = [],
  paramKinds?: AttributeParamKind[]
): Attribute {
  return { name, params, paramKinds };
}

function run(dialect: SQLDialect, fields: Field[]) {
  const entity: Entity = { name: "users", fields };
  return validationChecks(entity, {
    dialect,
    tableName: "users",
    columnName: (candidate) => candidate.name,
  });
}

function expressions(dialect: SQLDialect, fields: Field[]): string[] {
  return run(dialect, fields).map((check) => check.expression);
}

function single(dialect: SQLDialect, fieldValue: Field): string | undefined {
  return expressions(dialect, [fieldValue])[0];
}

describe("validationChecks naming", () => {
  it("derives names from the table, column, and normalized attribute", () => {
    expect(run(pg, [field("name", [attr("not_blank")])])).toEqual([
      {
        name: "users_name_notblank_check",
        expression: 'NOT ("name" ~ \'^[ \\t\\r\\n]*$\')',
      },
    ]);
  });

  it("suffixes duplicate check names for repeated attributes", () => {
    const checks = run(pg, [
      field("age", [attr("min", ["1"]), attr("min", ["2"]), attr("min", ["3"])]),
    ]);

    expect(checks.map((check) => check.name)).toEqual([
      "users_age_min_check",
      "users_age_min_check_2",
      "users_age_min_check_3",
    ]);
    expect(checks.map((check) => check.expression)).toEqual([
      '"age" >= 1',
      '"age" >= 2',
      '"age" >= 3',
    ]);
  });

  it("ignores attributes that do not map to a check", () => {
    expect(run(pg, [field("name", [attr("unique"), attr("mystery", ["x"])])])).toEqual(
      []
    );
  });
});

describe("length checks", () => {
  it("checks min and max on PostgreSQL", () => {
    expect(single(pg, field("name", [attr("length", ["2", "5"])]))).toBe(
      'CHAR_LENGTH("name") >= 2 AND CHAR_LENGTH("name") <= 5'
    );
  });

  it("checks only the minimum when no maximum is given", () => {
    expect(single(pg, field("name", [attr("length", ["2"])]))).toBe(
      'CHAR_LENGTH("name") >= 2'
    );
  });

  it("returns nothing when length has no bounds", () => {
    expect(single(pg, field("name", [attr("length")]))).toBeUndefined();
  });

  it("uses LENGTH on SQLite and LEN on SQL Server", () => {
    expect(single(sqlite, field("name", [attr("length", ["2", "5"])]))).toBe(
      'LENGTH("name") >= 2 AND LENGTH("name") <= 5'
    );
    expect(single(mssql, field("name", [attr("length", ["2", "5"])]))).toBe(
      'LEN("name") >= 2 AND LEN("name") <= 5'
    );
  });

  it("returns nothing on dialects without a length function", () => {
    expect(single(other, field("name", [attr("length", ["2", "5"])]))).toBeUndefined();
  });

  it("uses CARDINALITY for arrays on PostgreSQL", () => {
    expect(
      single(pg, field("tags", [attr("length", ["1"])], { isArray: true }))
    ).toBe('CARDINALITY("tags") >= 1');
  });

  it("returns nothing for arrays on other dialects", () => {
    expect(
      single(mysql, field("tags", [attr("length", ["1"])], { isArray: true }))
    ).toBeUndefined();
  });
});

describe("numeric comparison checks", () => {
  it.each([
    ["gt", '"age" > 18'],
    ["gte", '"age" >= 18'],
    ["lt", '"age" < 65'],
    ["lte", '"age" <= 65'],
  ])("renders @%s", (name, expression) => {
    const value = name === "gt" || name === "gte" ? "18" : "65";
    expect(single(pg, field("age", [attr(name, [value])]))).toBe(expression);
  });

  it("returns nothing when the comparison has no value", () => {
    expect(single(pg, field("age", [attr("gt")]))).toBeUndefined();
  });
});

describe("position checks", () => {
  it("renders startsWith, endsWith, and contains on PostgreSQL", () => {
    expect(single(pg, field("name", [attr("starts_with", ["ab"])]))).toBe(
      'POSITION(\'ab\' IN "name") = 1'
    );
    expect(single(pg, field("name", [attr("ends_with", ["ab"])]))).toBe(
      'POSITION(\'ab\' IN "name") = CHAR_LENGTH("name") - CHAR_LENGTH(\'ab\') + 1'
    );
    expect(single(pg, field("name", [attr("contains", ["ab"])]))).toBe(
      'POSITION(\'ab\' IN "name") > 0'
    );
  });

  it("renders startsWith, endsWith, and contains on SQL Server", () => {
    expect(single(mssql, field("name", [attr("starts_with", ["ab"])]))).toBe(
      'CHARINDEX(\'ab\', "name") = 1'
    );
    expect(single(mssql, field("name", [attr("ends_with", ["ab"])]))).toBe(
      'CHARINDEX(\'ab\', "name") = LEN("name") - LEN(\'ab\') + 1'
    );
    expect(single(mssql, field("name", [attr("contains", ["ab"])]))).toBe(
      'CHARINDEX(\'ab\', "name") > 0'
    );
  });

  it("renders startsWith, endsWith, and contains on SQLite", () => {
    expect(single(sqlite, field("name", [attr("starts_with", ["ab"])]))).toBe(
      'INSTR("name", \'ab\') = 1'
    );
    expect(single(sqlite, field("name", [attr("ends_with", ["ab"])]))).toBe(
      'INSTR("name", \'ab\') = LENGTH("name") - LENGTH(\'ab\') + 1'
    );
    expect(single(sqlite, field("name", [attr("contains", ["ab"])]))).toBe(
      'INSTR("name", \'ab\') > 0'
    );
  });

  it("returns nothing when the position value is missing", () => {
    expect(single(pg, field("name", [attr("starts_with")]))).toBeUndefined();
  });

  it("escapes quotes in the searched value", () => {
    expect(single(pg, field("name", [attr("contains", ["O'Brien"])]))).toBe(
      'POSITION(\'O\'\'Brien\' IN "name") > 0'
    );
  });
});

describe("regex checks", () => {
  it("uses the PostgreSQL regex operator", () => {
    expect(single(pg, field("code", [attr("regex", ["^[a-z]+$"])]))).toBe(
      '"code" ~ \'^[a-z]+$\''
    );
  });

  it("uses REGEXP on MySQL", () => {
    expect(single(mysql, field("code", [attr("regex", ["^[a-z]+$"])]))).toBe(
      '"code" REGEXP \'^[a-z]+$\''
    );
  });

  it("returns nothing on dialects without regex support", () => {
    expect(single(sqlite, field("code", [attr("regex", ["^[a-z]+$"])]))).toBeUndefined();
  });

  it("returns nothing when the pattern is missing", () => {
    expect(single(pg, field("code", [attr("regex")]))).toBeUndefined();
  });

  it.each([
    ["email", "^[^@]+@[^@]+[.][^@]+$"],
    ["url", "^[A-Za-z][A-Za-z0-9+.-]*://.+$"],
    ["slug", "^[a-z0-9]+(-[a-z0-9]+)*$"],
    ["hostname", "^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?([.][A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$"],
    ["base64", "^[A-Za-z0-9+/]*={0,2}$"],
    ["hex", "^[0-9a-fA-F]*$"],
  ])("uses a built-in pattern for @%s", (name, pattern) => {
    expect(single(pg, field("value", [attr(name)]))).toBe(`"value" ~ '${pattern}'`);
  });

  it("renders the UUID, phone, IPv4, IPv6, and semver patterns", () => {
    const uuid = single(pg, field("value", [attr("uuid")]));
    const phone = single(pg, field("value", [attr("phone")]));
    const ipv4 = single(pg, field("value", [attr("ipv4")]));
    const ipv6 = single(pg, field("value", [attr("ipv6")]));
    const semver = single(pg, field("value", [attr("semver")]));

    expect(uuid).toMatch(/^"value" ~ '\^\[0-9a-fA-F\]\{8\}/);
    expect(phone).toBe('"value" ~ \'^[+]?[1-9][0-9]{1,14}$\'');
    expect(ipv4).toMatch(/^"value" ~ '/);
    expect(ipv6).toMatch(/^"value" ~ '/);
    expect(semver).toMatch(/^"value" ~ '\^\(0\|\[1-9\]\[0-9\]\*\)/);
  });

  it("checks non-whitespace by negating the pattern", () => {
    expect(single(pg, field("name", [attr("no_whitespace")]))).toBe(
      'NOT ("name" ~ \'[ \\t\\r\\n]\')'
    );
    expect(single(mysql, field("name", [attr("no_whitespace")]))).toBe(
      'NOT ("name" REGEXP \'[ \\\\t\\\\r\\\\n]\')'
    );
    expect(single(sqlite, field("name", [attr("no_whitespace")]))).toBeUndefined();
  });

  it("checks non-blank strings with a regex on PostgreSQL and MySQL", () => {
    expect(single(pg, field("name", [attr("not_blank")]))).toBe(
      'NOT ("name" ~ \'^[ \\t\\r\\n]*$\')'
    );
    expect(single(mysql, field("name", [attr("not_blank")]))).toBe(
      'NOT ("name" REGEXP \'^[ \\\\t\\\\r\\\\n]*$\')'
    );
  });

  it("checks non-blank strings with TRIM on other dialects", () => {
    expect(single(sqlite, field("name", [attr("not_blank")]))).toBe(
      'LENGTH(TRIM("name")) > 0'
    );
    expect(single(mssql, field("name", [attr("not_blank")]))).toBe(
      'LEN(TRIM("name")) > 0'
    );
    expect(single(other, field("name", [attr("not_blank")]))).toBe(
      'CHAR_LENGTH(TRIM("name")) > 0'
    );
  });
});

describe("range and sign checks", () => {
  it("renders min, max, and between", () => {
    expect(single(pg, field("age", [attr("min", ["18"])]))).toBe('"age" >= 18');
    expect(single(pg, field("age", [attr("max", ["65"])]))).toBe('"age" <= 65');
    expect(single(pg, field("age", [attr("between", ["18", "65"])]))).toBe(
      '"age" BETWEEN 18 AND 65'
    );
  });

  it("returns nothing when range bounds are missing", () => {
    expect(single(pg, field("age", [attr("min")]))).toBeUndefined();
    expect(single(pg, field("age", [attr("max")]))).toBeUndefined();
    expect(single(pg, field("age", [attr("between", ["18"])]))).toBeUndefined();
  });

  it("renders sign checks", () => {
    expect(single(pg, field("n", [attr("positive")]))).toBe('"n" > 0');
    expect(single(pg, field("n", [attr("negative")]))).toBe('"n" < 0');
    expect(single(pg, field("n", [attr("non_negative")]))).toBe('"n" >= 0');
    expect(single(pg, field("n", [attr("non_positive")]))).toBe('"n" <= 0');
  });

  it("renders an integer check", () => {
    expect(single(pg, field("n", [attr("int")]))).toBe('"n" = FLOOR("n")');
  });

  it("renders multipleOf per dialect", () => {
    expect(single(pg, field("n", [attr("multiple_of", ["5"])]))).toBe(
      'MOD("n", 5) = 0'
    );
    expect(single(mssql, field("n", [attr("multiple_of", ["5"])]))).toBe(
      '"n" % 5 = 0'
    );
    expect(single(sqlite, field("n", [attr("multiple_of", ["5"])]))).toBe(
      '"n" % 5 = 0'
    );
    expect(single(pg, field("n", [attr("multiple_of")]))).toBeUndefined();
  });
});

describe("set membership checks", () => {
  it("quotes string values by default", () => {
    expect(single(pg, field("status", [attr("in", ["a", "b"])]))).toBe(
      '"status" IN (\'a\', \'b\')'
    );
    expect(single(pg, field("status", [attr("not_in", ["a", "b"])]))).toBe(
      '"status" NOT IN (\'a\', \'b\')'
    );
  });

  it("leaves numbers, booleans, and nulls unquoted", () => {
    expect(
      single(pg, field("n", [attr("in", ["1", "2"], ["number", "number"])]))
    ).toBe('"n" IN (1, 2)');
    expect(
      single(pg, field("n", [attr("in", ["true", "false"], ["boolean", "boolean"])]))
    ).toBe('"n" IN (true, false)');
    expect(
      single(pg, field("n", [attr("in", ["NULL"], ["null"])]))
    ).toBe('"n" IN (NULL)');
  });

  it("converts booleans to 1/0 on SQL Server", () => {
    expect(
      single(mssql, field("n", [attr("in", ["true", "false"], ["boolean", "boolean"])]))
    ).toBe('"n" IN (1, 0)');
  });

  it("returns nothing when the value list is empty", () => {
    expect(single(pg, field("status", [attr("in")]))).toBeUndefined();
    expect(single(pg, field("status", [attr("not_in")]))).toBeUndefined();
  });

  it("renders an equals check and escapes the literal", () => {
    expect(single(pg, field("status", [attr("equals", ["O'Brien"])]))).toBe(
      '"status" = \'O\'\'Brien\''
    );
    expect(single(pg, field("status", [attr("equals")]))).toBeUndefined();
  });
});

describe("array length checks", () => {
  it("renders minItems and maxItems on PostgreSQL arrays", () => {
    expect(single(pg, field("tags", [attr("min_items", ["2"])], { isArray: true }))).toBe(
      'CARDINALITY("tags") >= 2'
    );
    expect(single(pg, field("tags", [attr("max_items", ["4"])], { isArray: true }))).toBe(
      'CARDINALITY("tags") <= 4'
    );
  });

  it("renders nonempty as a minimum of one", () => {
    expect(single(pg, field("tags", [attr("non_empty")], { isArray: true }))).toBe(
      'CARDINALITY("tags") >= 1'
    );
  });

  it("returns nothing for non-arrays, non-PostgreSQL, or a missing bound", () => {
    expect(single(pg, field("tags", [attr("min_items", ["2"])]))).toBeUndefined();
    expect(
      single(mysql, field("tags", [attr("min_items", ["2"])], { isArray: true }))
    ).toBeUndefined();
    expect(
      single(pg, field("tags", [attr("min_items")], { isArray: true }))
    ).toBeUndefined();
  });
});

describe("date checks", () => {
  it("compares against the current timestamp", () => {
    expect(single(pg, field("d", [attr("past")]))).toBe(
      '"d" < CURRENT_TIMESTAMP'
    );
    expect(single(pg, field("d", [attr("future")]))).toBe(
      '"d" > CURRENT_TIMESTAMP'
    );
    expect(single(pg, field("d", [attr("past_or_present")]))).toBe(
      '"d" <= CURRENT_TIMESTAMP'
    );
    expect(single(pg, field("d", [attr("future_or_present")]))).toBe(
      '"d" >= CURRENT_TIMESTAMP'
    );
  });

  it("compares against an explicit date", () => {
    expect(single(pg, field("d", [attr("before_date", ["2020-01-01"])]))).toBe(
      '"d" < \'2020-01-01\''
    );
    expect(single(pg, field("d", [attr("after_date", ["2020-01-01"])]))).toBe(
      '"d" > \'2020-01-01\''
    );
  });

  it("returns nothing without an explicit date", () => {
    expect(single(pg, field("d", [attr("before_date")]))).toBeUndefined();
    expect(single(pg, field("d", [attr("after_date")]))).toBeUndefined();
  });
});

describe("case checks", () => {
  it("compares the column against its lowercase or uppercase value", () => {
    expect(single(pg, field("name", [attr("lowercase")]))).toBe(
      '"name" = LOWER("name")'
    );
    expect(single(pg, field("name", [attr("uppercase")]))).toBe(
      '"name" = UPPER("name")'
    );
  });
});

describe("MySQL escaping", () => {
  it("doubles backslashes inside MySQL string literals", () => {
    expect(single(mysql, field("path", [attr("equals", ["a\\b"])]))).toBe(
      '"path" = \'a\\\\b\''
    );
  });
});

describe("cross-field checks", () => {
  const a = (attributes: Attribute[]) => field("a", attributes);
  const b = field("b", []);

  it("renders atLeastOneOf", () => {
    expect(
      expressions(pg, [a([attr("at_least_one_of", ["a", "b"])]), b])
    ).toEqual(['("a" IS NOT NULL OR "b" IS NOT NULL)']);
  });

  it("renders exactlyOneOf", () => {
    expect(
      expressions(pg, [a([attr("exactly_one_of", ["a", "b"])]), b])
    ).toEqual([
      '(CASE WHEN "a" IS NOT NULL THEN 1 ELSE 0 END + CASE WHEN "b" IS NOT NULL THEN 1 ELSE 0 END) = 1',
    ]);
  });

  it("ignores atLeastOneOf and exactlyOneOf with no known columns", () => {
    expect(single(pg, a([attr("at_least_one_of", ["missing"])]))).toBeUndefined();
    expect(single(pg, a([attr("exactly_one_of", ["missing"])]))).toBeUndefined();
  });

  it("renders field comparisons", () => {
    expect(expressions(pg, [a([attr("equals_field", ["b"])]), b])).toEqual([
      '"a" = "b"',
    ]);
    expect(expressions(pg, [a([attr("after_field", ["b"])]), b])).toEqual([
      '"a" > "b"',
    ]);
    expect(expressions(pg, [a([attr("before_field", ["b"])]), b])).toEqual([
      '"a" < "b"',
    ]);
  });

  it("renders compareField with an operator", () => {
    expect(
      expressions(pg, [a([attr("compare_field", ["b", ">="])]), b])
    ).toEqual(['"a" >= "b"']);
  });

  it("returns nothing for compareField without an operator", () => {
    expect(expressions(pg, [a([attr("compare_field", ["b"])]), b])).toEqual([]);
  });

  it("returns nothing when the target field is unknown", () => {
    expect(single(pg, a([attr("equals_field", ["missing"])]))).toBeUndefined();
    expect(single(pg, a([attr("equals_field")]))).toBeUndefined();
  });

  it("renders requiredIf with a boolean literal", () => {
    expect(
      expressions(pg, [a([attr("required_if", ["b", "true"], ["identifier", "boolean"])]), b])
    ).toEqual(['NOT ("b" = true) OR "a" IS NOT NULL']);
    expect(
      expressions(mssql, [
        a([attr("required_if", ["b", "true"], ["identifier", "boolean"])]),
        b,
      ])
    ).toEqual(['NOT ("b" = 1) OR "a" IS NOT NULL']);
    expect(
      expressions(mssql, [
        a([attr("required_if", ["b", "false"], ["identifier", "boolean"])]),
        b,
      ])
    ).toEqual(['NOT ("b" = 0) OR "a" IS NOT NULL']);
  });

  it("renders requiredIf with a missing literal as an empty string", () => {
    expect(expressions(pg, [a([attr("required_if", ["b"])]), b])).toEqual([
      'NOT ("b" = \'\') OR "a" IS NOT NULL',
    ]);
  });

  it("returns nothing when requiredIf names an unknown field", () => {
    expect(single(pg, a([attr("required_if", ["missing"])]))).toBeUndefined();
  });

  it("returns nothing for an unknown cross-field attribute", () => {
    expect(expressions(pg, [a([attr("sibling_of", ["b"])]), b])).toEqual([]);
  });
});
