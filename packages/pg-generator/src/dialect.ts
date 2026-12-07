import type { Attribute, AttributeParamKind } from "@yeti-org/parse";
import {
  isApplicationDefault,
  isAutoincrement,
  namedConstraint,
  unwrapDbGenerated,
} from "@yeti-org/generator";
import type { SQLDialect } from "@yeti-org/generator";

/**
 * PostgreSQL-specific implementation
 */
export class PostgresDialect implements SQLDialect {
  readonly name = "PostgreSQL";
  readonly serialType = "SERIAL";
  readonly supportsArrays = true;

  readonly typeMap = new Map([
    ["integer", "INTEGER"],
    ["int", "INTEGER"],
    ["bigint", "BIGINT"],
    ["smallint", "SMALLINT"],
    ["bigserial", "BIGSERIAL"],
    ["smallserial", "SMALLSERIAL"],
    ["varchar", "VARCHAR(255)"],
    ["string", "TEXT"],
    ["text", "TEXT"],
    ["timestamp", "TIMESTAMP"],
    ["datetime", "TIMESTAMP"],
    ["timestamptz", "TIMESTAMPTZ"],
    ["date", "DATE"],
    ["time", "TIME"],
    ["boolean", "BOOLEAN"],
    ["bool", "BOOLEAN"],
    ["float", "FLOAT"],
    ["real", "REAL"],
    ["double", "DOUBLE PRECISION"],
    ["decimal", "DECIMAL"],
    ["numeric", "NUMERIC"],
    ["json", "JSONB"],
    ["jsonb", "JSONB"],
    ["uuid", "UUID"],
    ["bytea", "BYTEA"],
  ]);

  readonly nativeTypeMap = new Map([
    ["text", "TEXT"],
    ["char", "CHAR"],
    ["varchar", "VARCHAR"],
    ["bit", "BIT"],
    ["varbit", "VARBIT"],
    ["uuid", "UUID"],
    ["xml", "XML"],
    ["inet", "INET"],
    ["citext", "CITEXT"],
    ["timestamp", "TIMESTAMP"],
    ["timestamptz", "TIMESTAMPTZ"],
    ["date", "DATE"],
    ["time", "TIME"],
    ["timetz", "TIMETZ"],
    ["decimal", "DECIMAL"],
    ["numeric", "NUMERIC"],
    ["money", "MONEY"],
    ["json", "JSON"],
    ["jsonb", "JSONB"],
    ["bytea", "BYTEA"],
    ["doubleprecision", "DOUBLE PRECISION"],
    ["real", "REAL"],
    ["float4", "REAL"],
    ["float8", "DOUBLE PRECISION"],
    ["int", "INTEGER"],
    ["integer", "INTEGER"],
    ["smallint", "SMALLINT"],
    ["bigint", "BIGINT"],
    ["boolean", "BOOLEAN"],
    ["bool", "BOOLEAN"],
    ["oid", "OID"],
  ]);

  generateConstraint(attr: Attribute, _fieldType: string): string | null {
    switch (attr.name) {
      case "pk":
        return namedConstraint(attr, "PRIMARY KEY", (id) =>
          this.quoteIdentifier(id)
        );
      case "unique":
        return namedConstraint(attr, "UNIQUE", (id) =>
          this.quoteIdentifier(id)
        );
      case "default": {
        const value = attr.params?.[0];
        if (value === undefined) return null;
        return this.generateDefaultConstraint(value, attr.paramKinds?.[0]);
      }
      default:
        return null;
    }
  }

  generateDefaultConstraint(
    value: string | undefined,
    kind?: AttributeParamKind
  ): string | null {
    if (value === undefined || value === null) return null;

    const trimmed = value.trim();
    const lower = trimmed.toLowerCase();

    const dbGenerated = unwrapDbGenerated(trimmed);
    if (dbGenerated) return `DEFAULT ${dbGenerated}`;
    if (isAutoincrement(trimmed) || isApplicationDefault(trimmed)) {
      return null;
    }

    if (kind === "string") {
      return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
    }
    if (kind === "number") return `DEFAULT ${trimmed}`;
    if (kind === "boolean") return `DEFAULT ${lower === "true"}`;
    if (kind === "null") return "DEFAULT NULL";
    if (kind === "expression") {
      if (lower === "now()") return "DEFAULT CURRENT_TIMESTAMP";
      return `DEFAULT ${trimmed}`;
    }
    if (kind === "identifier") {
      const upper = trimmed.toUpperCase();
      if (
        upper === "CURRENT_TIMESTAMP" ||
        upper === "CURRENT_DATE" ||
        upper === "CURRENT_TIME"
      ) {
        return `DEFAULT ${upper}`;
      }
      return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
    }

    if (lower === "null") return "DEFAULT NULL";
    if (lower === "now()") return "DEFAULT CURRENT_TIMESTAMP";
    if (
      lower === "current_timestamp" ||
      lower === "current_date" ||
      lower === "current_time"
    ) {
      return `DEFAULT ${trimmed.toUpperCase()}`;
    }
    if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      return `DEFAULT ${trimmed}`;
    }
    if (lower === "true" || lower === "false") {
      return `DEFAULT ${lower}`;
    }
    // SQL function calls are emitted as expressions, not quoted strings.
    // Schemas are trusted input; the parser only produces this shape for
    // `identifier(...)` defaults such as uuid() or gen_random_uuid().
    if (/^[a-zA-Z_][a-zA-Z0-9_]*\s*\(.*\)$/.test(trimmed)) {
      return `DEFAULT ${trimmed}`;
    }
    return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
  }

  quoteIdentifier(id: string): string {
    return `"${id.replace(/"/g, '""')}"`;
  }
}
