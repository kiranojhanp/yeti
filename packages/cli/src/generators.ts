import type { Namespace } from "@yeti/parse";
import { MSSQLGenerator } from "@yeti/mssql-generator";
import { MySQLGenerator } from "@yeti/mysql-generator";
import { PostgresGenerator } from "@yeti/pg-generator";
import { SQLiteGenerator } from "@yeti/sqlite-generator";

export const DIALECTS = ["postgres", "sqlite", "mysql", "mssql"] as const;
export type Dialect = (typeof DIALECTS)[number];

export function isDialect(value: string): value is Dialect {
  return (DIALECTS as readonly string[]).includes(value);
}

export function generateSQL(ast: Namespace[], dialect: Dialect): string {
  switch (dialect) {
    case "postgres":
      return new PostgresGenerator().generateSQL(ast);
    case "sqlite":
      return new SQLiteGenerator().generateSQL(ast);
    case "mysql":
      return new MySQLGenerator().generateSQL(ast);
    case "mssql":
      return new MSSQLGenerator().generateSQL(ast);
  }
}
