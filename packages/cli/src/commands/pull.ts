import Database from "better-sqlite3";
import pg from "pg";
import type { Namespace } from "@yeti/parse";
import {
  introspectPostgres,
  introspectSQLite,
  renderSchema,
} from "@yeti/introspect";
import type {
  PostgresQueryable,
  SQLiteQueryable,
} from "@yeti/introspect";
import { EXIT } from "../errors";
import { writeOutput } from "../io";

const { Client } = pg;

export interface PullOptions {
  dialect?: string;
  url?: string;
  path?: string;
  schema?: string;
  namespace?: string;
  outFile?: string;
  header?: boolean;
  json?: boolean;
}

export async function runPull(options: PullOptions = {}): Promise<number> {
  const dialect = options.dialect ?? "postgres";

  if (dialect === "postgres") {
    if (!options.url) {
      process.stderr.write(
        'PostgreSQL introspection requires --url <connection-string>.\n'
      );
      return EXIT.USAGE;
    }

    const client = new Client({ connectionString: options.url });

    try {
      await client.connect();
      const ast = await introspectPostgres(
        client as unknown as PostgresQueryable,
        {
          schemas: options.schema ? [options.schema] : undefined,
        }
      );
      return emit(ast, options);
    } catch (error) {
      process.stderr.write(
        `PostgreSQL introspection failed: ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      return EXIT.INTERNAL;
    } finally {
      await client.end().catch(() => {});
    }
  }

  if (dialect === "sqlite") {
    if (!options.path) {
      process.stderr.write(
        "SQLite introspection requires --path <database-file>.\n"
      );
      return EXIT.USAGE;
    }

    let db: Database.Database | undefined;

    try {
      db = new Database(options.path, { readonly: true });
      const ast = introspectSQLite(db as unknown as SQLiteQueryable, {
        namespace: options.namespace,
      });
      return emit(ast, options);
    } catch (error) {
      process.stderr.write(
        `SQLite introspection failed: ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      return EXIT.INTERNAL;
    } finally {
      db?.close();
    }
  }

  process.stderr.write(
    `Unsupported dialect "${dialect}". Use "postgres" or "sqlite".\n`
  );
  return EXIT.USAGE;
}

function emit(ast: Namespace[], options: PullOptions): number {
  if (options.json) {
    process.stdout.write(JSON.stringify(ast, null, 2) + "\n");
    return EXIT.OK;
  }

  const source = renderSchema(ast, { header: options.header });
  writeOutput(source, options.outFile);
  return EXIT.OK;
}
