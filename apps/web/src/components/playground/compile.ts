import { YetiParser, type Namespace, type YetiError } from "@yeti/parse";
import { MSSQLGenerator } from "@yeti/mssql-generator";
import { MySQLGenerator } from "@yeti/mysql-generator";
import { PostgresGenerator } from "@yeti/pg-generator";
import { SQLiteGenerator } from "@yeti/sqlite-generator";
import { generateTypes, generateZod } from "@yeti/ts";
import { validate } from "@yeti/validate";

export const DIALECTS = [
  { id: "postgres", label: "PostgreSQL", short: "PG", file: "postgres.sql" },
  { id: "mysql", label: "MySQL", short: "MySQL", file: "mysql.sql" },
  { id: "sqlite", label: "SQLite", short: "SQLite", file: "sqlite.sql" },
  { id: "mssql", label: "SQL Server", short: "MSSQL", file: "mssql.sql" },
] as const;

export type Dialect = (typeof DIALECTS)[number]["id"];

export function isDialect(value: unknown): value is Dialect {
  return DIALECTS.some((dialect) => dialect.id === value);
}

const generators: Record<
  Dialect,
  () => { generateSQL(ast: Namespace[]): string }
> = {
  postgres: () => new PostgresGenerator(),
  mysql: () => new MySQLGenerator(),
  sqlite: () => new SQLiteGenerator(),
  mssql: () => new MSSQLGenerator(),
};

export interface CompileResult {
  ast: Namespace[];
  diagnostics: YetiError[];
  sql: string;
  types: string;
  zod: string;
}

export function compile(source: string, dialect: Dialect): CompileResult {
  const { ast, errors } = new YetiParser(source).parse();
  const diagnostics = [...errors, ...validate(ast)];

  if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    return { ast, diagnostics, sql: "", types: "", zod: "" };
  }

  const generate = (label: string, run: () => string): string => {
    try {
      return run();
    } catch (error) {
      diagnostics.push({
        message: `${label}: ${error instanceof Error ? error.message : String(error)}`,
        severity: "error",
        code: "GENERATE.ERROR",
      });
      return "";
    }
  };

  return {
    ast,
    diagnostics,
    sql: generate("SQL", () => generators[dialect]().generateSQL(ast)),
    types: generate("TypeScript", () => generateTypes(ast)),
    zod: generate("Zod", () => generateZod(ast)),
  };
}
