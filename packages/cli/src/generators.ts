import type { Namespace } from "@yeti/parse";
import { PostgresGenerator } from "@yeti/pg-generator";
import { SQLiteGenerator } from "@yeti/sqlite-generator";

export const DIALECTS = ["postgres", "sqlite"] as const;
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
  }
}
