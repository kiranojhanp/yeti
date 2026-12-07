import { YetiParser, type Namespace, type YetiError } from "@yeti-org/parse";
import { MSSQLGenerator } from "@yeti-org/mssql-generator";
import { MySQLGenerator } from "@yeti-org/mysql-generator";
import { PostgresGenerator } from "@yeti-org/pg-generator";
import { SQLiteGenerator } from "@yeti-org/sqlite-generator";
import { generateTypes, generateZod } from "@yeti-org/ts";
import { validate } from "@yeti-org/validate";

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

export interface AnalysisResult {
  ast: Namespace[];
  diagnostics: YetiError[];
}

export interface CompileResult extends AnalysisResult {
  sql: string;
  types: string;
  zod: string;
}

/**
 * Parse + validate once per source. Dialect changes reuse this result.
 */
export function analyze(source: string): AnalysisResult {
  const { ast, errors } = new YetiParser(source).parse();
  return { ast, diagnostics: [...errors, ...validate(ast)] };
}

const outputCache = new WeakMap<AnalysisResult, Map<Dialect, CompileResult>>();

/**
 * Generate outputs for an already-analyzed schema. Results are cached per
 * analysis/dialect so switching dialect back and forth does not re-run the
 * generators or re-validate.
 */
export function compileFromAnalysis(
  analysis: AnalysisResult,
  dialect: Dialect
): CompileResult {
  let byDialect = outputCache.get(analysis);
  if (!byDialect) {
    byDialect = new Map();
    outputCache.set(analysis, byDialect);
  }

  const cached = byDialect.get(dialect);
  if (cached) return cached;

  const diagnostics = [...analysis.diagnostics];

  if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    const result = { ...analysis, diagnostics, sql: "", types: "", zod: "" };
    byDialect.set(dialect, result);
    return result;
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

  const result = {
    ast: analysis.ast,
    diagnostics,
    sql: generate("SQL", () => generators[dialect]().generateSQL(analysis.ast)),
    types: generate("TypeScript", () => generateTypes(analysis.ast)),
    zod: generate("Zod", () => generateZod(analysis.ast)),
  };
  byDialect.set(dialect, result);
  return result;
}

export function compile(source: string, dialect: Dialect): CompileResult {
  return compileFromAnalysis(analyze(source), dialect);
}
