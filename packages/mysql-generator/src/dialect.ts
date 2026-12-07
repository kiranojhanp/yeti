import type { Attribute, AttributeParamKind } from "@yeti-org/parse";
import {
  isApplicationDefault,
  isAutoincrement,
  namedConstraint,
  unwrapDbGenerated,
} from "@yeti-org/generator";
import type { SQLDialect } from "@yeti-org/generator";

export class MySQLDialect implements SQLDialect {
  readonly name = "MySQL";
  readonly serialType = "INT AUTO_INCREMENT";
  readonly supportsArrays = false;

  readonly typeMap = new Map([
    ["integer", "INT"],
    ["int", "INT"],
    ["bigint", "BIGINT"],
    ["smallint", "SMALLINT"],
    ["bigserial", "BIGINT AUTO_INCREMENT"],
    ["smallserial", "SMALLINT AUTO_INCREMENT"],
    ["varchar", "VARCHAR(255)"],
    ["string", "TEXT"],
    ["text", "TEXT"],
    ["char", "CHAR(1)"],
    ["bpchar", "CHAR(1)"],
    ["timestamp", "DATETIME"],
    ["datetime", "DATETIME"],
    ["timestamptz", "TIMESTAMP"],
    ["date", "DATE"],
    ["time", "TIME"],
    ["boolean", "TINYINT(1)"],
    ["bool", "TINYINT(1)"],
    ["float", "FLOAT"],
    ["real", "FLOAT"],
    ["double", "DOUBLE"],
    ["decimal", "DECIMAL"],
    ["numeric", "DECIMAL"],
    ["json", "JSON"],
    ["jsonb", "JSON"],
    ["uuid", "CHAR(36)"],
    ["bytea", "BLOB"],
    ["blob", "BLOB"],
  ]);

  readonly nativeTypeMap = new Map([
    ["char", "CHAR"],
    ["varchar", "VARCHAR"],
    ["text", "TEXT"],
    ["tinytext", "TINYTEXT"],
    ["mediumtext", "MEDIUMTEXT"],
    ["longtext", "LONGTEXT"],
    ["bit", "BIT"],
    ["varbit", "VARBIT"],
    ["tinyint", "TINYINT"],
    ["unsignedtinyint", "TINYINT UNSIGNED"],
    ["smallint", "SMALLINT"],
    ["unsignedsmallint", "SMALLINT UNSIGNED"],
    ["mediumint", "MEDIUMINT"],
    ["unsignedmediumint", "MEDIUMINT UNSIGNED"],
    ["int", "INT"],
    ["integer", "INT"],
    ["unsignedint", "INT UNSIGNED"],
    ["bigint", "BIGINT"],
    ["unsignedbigint", "BIGINT UNSIGNED"],
    ["decimal", "DECIMAL"],
    ["numeric", "DECIMAL"],
    ["float", "FLOAT"],
    ["double", "DOUBLE"],
    ["date", "DATE"],
    ["time", "TIME"],
    ["datetime", "DATETIME"],
    ["timestamp", "TIMESTAMP"],
    ["year", "YEAR"],
    ["json", "JSON"],
    ["binary", "BINARY"],
    ["varbinary", "VARBINARY"],
    ["tinyblob", "TINYBLOB"],
    ["blob", "BLOB"],
    ["mediumblob", "MEDIUMBLOB"],
    ["longblob", "LONGBLOB"],
  ]);

  generateConstraint(attr: Attribute, _fieldType: string): string | null {
    switch (attr.name.toLowerCase()) {
      case "pk":
        return namedConstraint(attr, "PRIMARY KEY", (id) =>
          this.quoteIdentifier(id)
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
    if (lower === "current_date") return "DEFAULT (CURRENT_DATE)";
    if (lower === "current_time") return "DEFAULT (CURRENT_TIME)";
    if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      return `DEFAULT ${trimmed}`;
    }
    if (lower === "true") return "DEFAULT 1";
    if (lower === "false") return "DEFAULT 0";
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/.test(trimmed)) {
      return `DEFAULT (${trimmed})`;
    }
    return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
  }

  quoteIdentifier(id: string): string {
    return `\`${id.replace(/`/g, "``")}\``;
  }
}
