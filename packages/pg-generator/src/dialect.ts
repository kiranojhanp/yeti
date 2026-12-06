import type { Attribute } from "@yeti/parse";
import type { SQLDialect } from "@yeti/generator";

/**
 * PostgreSQL-specific implementation
 */
export class PostgresDialect implements SQLDialect {
  readonly name = "PostgreSQL";
  readonly serialType = "SERIAL";

  readonly typeMap = new Map([
    ["integer", "INTEGER"],
    ["varchar", "VARCHAR(255)"],
    ["text", "TEXT"],
    ["timestamp", "TIMESTAMP"],
    ["boolean", "BOOLEAN"],
    ["float", "FLOAT"],
    ["decimal", "DECIMAL"],
    ["json", "JSONB"],
  ]);

  generateConstraint(attr: Attribute, _fieldType: string): string | null {
    switch (attr.name) {
      case "pk":
        return "PRIMARY KEY";
      case "unique":
        return "UNIQUE";
      case "default":
        const value = attr.params?.[0];
        if (!value) return null;
        return this.generateDefaultConstraint(value);
      default:
        return null;
    }
  }

  generateDefaultConstraint(value: string | undefined): string | null {
    if (value === undefined || value === null) return null;

    const trimmed = value.trim();
    const lower = trimmed.toLowerCase();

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
