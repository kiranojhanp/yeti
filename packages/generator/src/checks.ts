import type { Attribute, Entity, Field } from "@yeti/parse";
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

  for (const field of entity.fields) {
    const column = context.dialect.quoteIdentifier(context.columnName(field));

    for (const attr of field.attributes) {
      const expression = checkExpression(attr, field, column, context.dialect);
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
      return regexCheck(
        column,
        "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
        dialect
      );
    case "phone":
      return regexCheck(column, "^[+]?[1-9][0-9]{1,14}$", dialect);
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

  const quoted = quoteString(value);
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

function regexCheck(
  column: string,
  pattern: string | undefined,
  dialect: SQLDialect
): string | undefined {
  if (pattern === undefined) return undefined;
  const quoted = quoteString(pattern);

  if (dialect.name === "PostgreSQL") return `${column} ~ ${quoted}`;
  if (dialect.name === "MySQL") return `${column} REGEXP ${quoted}`;
  return undefined;
}

function quoteString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function normalize(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}
