import type { Attribute, Entity, Field } from "@yeti-org/parse";
import {
  BASE64_PATTERN,
  EMAIL_PATTERN,
  HEX_PATTERN,
  HOSTNAME_PATTERN,
  IPV4_PATTERN,
  IPV6_PATTERN,
  PHONE_PATTERN,
  SEMVER_PATTERN,
  SLUG_PATTERN,
  URL_PATTERN,
  UUID_PATTERN,
  WHITESPACE_PATTERN,
} from "@yeti-org/parse";
import type { SQLDialect } from "./types";

export interface ValidationCheck {
  name: string;
  expression: string;
}

interface CheckContext {
  dialect: SQLDialect;
  tableName: string;
  columnName: (field: Field) => string;
}

/**
 * Translate validation attributes into database CHECK constraints. Validators
 * that only transform application values (`@trim`, `@lower`, `@upper`) stay
 * Zod-only. Regex-based validators are skipped on dialects without a native
 * regex operator.
 */
export function validationChecks(
  entity: Entity,
  context: CheckContext
): ValidationCheck[] {
  const checks: ValidationCheck[] = [];
  const usedNames = new Set<string>();
  const columns = new Map(
    entity.fields.map((field) => [
      field.name,
      context.dialect.quoteIdentifier(context.columnName(field)),
    ])
  );

  for (const field of entity.fields) {
    const column = context.dialect.quoteIdentifier(context.columnName(field));

    for (const attr of field.attributes) {
      const expression =
        crossFieldExpression(attr, field, columns, context.dialect) ??
        checkExpression(attr, field, column, context.dialect);
      if (!expression) continue;

      const base = `${context.tableName}_${context.columnName(field)}_${normalize(attr.name)}_check`;
      let name = base;
      let index = 2;
      while (usedNames.has(name)) {
        name = `${base}_${index}`;
        index += 1;
      }
      usedNames.add(name);

      checks.push({ name, expression });
    }
  }

  return checks;
}

function checkExpression(
  attr: Attribute,
  field: Field,
  column: string,
  dialect: SQLDialect
): string | undefined {
  const name = normalize(attr.name);

  switch (name) {
    case "length":
      return lengthCheck(field, column, attr, dialect);
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return numericCheck(column, attr, name);
    case "startswith":
      return positionCheck(column, attr.params[0], "start", dialect);
    case "endswith":
      return positionCheck(column, attr.params[0], "end", dialect);
    case "contains":
      return positionCheck(column, attr.params[0], "contains", dialect);
    case "regex":
      return regexCheck(column, attr.params[0], dialect);
    case "email":
      return regexCheck(column, "^[^@]+@[^@]+[.][^@]+$", dialect);
    case "url":
      return regexCheck(column, "^[A-Za-z][A-Za-z0-9+.-]*://.+$", dialect);
    case "uuid":
      return regexCheck(column, UUID_PATTERN, dialect);
    case "phone":
      return regexCheck(column, PHONE_PATTERN, dialect);
    case "min":
      return attr.params[0] === undefined
        ? undefined
        : `${column} >= ${attr.params[0]}`;
    case "max":
      return attr.params[0] === undefined
        ? undefined
        : `${column} <= ${attr.params[0]}`;
    case "between":
      return attr.params[0] === undefined || attr.params[1] === undefined
        ? undefined
        : `${column} BETWEEN ${attr.params[0]} AND ${attr.params[1]}`;
    case "positive":
      return `${column} > 0`;
    case "negative":
      return `${column} < 0`;
    case "nonnegative":
      return `${column} >= 0`;
    case "nonpositive":
      return `${column} <= 0`;
    case "int":
      return `${column} = FLOOR(${column})`;
    case "multipleof": {
      const value = attr.params[0];
      if (value === undefined) return undefined;
      return dialect.name === "SQL Server" || dialect.name === "SQLite"
        ? `${column} % ${value} = 0`
        : `MOD(${column}, ${value}) = 0`;
    }
    case "in":
      return attr.params.length > 0
        ? `${column} IN (${attr.params
            .map((_, index) => literalParam(attr, index, dialect))
            .join(", ")})`
        : undefined;
    case "notin":
      return attr.params.length > 0
        ? `${column} NOT IN (${attr.params
            .map((_, index) => literalParam(attr, index, dialect))
            .join(", ")})`
        : undefined;
    case "notblank":
      return dialect.name === "PostgreSQL" || dialect.name === "MySQL"
        ? regexCheck(column, `^${WHITESPACE_PATTERN}*$`, dialect, true)
        : `${stringLength(`TRIM(${column})`, dialect)} > 0`;
    case "nowhitespace":
      return regexCheck(column, WHITESPACE_PATTERN, dialect, true);
    case "equals":
      return attr.params[0] === undefined
        ? undefined
        : `${column} = ${literalParam(attr, 0, dialect)}`;
    case "minitems":
      return arrayLengthCheck(field, column, attr, dialect, ">=");
    case "maxitems":
      return arrayLengthCheck(field, column, attr, dialect, "<=");
    case "nonempty":
      return arrayLengthCheck(
        field,
        column,
        { ...attr, params: ["1"] },
        dialect,
        ">="
      );
    case "past":
      return `${column} < CURRENT_TIMESTAMP`;
    case "future":
      return `${column} > CURRENT_TIMESTAMP`;
    case "pastorpresent":
      return `${column} <= CURRENT_TIMESTAMP`;
    case "futureorpresent":
      return `${column} >= CURRENT_TIMESTAMP`;
    case "beforedate":
      return attr.params[0] === undefined
        ? undefined
        : `${column} < ${quoteString(attr.params[0], dialect)}`;
    case "afterdate":
      return attr.params[0] === undefined
        ? undefined
        : `${column} > ${quoteString(attr.params[0], dialect)}`;
    case "slug":
      return regexCheck(column, SLUG_PATTERN, dialect);
    case "hostname":
      return regexCheck(column, HOSTNAME_PATTERN, dialect);
    case "ipv4":
      return regexCheck(column, IPV4_PATTERN, dialect);
    case "ipv6":
      return regexCheck(column, IPV6_PATTERN, dialect);
    case "base64":
      return regexCheck(column, BASE64_PATTERN, dialect);
    case "hex":
      return regexCheck(column, HEX_PATTERN, dialect);
    case "semver":
      return regexCheck(column, SEMVER_PATTERN, dialect);
    case "lowercase":
      return `${column} = LOWER(${column})`;
    case "uppercase":
      return `${column} = UPPER(${column})`;
    default:
      return undefined;
  }
}

function lengthCheck(
  field: Field,
  column: string,
  attr: Attribute,
  dialect: SQLDialect
): string | undefined {
  const min = attr.params[0];
  const max = attr.params[1];
  const length = lengthExpression(field, column, dialect);
  if (!length) return undefined;

  const parts: string[] = [];
  if (min !== undefined) parts.push(`${length} >= ${min}`);
  if (max !== undefined) parts.push(`${length} <= ${max}`);
  return parts.length > 0 ? parts.join(" AND ") : undefined;
}

function lengthExpression(
  field: Field,
  column: string,
  dialect: SQLDialect
): string | undefined {
  if (field.isArray) {
    return dialect.name === "PostgreSQL" ? `CARDINALITY(${column})` : undefined;
  }

  switch (dialect.name) {
    case "PostgreSQL":
    case "MySQL":
      return `CHAR_LENGTH(${column})`;
    case "SQLite":
      return `LENGTH(${column})`;
    case "SQL Server":
      return `LEN(${column})`;
    default:
      return undefined;
  }
}

function numericCheck(
  column: string,
  attr: Attribute,
  operator: "gt" | "gte" | "lt" | "lte"
): string | undefined {
  const value = attr.params[0];
  if (value === undefined) return undefined;

  const sqlOperator = {
    gt: ">",
    gte: ">=",
    lt: "<",
    lte: "<=",
  }[operator];

  return `${column} ${sqlOperator} ${value}`;
}

function positionCheck(
  column: string,
  value: string | undefined,
  mode: "start" | "end" | "contains",
  dialect: SQLDialect
): string | undefined {
  if (value === undefined) return undefined;

  const quoted = quoteString(value, dialect);
  const length = stringLength(quoted, dialect);

  if (dialect.name === "SQL Server") {
    if (mode === "start") return `CHARINDEX(${quoted}, ${column}) = 1`;
    if (mode === "contains") return `CHARINDEX(${quoted}, ${column}) > 0`;
    return `CHARINDEX(${quoted}, ${column}) = LEN(${column}) - ${length} + 1`;
  }

  if (dialect.name === "SQLite") {
    if (mode === "start") return `INSTR(${column}, ${quoted}) = 1`;
    if (mode === "contains") return `INSTR(${column}, ${quoted}) > 0`;
    return `INSTR(${column}, ${quoted}) = LENGTH(${column}) - ${length} + 1`;
  }

  if (mode === "start") return `POSITION(${quoted} IN ${column}) = 1`;
  if (mode === "contains") return `POSITION(${quoted} IN ${column}) > 0`;
  return `POSITION(${quoted} IN ${column}) = CHAR_LENGTH(${column}) - ${length} + 1`;
}

function stringLength(value: string, dialect: SQLDialect): string {
  switch (dialect.name) {
    case "SQLite":
      return `LENGTH(${value})`;
    case "SQL Server":
      return `LEN(${value})`;
    default:
      return `CHAR_LENGTH(${value})`;
  }
}

function quoteString(value: string, dialect?: SQLDialect): string {
  // MySQL interprets backslashes inside string literals as escapes; other
  // target dialects (including PostgreSQL with standard_conforming_strings)
  // treat them literally.
  const escaped =
    dialect?.name === "MySQL" ? value.replace(/\\/g, "\\\\") : value;
  return `'${escaped.replace(/'/g, "''")}'`;
}

function normalize(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}

function literalParam(
  attr: Attribute,
  index: number,
  dialect: SQLDialect
): string {
  const kind = attr.paramKinds?.[index];
  const value = attr.params[index] ?? "";

  if (kind === "boolean" && dialect.name === "SQL Server") {
    return value === "true" ? "1" : "0";
  }
  if (kind === "number" || kind === "boolean" || kind === "null") {
    return value;
  }
  return quoteString(value, dialect);
}

function arrayLengthCheck(
  field: Field,
  column: string,
  attr: Attribute,
  dialect: SQLDialect,
  operator: string
): string | undefined {
  if (!field.isArray || dialect.name !== "PostgreSQL") return undefined;
  const value = attr.params[0];
  if (value === undefined) return undefined;
  return `CARDINALITY(${column}) ${operator} ${value}`;
}

function regexCheck(
  column: string,
  pattern: string | undefined,
  dialect: SQLDialect,
  negate = false
): string | undefined {
  if (pattern === undefined) return undefined;
  const quoted = quoteString(pattern, dialect);

  if (dialect.name === "PostgreSQL") {
    return negate ? `NOT (${column} ~ ${quoted})` : `${column} ~ ${quoted}`;
  }
  if (dialect.name === "MySQL") {
    return negate
      ? `NOT (${column} REGEXP ${quoted})`
      : `${column} REGEXP ${quoted}`;
  }
  return undefined;
}

function crossFieldExpression(
  attr: Attribute,
  field: Field,
  columns: Map<string, string>,
  _dialect: SQLDialect
): string | undefined {
  const name = normalize(attr.name);
  const target = attr.params[0];
  const left = columns.get(field.name);
  /* v8 ignore start -- the columns map is built from the same fields, so every field has an entry */
  if (!left) return undefined;
  /* v8 ignore stop */

  if (name === "exactlyoneof" || name === "atleastoneof") {
    const names = attr.params;
    const parts = names
      .map((fieldName) => columns.get(fieldName))
      .filter((column): column is string => Boolean(column));
    if (parts.length === 0) return undefined;

    if (name === "atleastoneof") {
      return `(${parts.map((column) => `${column} IS NOT NULL`).join(" OR ")})`;
    }

    return `(${parts
      .map((column) => `CASE WHEN ${column} IS NOT NULL THEN 1 ELSE 0 END`)
      .join(" + ")}) = 1`;
  }

  if (!target) return undefined;
  const right = columns.get(target);
  if (!right) return undefined;

  switch (name) {
    case "equalsfield":
      return `${left} = ${right}`;
    case "comparefield": {
      const operator = attr.params[1];
      return operator ? `${left} ${operator} ${right}` : undefined;
    }
    case "afterfield":
      return `${left} > ${right}`;
    case "beforefield":
      return `${left} < ${right}`;
    case "requiredif":
      return `NOT (${right} = ${literalParam(attr, 1, _dialect)}) OR ${left} IS NOT NULL`;
    default:
      return undefined;
  }
}
