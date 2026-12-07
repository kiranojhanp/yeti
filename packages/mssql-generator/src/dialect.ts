import type { Attribute, AttributeParamKind } from "@yeti-org/parse";
import {
  isApplicationDefault,
  isAutoincrement,
  namedConstraint,
  unwrapDbGenerated,
} from "@yeti-org/generator";
import type { SQLDialect } from "@yeti-org/generator";

export class MSSQLDialect implements SQLDialect {
  readonly name = "SQL Server";
  readonly serialType = "INT IDENTITY(1,1)";
  readonly supportsArrays = false;

  readonly typeMap = new Map([
    ["integer", "INT"],
    ["int", "INT"],
    ["bigint", "BIGINT"],
    ["smallint", "SMALLINT"],
    ["bigserial", "BIGINT IDENTITY(1,1)"],
    ["smallserial", "SMALLINT IDENTITY(1,1)"],
    ["varchar", "NVARCHAR(255)"],
    ["string", "NVARCHAR(MAX)"],
    ["text", "NVARCHAR(MAX)"],
    ["char", "NCHAR(1)"],
    ["bpchar", "NCHAR(1)"],
    ["timestamp", "DATETIME2"],
    ["datetime", "DATETIME2"],
    ["timestamptz", "DATETIMEOFFSET"],
    ["date", "DATE"],
    ["time", "TIME"],
    ["boolean", "BIT"],
    ["bool", "BIT"],
    ["float", "FLOAT"],
    ["real", "REAL"],
    ["double", "FLOAT"],
    ["decimal", "DECIMAL"],
    ["numeric", "DECIMAL"],
    ["json", "NVARCHAR(MAX)"],
    ["jsonb", "NVARCHAR(MAX)"],
    ["uuid", "UNIQUEIDENTIFIER"],
    ["bytea", "VARBINARY(MAX)"],
    ["blob", "VARBINARY(MAX)"],
  ]);

  readonly nativeTypeMap = new Map([
    ["char", "CHAR"],
    ["nchar", "NCHAR"],
    ["varchar", "VARCHAR"],
    ["nvarchar", "NVARCHAR"],
    ["text", "TEXT"],
    ["ntext", "NTEXT"],
    ["bit", "BIT"],
    ["tinyint", "TINYINT"],
    ["smallint", "SMALLINT"],
    ["int", "INT"],
    ["integer", "INT"],
    ["bigint", "BIGINT"],
    ["decimal", "DECIMAL"],
    ["numeric", "NUMERIC"],
    ["money", "MONEY"],
    ["smallmoney", "SMALLMONEY"],
    ["float", "FLOAT"],
    ["real", "REAL"],
    ["date", "DATE"],
    ["time", "TIME"],
    ["datetime", "DATETIME"],
    ["datetime2", "DATETIME2"],
    ["smalldatetime", "SMALLDATETIME"],
    ["datetimeoffset", "DATETIMEOFFSET"],
    ["uniqueidentifier", "UNIQUEIDENTIFIER"],
    ["binary", "BINARY"],
    ["varbinary", "VARBINARY"],
    ["image", "IMAGE"],
    ["xml", "XML"],
    ["json", "JSON"],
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
      if (lower === "now()") return "DEFAULT GETDATE()";
      if (lower === "uuid()") return "DEFAULT NEWID()";
      if (lower === "current_date") {
        return "DEFAULT (CAST(GETDATE() AS DATE))";
      }
      if (lower === "current_time") {
        return "DEFAULT (CAST(GETDATE() AS TIME))";
      }
      return `DEFAULT ${trimmed}`;
    }
    if (kind === "identifier") {
      const upper = trimmed.toUpperCase();
      if (upper === "CURRENT_TIMESTAMP") return "DEFAULT GETDATE()";
      if (upper === "CURRENT_DATE") {
        return "DEFAULT (CAST(GETDATE() AS DATE))";
      }
      if (upper === "CURRENT_TIME") {
        return "DEFAULT (CAST(GETDATE() AS TIME))";
      }
      return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
    }

    if (lower === "null") return "DEFAULT NULL";
    if (lower === "now()" || lower === "current_timestamp") {
      return "DEFAULT GETDATE()";
    }
    if (lower === "current_date") {
      return "DEFAULT (CAST(GETDATE() AS DATE))";
    }
    if (lower === "current_time") {
      return "DEFAULT (CAST(GETDATE() AS TIME))";
    }
    if (lower === "uuid()") return "DEFAULT NEWID()";
    if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      return `DEFAULT ${trimmed}`;
    }
    if (lower === "true") return "DEFAULT 1";
    if (lower === "false") return "DEFAULT 0";
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/.test(trimmed)) {
      return `DEFAULT ${trimmed}`;
    }
    return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
  }

  quoteIdentifier(id: string): string {
    return `[${id.replace(/]/g, "]]")}]`;
  }
}
