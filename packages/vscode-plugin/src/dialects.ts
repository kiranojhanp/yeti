import { MSSQLGenerator } from "@yeti-org/mssql-generator";
import { MySQLGenerator } from "@yeti-org/mysql-generator";
import type { Namespace } from "@yeti-org/parse";
import { PostgresGenerator } from "@yeti-org/pg-generator";
import { SQLiteGenerator } from "@yeti-org/sqlite-generator";

export const DIALECTS = ["postgres", "mysql", "sqlite", "mssql"] as const;

export type Dialect = (typeof DIALECTS)[number];

export const DIALECT_LABELS: Record<Dialect, string> = {
  postgres: "PostgreSQL",
  mysql: "MySQL",
  sqlite: "SQLite",
  mssql: "SQL Server",
};

export const DIALECT_DESCRIPTIONS: Record<Dialect, string> = {
  postgres:
    "PostgreSQL DDL, including enums, serial columns, and composite types",
  mysql: "MySQL DDL with MySQL type mappings",
  sqlite: "SQLite DDL for a single-file database",
  mssql: "SQL Server DDL with T-SQL types and batch separators",
};

export function isDialect(value: unknown): value is Dialect {
  return (
    typeof value === "string" && (DIALECTS as readonly string[]).includes(value)
  );
}

export function generateSQL(ast: Namespace[], dialect: Dialect): string {
  switch (dialect) {
    case "postgres":
      return new PostgresGenerator().generateSQL(ast);
    case "mysql":
      return new MySQLGenerator().generateSQL(ast);
    case "sqlite":
      return new SQLiteGenerator().generateSQL(ast);
    case "mssql":
      return new MSSQLGenerator().generateSQL(ast);
  }
}
