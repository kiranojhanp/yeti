import type { Namespace } from "@yeti-org/parse";

export const DIALECTS = ["postgres", "sqlite", "mysql", "mssql"] as const;
export type Dialect = (typeof DIALECTS)[number];

export function isDialect(value: string): value is Dialect {
  return (DIALECTS as readonly string[]).includes(value);
}

/**
 * Load only the generator for the selected dialect. This keeps the other
 * dialect packages (and their dependencies) out of the CLI's startup path.
 */
export async function generateSQL(
  ast: Namespace[],
  dialect: Dialect
): Promise<string> {
  switch (dialect) {
    case "postgres": {
      const { PostgresGenerator } = await import("@yeti-org/pg-generator");
      return new PostgresGenerator().generateSQL(ast);
    }
    case "sqlite": {
      const { SQLiteGenerator } = await import("@yeti-org/sqlite-generator");
      return new SQLiteGenerator().generateSQL(ast);
    }
    case "mysql": {
      const { MySQLGenerator } = await import("@yeti-org/mysql-generator");
      return new MySQLGenerator().generateSQL(ast);
    }
    case "mssql": {
      const { MSSQLGenerator } = await import("@yeti-org/mssql-generator");
      return new MSSQLGenerator().generateSQL(ast);
    }
  }
}
