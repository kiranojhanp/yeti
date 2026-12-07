import type { Attribute, AttributeParamKind } from "@yeti-org/parse";
import {
  isApplicationDefault,
  isAutoincrement,
  namedConstraint,
  unwrapDbGenerated,
} from "@yeti-org/generator";
import type { SQLDialect } from "@yeti-org/generator";

/**
 * SQLite-specific dialect.
 *
 * SQLite has no schemas and no enum types, so namespaces are flattened and
 * enum-typed columns are stored as TEXT with a CHECK constraint (added by
 * SQLiteGenerator).
 */
export class SQLiteDialect implements SQLDialect {
  readonly name = "SQLite";
  readonly serialType = "INTEGER";
  readonly supportsArrays = false;

  readonly typeMap = new Map([
    ["integer", "INTEGER"],
    ["int", "INTEGER"],
    ["bigint", "INTEGER"],
    ["smallint", "INTEGER"],
    ["bigserial", "INTEGER"],
    ["smallserial", "INTEGER"],
    ["varchar", "TEXT"],
    ["string", "TEXT"],
    ["text", "TEXT"],
    ["timestamp", "TEXT"],
    ["datetime", "TEXT"],
    ["timestamptz", "TEXT"],
    ["date", "TEXT"],
    ["time", "TEXT"],
    ["boolean", "INTEGER"],
    ["bool", "INTEGER"],
    ["float", "REAL"],
    ["real", "REAL"],
    ["double", "REAL"],
    ["decimal", "NUMERIC"],
    ["numeric", "NUMERIC"],
    ["json", "TEXT"],
    ["jsonb", "TEXT"],
    ["uuid", "TEXT"],
    ["bytea", "BLOB"],
    ["blob", "BLOB"],
    ["enum", "TEXT"],
  ]);

  readonly nativeTypeMap = new Map<string, string>();

  generateConstraint(attr: Attribute, fieldType: string): string | null {
    switch (attr.name) {
      case "pk":
        return namedConstraint(
          attr,
          /^(big|small)?serial$/i.test(fieldType)
            ? "PRIMARY KEY AUTOINCREMENT"
            : "PRIMARY KEY",
          (id) => this.quoteIdentifier(id)
        );
      case "unique":
        return namedConstraint(attr, "UNIQUE", (id) =>
          this.quoteIdentifier(id)
        );
      case "default":
        return this.generateDefaultConstraint(
          attr.params?.[0],
          attr.paramKinds?.[0]
        );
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
    if (kind === "boolean") return `DEFAULT ${lower === "true" ? 1 : 0}`;
    if (kind === "null") return "DEFAULT NULL";
    if (kind === "expression") {
      if (lower === "now()") return "DEFAULT CURRENT_TIMESTAMP";
      return `DEFAULT (${trimmed})`;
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
    if (lower === "now()" || lower === "current_timestamp") {
      return "DEFAULT CURRENT_TIMESTAMP";
    }
    if (lower === "current_date") return "DEFAULT CURRENT_DATE";
    if (lower === "current_time") return "DEFAULT CURRENT_TIME";
    if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      return `DEFAULT ${trimmed}`;
    }
    if (lower === "true") return "DEFAULT 1";
    if (lower === "false") return "DEFAULT 0";
    if (/^[a-zA-Z_][a-zA-Z0-9_]*\s*\(.*\)$/.test(trimmed)) {
      return `DEFAULT (${trimmed})`;
    }
    return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
  }

  quoteIdentifier(id: string): string {
    return `"${id.replace(/"/g, '""')}"`;
  }
}
