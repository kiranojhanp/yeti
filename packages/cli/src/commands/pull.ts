import type Database from "better-sqlite3";
import type { createConnection } from "mysql2/promise";
import type { ConnectionPool, config as MSSQLConfig } from "mssql";
import type { Namespace } from "@yeti-org/parse";
import type {
  MSSQLQueryable,
  MySQLQueryable,
  PostgresQueryable,
  SQLiteQueryable,
} from "@yeti-org/introspect";
import { EXIT } from "../errors";
import { writeOutput } from "../io";

type IntrospectModule = typeof import("@yeti-org/introspect");
let introspectModule: IntrospectModule | undefined;

async function loadIntrospect(): Promise<IntrospectModule> {
  introspectModule ??= await import("@yeti-org/introspect");
  return introspectModule;
}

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
        "PostgreSQL introspection requires --url <connection-string>.\n"
      );
      return EXIT.USAGE;
    }

    const [{ default: pg }, { introspectPostgres }] = await Promise.all([
      import("pg"),
      loadIntrospect(),
    ]);
    const client = new pg.Client({ connectionString: options.url });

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
      const [{ default: DatabaseCtor }, { introspectSQLite }] =
        await Promise.all([import("better-sqlite3"), loadIntrospect()]);
      db = new DatabaseCtor(options.path, { readonly: true });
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
      const [{ createConnection }, { introspectMySQL }] = await Promise.all([
        import("mysql2/promise"),
        loadIntrospect(),
      ]);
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
      const [{ introspectMSSQL }, mssql] = await Promise.all([
        loadIntrospect(),
        loadMSSQL(),
      ]);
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
    user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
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

async function emit(ast: Namespace[], options: PullOptions): Promise<number> {
  if (options.json) {
    process.stdout.write(JSON.stringify(ast, null, 2) + "\n");
    return EXIT.OK;
  }

  const { renderSchema } = await loadIntrospect();
  const source = renderSchema(ast, { header: options.header });
  writeOutput(source, options.outFile);
  return EXIT.OK;
}
