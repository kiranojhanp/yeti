import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { runPull } from "../commands/pull";
import { EXIT } from "../errors";

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  end: vi.fn(),
  introspectPostgres: vi.fn(),
  introspectSQLite: vi.fn(),
  introspectMySQL: vi.fn(),
  introspectMSSQL: vi.fn(),
  renderSchema: vi.fn(),
  mysqlConnect: vi.fn(),
  mysqlEnd: vi.fn(),
  mssqlConnect: vi.fn(),
  mssqlClose: vi.fn(),
  mssqlQuery: vi.fn(),
  mssqlUseDefault: true,
  poolConfigs: [] as unknown[],
}));

vi.mock("pg", () => ({
  default: {
    Client: class {
      connect = mocks.connect;
      end = mocks.end;
    },
  },
}));

vi.mock("mysql2/promise", () => ({
  createConnection: mocks.mysqlConnect,
}));

vi.mock("mssql", () => {
  class ConnectionPool {
    constructor(config: unknown) {
      mocks.poolConfigs.push(config);
    }
    connect = mocks.mssqlConnect;
    query = mocks.mssqlQuery;
    close = mocks.mssqlClose;
  }
  const module = { ConnectionPool };
  return {
    ...module,
    get default() {
      return mocks.mssqlUseDefault ? module : undefined;
    },
  };
});

vi.mock("@yeti-org/introspect", () => ({
  introspectPostgres: mocks.introspectPostgres,
  introspectSQLite: mocks.introspectSQLite,
  introspectMySQL: mocks.introspectMySQL,
  introspectMSSQL: mocks.introspectMSSQL,
  renderSchema: mocks.renderSchema,
}));

const ast = [
  {
    name: "main",
    entities: [],
    enums: [],
    partials: [],
    types: [],
    views: [],
    refs: [],
  },
];

const stdout: string[] = [];
const stderr: string[] = [];

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
    stdout.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
    stderr.push(String(chunk));
    return true;
  });
  mocks.connect.mockResolvedValue(undefined);
  mocks.end.mockResolvedValue(undefined);
  mocks.mysqlConnect.mockResolvedValue({
    end: mocks.mysqlEnd,
  });
  mocks.mysqlEnd.mockResolvedValue(undefined);
  mocks.mssqlConnect.mockResolvedValue(undefined);
  mocks.mssqlClose.mockResolvedValue(undefined);
  mocks.mssqlQuery.mockResolvedValue({ recordset: [] });
  mocks.introspectPostgres.mockResolvedValue(ast);
  mocks.introspectSQLite.mockReturnValue(ast);
  mocks.introspectMySQL.mockResolvedValue(ast);
  mocks.introspectMSSQL.mockResolvedValue(ast);
  mocks.renderSchema.mockReturnValue("rendered schema\n");
  mocks.mssqlUseDefault = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  stdout.length = 0;
  stderr.length = 0;
  mocks.poolConfigs.length = 0;
});

function tempDir() {
  return mkdtempSync(join(tmpdir(), "yeti-pull-"));
}

describe("runPull", () => {
  it("rejects unsupported dialects", async () => {
    expect(await runPull({ dialect: "oracle" })).toBe(EXIT.USAGE);
    expect(stderr.join("")).toContain('Unsupported dialect "oracle"');
  });

  describe("postgres", () => {
    it("requires a url", async () => {
      expect(await runPull({})).toBe(EXIT.USAGE);
      expect(stderr.join("")).toContain("requires --url");
    });

    it("introspects and emits a schema", async () => {
      const out = join(tempDir(), "schema.yeti");
      expect(
        await runPull({
          url: "postgres://localhost/db",
          schema: "public",
          outFile: out,
          header: true,
        })
      ).toBe(EXIT.OK);

      expect(mocks.connect).toHaveBeenCalled();
      expect(mocks.end).toHaveBeenCalled();
      expect(mocks.introspectPostgres).toHaveBeenCalledWith(expect.anything(), {
        schemas: ["public"],
      });
      expect(mocks.renderSchema).toHaveBeenCalledWith(ast, { header: true });
      expect(readFileSync(out, "utf8")).toBe("rendered schema\n");
    });

    it("emits JSON", async () => {
      expect(
        await runPull({ url: "postgres://localhost/db", json: true })
      ).toBe(EXIT.OK);
      expect(JSON.parse(stdout.join(""))[0].name).toBe("main");
    });

    it("reports connection failures", async () => {
      mocks.connect.mockRejectedValue(new Error("no server"));
      expect(
        await runPull({ url: "postgres://localhost/db" })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("PostgreSQL introspection failed: no server");
    });

    it("stringifies non-Error connection failures", async () => {
      mocks.connect.mockRejectedValue("nope");
      expect(
        await runPull({ url: "postgres://localhost/db" })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("PostgreSQL introspection failed: nope");
    });

    it("ignores failures while closing the client", async () => {
      mocks.end.mockRejectedValueOnce(new Error("close failed"));
      expect(await runPull({ url: "postgres://localhost/db" })).toBe(EXIT.OK);
    });
  });

  describe("sqlite", () => {
    it("requires a path", async () => {
      expect(await runPull({ dialect: "sqlite" })).toBe(EXIT.USAGE);
      expect(stderr.join("")).toContain("requires --path");
    });

    it("introspects a database file", async () => {
      // The driver receives the path; introspection itself is mocked.
      const out = join(tempDir(), "schema.yeti");
      const dbPath = join(tempDir(), "db.sqlite");
      const db = new Database(dbPath);
      db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY);");
      db.close();
      expect(
        await runPull({
          dialect: "sqlite",
          path: dbPath,
          namespace: "custom",
          outFile: out,
        })
      ).toBe(EXIT.OK);
      expect(mocks.introspectSQLite).toHaveBeenCalledWith(expect.anything(), {
        namespace: "custom",
      });
      expect(readFileSync(out, "utf8")).toBe("rendered schema\n");
    });

    it("reports unreadable databases", async () => {
      expect(
        await runPull({
          dialect: "sqlite",
          path: join(tempDir(), "missing.sqlite"),
        })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("SQLite introspection failed:");
    });

    it("stringifies non-Error introspection failures", async () => {
      const dbPath = join(tempDir(), "db.sqlite");
      const db = new Database(dbPath);
      db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY);");
      db.close();
      mocks.introspectSQLite.mockImplementationOnce(() => {
        throw "sqlite-boom";
      });

      expect(
        await runPull({ dialect: "sqlite", path: dbPath })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("SQLite introspection failed: sqlite-boom");
    });
  });

  describe("mysql", () => {
    it("requires a url", async () => {
      expect(await runPull({ dialect: "mysql" })).toBe(EXIT.USAGE);
      expect(stderr.join("")).toContain("requires --url");
    });

    it("introspects and emits JSON", async () => {
      expect(
        await runPull({
          dialect: "mysql",
          url: "mysql://localhost/db",
          schema: "app",
          json: true,
        })
      ).toBe(EXIT.OK);
      expect(mocks.mysqlConnect).toHaveBeenCalledWith("mysql://localhost/db");
      expect(mocks.introspectMySQL).toHaveBeenCalledWith(expect.anything(), {
        schemas: ["app"],
      });
      expect(mocks.mysqlEnd).toHaveBeenCalled();
      expect(JSON.parse(stdout.join(""))[0].name).toBe("main");
    });

    it("omits the schema filter when none is provided", async () => {
      expect(
        await runPull({ dialect: "mysql", url: "mysql://localhost/db", json: true })
      ).toBe(EXIT.OK);
      expect(mocks.introspectMySQL).toHaveBeenCalledWith(expect.anything(), {
        schemas: undefined,
      });
    });

    it("ignores failures while closing the connection", async () => {
      mocks.mysqlEnd.mockRejectedValueOnce(new Error("close failed"));
      expect(
        await runPull({ dialect: "mysql", url: "mysql://localhost/db", json: true })
      ).toBe(EXIT.OK);
    });

    it("reports Error and non-Error failures", async () => {
      mocks.mysqlConnect.mockRejectedValueOnce(new Error("refused"));
      expect(
        await runPull({ dialect: "mysql", url: "mysql://localhost/db" })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("MySQL introspection failed: refused");

      stderr.length = 0;
      mocks.mysqlConnect.mockRejectedValueOnce("down");
      expect(
        await runPull({ dialect: "mysql", url: "mysql://localhost/db" })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("MySQL introspection failed: down");
    });
  });

  describe("mssql", () => {
    it("requires a url", async () => {
      expect(await runPull({ dialect: "mssql" })).toBe(EXIT.USAGE);
      expect(stderr.join("")).toContain("requires --url");
    });

    it("parses sqlserver URLs and passes a queryable", async () => {
      expect(
        await runPull({
          dialect: "mssql",
          url: "sqlserver://user:pass@host:1444/db?encrypt=false&trustServerCertificate=true",
          schema: "dbo",
          json: true,
        })
      ).toBe(EXIT.OK);

      expect(mocks.poolConfigs[0]).toMatchObject({
        server: "host",
        port: 1444,
        database: "db",
        user: "user",
        password: "pass",
        options: { encrypt: false, trustServerCertificate: true },
      });
      const queryable = mocks.introspectMSSQL.mock.calls[0]![0];
      await queryable.query("SELECT 1");
      expect(mocks.mssqlQuery).toHaveBeenCalledWith("SELECT 1");
      expect(mocks.introspectMSSQL).toHaveBeenCalledWith(expect.anything(), {
        schemas: ["dbo"],
      });
      expect(mocks.mssqlClose).toHaveBeenCalled();
    });

    it("passes plain connection strings through and uses defaults", async () => {
      expect(
        await runPull({
          dialect: "mssql",
          url: "Server=host;Database=db",
          json: true,
        })
      ).toBe(EXIT.OK);
      expect(mocks.poolConfigs[0]).toBe("Server=host;Database=db");

      mocks.poolConfigs.length = 0;
      await runPull({
        dialect: "mssql",
        url: "mssql://host/db",
        json: true,
      });
      expect(mocks.poolConfigs[0]).toMatchObject({
        server: "host",
        port: 1433,
        database: "db",
        options: { encrypt: true, trustServerCertificate: false },
      });

      mocks.poolConfigs.length = 0;
      await runPull({
        dialect: "mssql",
        url: "mssql://host/",
        json: true,
      });
      expect(mocks.poolConfigs[0]).toMatchObject({ database: undefined });
    });

    it("falls back when the driver has no default export", async () => {
      mocks.mssqlUseDefault = false;
      expect(
        await runPull({
          dialect: "mssql",
          url: "Server=host",
          json: true,
        })
      ).toBe(EXIT.OK);
    });

    it("ignores failures while closing the pool", async () => {
      mocks.mssqlClose.mockRejectedValueOnce(new Error("close failed"));
      expect(
        await runPull({ dialect: "mssql", url: "Server=host", json: true })
      ).toBe(EXIT.OK);
    });

    it("reports Error and non-Error failures", async () => {
      mocks.mssqlConnect.mockRejectedValueOnce(new Error("closed"));
      expect(
        await runPull({
          dialect: "mssql",
          url: "Server=host",
        })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("SQL Server introspection failed: closed");

      stderr.length = 0;
      mocks.mssqlConnect.mockRejectedValueOnce("closed");
      expect(
        await runPull({
          dialect: "mssql",
          url: "Server=host",
        })
      ).toBe(EXIT.INTERNAL);
      expect(stderr.join("")).toContain("SQL Server introspection failed: closed");
    });
  });
});
