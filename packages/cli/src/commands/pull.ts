import Database from "better-sqlite3";
import { createConnection } from "mysql2/promise";
import type { ConnectionPool, config as MSSQLConfig } from "mssql";
import pg from "pg";
import type { Namespace } from "@yeti/parse";
import {
  introspectMSSQL,
  introspectMySQL,
  introspectPostgres,
  introspectSQLite,
  renderSchema,
} from "@yeti/introspect";
import type {
  MSSQLQueryable,
  MySQLQueryable,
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

  if (dialect === "mysql") {
    if (!options.url) {
      process.stderr.write(
        "MySQL introspection requires --url <connection-string>.\n"
      );
      return EXIT.USAGE;
    }

    let connection: Awaited<ReturnType<typeof createConnection>> | undefined;

    try {
      connection = await createConnection(options.url);
      const ast = await introspectMySQL(
        connection as unknown as MySQLQueryable,
        {
          schemas: options.schema ? [options.schema] : undefined,
        }
      );
      return emit(ast, options);
    } catch (error) {
      process.stderr.write(
        `MySQL introspection failed: ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      return EXIT.INTERNAL;
    } finally {
      await connection?.end().catch(() => {});
    }
  }

  if (dialect === "mssql") {
    if (!options.url) {
      process.stderr.write(
        "SQL Server introspection requires --url <connection-string>.\n"
      );
      return EXIT.USAGE;
    }

    let pool: ConnectionPool | undefined;

    try {
      const mssql = await loadMSSQL();
      pool = new mssql.ConnectionPool(parseMSSQLUrl(options.url));
      await pool.connect();
      const ast = await introspectMSSQL(
        {
          query: async <T>(sql: string) => {
            const result = await pool!.query<T>(sql);
            return { recordset: result.recordset };
          },
        },
        {
          schemas: options.schema ? [options.schema] : undefined,
        }
      );
      return emit(ast, options);
    } catch (error) {
      process.stderr.write(
        `SQL Server introspection failed: ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      return EXIT.INTERNAL;
    } finally {
      await pool?.close().catch(() => {});
    }
  }

  process.stderr.write(
    `Unsupported dialect "${dialect}". Use "postgres", "sqlite", "mysql", or "mssql".\n`
  );
  return EXIT.USAGE;
}

function parseMSSQLUrl(url: string): MSSQLConfig | string {
  if (!/^(sqlserver|mssql):\/\//i.test(url)) {
    return url;
  }

  const parsed = new URL(url);
  const database = parsed.pathname.replace(/^\//, "");
  const encrypt = parsed.searchParams.get("encrypt");
  const trustServerCertificate =
    parsed.searchParams.get("trustServerCertificate") ??
    parsed.searchParams.get("trustservercertificate");

  return {
    server: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 1433,
    database: database || undefined,
    user: parsed.username
      ? decodeURIComponent(parsed.username)
      : undefined,
    password: parsed.password
      ? decodeURIComponent(parsed.password)
      : undefined,
    options: {
      encrypt: encrypt ? encrypt === "true" : true,
      trustServerCertificate: trustServerCertificate === "true",
    },
  };
}

async function loadMSSQL(): Promise<typeof import("mssql")> {
  const loaded = (await import("mssql")) as unknown as {
    default?: typeof import("mssql");
  } & typeof import("mssql");

  return loaded.default ?? loaded;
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
