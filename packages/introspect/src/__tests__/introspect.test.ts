import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import Database from "better-sqlite3";
import { YetiParser, resolveRelationships } from "@yeti-org/parse";
import { introspectPostgres } from "../postgres";
import { introspectSQLite } from "../sqlite";
import { introspectMySQL } from "../mysql";
import type { MySQLQueryable } from "../mysql";
import { introspectMSSQL } from "../mssql";
import type { MSSQLQueryable } from "../mssql";
import { renderSchema } from "../render";

describe("PostgreSQL introspection", () => {
  it("reconstructs a schema", async () => {
    const db = new PGlite();

    try {
      await db.exec(`
          CREATE SCHEMA app;
          CREATE TYPE app.status AS ENUM ('active', 'inactive');
          CREATE TYPE app.address AS (
            street TEXT,
            city TEXT,
            postal_code VARCHAR(16)
          );
          CREATE TABLE app.users (
            id SERIAL PRIMARY KEY,
            email VARCHAR(255) NOT NULL UNIQUE,
            status app.status,
            home app.address,
            tags TEXT[],
            balance NUMERIC(10, 2),
            created_at TIMESTAMP NOT NULL DEFAULT now()
          );
          CREATE TABLE app.posts (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL,
            body TEXT,
            CONSTRAINT posts_user_fk FOREIGN KEY (user_id)
              REFERENCES app.users(id) ON DELETE CASCADE
          );
          CREATE TABLE app.orders (
            id INTEGER NOT NULL,
            region VARCHAR(16) NOT NULL,
            PRIMARY KEY (id, region)
          );
          CREATE TABLE app.order_items (
            order_id INTEGER NOT NULL,
            region VARCHAR(16) NOT NULL,
            PRIMARY KEY (order_id, region),
            CONSTRAINT order_items_order_fk
              FOREIGN KEY (order_id, region)
              REFERENCES app.orders(id, region) ON DELETE CASCADE
          );
          CREATE INDEX posts_body_idx ON app.posts (body);
          CREATE VIEW app.active_users AS
            SELECT id, email FROM app.users;
          COMMENT ON TABLE app.users IS 'Application users';
          COMMENT ON COLUMN app.users.email IS 'Login email';
        `);

      const ast = await introspectPostgres(db, { schemas: ["app"] });
      const source = renderSchema(ast);

      expect(source).toContain("namespace app:");
      expect(source).toContain("enum status:");
      expect(source).toContain("type address:");
      expect(source).toContain("street: text");
      expect(source).toContain("postal_code: varchar(16)");
      expect(source).toContain("entity users @note('Application users'):");
      expect(source).toContain("id: serial @pk");
      expect(source).toContain(
        "email: varchar(255)! @unique @note('Login email')"
      );
      expect(source).toContain("status: status");
      expect(source).toContain("home: address");
      expect(source).toContain("tags: text[]");
      expect(source).toContain("balance: numeric(10, 2)");
      expect(source).toContain("created_at: timestamp! @default(now())");
      expect(source).toContain("user_id: integer!");
      expect(source).toContain(
        "ref posts.user_id > users.id [onDelete: cascade, map: 'posts_user_fk']"
      );
      expect(source).toContain("body: text @index");
      expect(source).not.toContain("posts: posts[]");
      expect(source).toContain(
        "ref order_items.(order_id, region) > orders.(id, region) [onDelete: cascade, map: 'order_items_order_fk']"
      );
      expect(source).toContain("view active_users @map('active_users'):");
      expect(source).toContain("email: varchar(255)");

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
    } finally {
      await db.close();
    }
  }, 30_000);

  it("disambiguates two foreign keys to the same target", async () => {
    const db = new PGlite();

    try {
      await db.exec(`
        CREATE SCHEMA app;
        CREATE TABLE app.users (id SERIAL PRIMARY KEY);
        CREATE TABLE app.posts (
          id SERIAL PRIMARY KEY,
          author_id INTEGER NOT NULL REFERENCES app.users(id),
          editor_id INTEGER REFERENCES app.users(id)
        );
      `);

      const ast = await introspectPostgres(db, { schemas: ["app"] });
      const source = renderSchema(ast);
      expect(source).toContain("inverse:");

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
      expect(resolveRelationships(parsed.ast).errors).toEqual([]);

      const names = resolveRelationships(parsed.ast)
        .relationships.flatMap((relationship) => relationship.properties)
        .filter((property) => property.entity === "users")
        .map((property) => property.name);

      expect(names).toHaveLength(2);
      expect(new Set(names).size).toBe(2);
    } finally {
      await db.close();
    }
  }, 30_000);

  it("keeps a foreign key to a table outside the introspected schemas", async () => {
    const db = new PGlite();

    try {
      await db.exec(`
        CREATE SCHEMA app;
        CREATE SCHEMA other;
        CREATE TABLE other.accounts (id SERIAL PRIMARY KEY);
        CREATE TABLE app.posts (
          id SERIAL PRIMARY KEY,
          account_id INTEGER NOT NULL,
          CONSTRAINT posts_account_fk FOREIGN KEY (account_id)
            REFERENCES other.accounts(id) ON DELETE CASCADE
        );
      `);

      const ast = await introspectPostgres(db, { schemas: ["app"] });
      const source = renderSchema(ast);

      expect(source).toContain("@fk(> other.accounts.id, onDelete: cascade)");
      expect(source).not.toContain("ref posts.account_id");

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
      expect(resolveRelationships(parsed.ast).errors).toEqual([]);
    } finally {
      await db.close();
    }
  }, 30_000);

  it("keeps a composite foreign key to a table outside the introspected schemas", async () => {
    const db = new PGlite();

    try {
      await db.exec(`
        CREATE SCHEMA app;
        CREATE SCHEMA other;
        CREATE TABLE other.pairs (a INTEGER, b TEXT, PRIMARY KEY (a, b));
        CREATE TABLE app.shipments (
          id SERIAL PRIMARY KEY,
          order_id INTEGER NOT NULL,
          region TEXT NOT NULL,
          CONSTRAINT shipments_pair_fk FOREIGN KEY (order_id, region)
            REFERENCES other.pairs(a, b) ON DELETE CASCADE
        );
      `);

      const ast = await introspectPostgres(db, { schemas: ["app"] });
      const source = renderSchema(ast);

      expect(source).toContain(
        "@fk((order_id, region), > other.pairs.(a, b), onDelete: cascade, name: 'shipments_pair_fk')"
      );
      expect(source).not.toContain("ref shipments.(order_id, region)");

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
      expect(resolveRelationships(parsed.ast).errors).toEqual([]);
    } finally {
      await db.close();
    }
  }, 30_000);
});

describe("SQLite introspection", () => {
  it("reconstructs a schema", () => {
    const db = new Database(":memory:");

    try {
      db.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          active BOOLEAN NOT NULL DEFAULT 1,
          status TEXT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          body TEXT
        );
        CREATE INDEX posts_body_idx ON posts (body);
        CREATE TABLE memberships (
          user_id INTEGER NOT NULL,
          team_id INTEGER NOT NULL,
          PRIMARY KEY (user_id, team_id)
        );
      `);

      const ast = introspectSQLite(db);
      const source = renderSchema(ast);

      expect(source).toContain("namespace main:");
      expect(source).toContain("id: serial @pk");
      expect(source).toContain("email: text! @unique");
      expect(source).toContain("active: boolean! @default(true)");
      expect(source).toContain("status: text");
      expect(source).toContain("created_at: text! @default(now())");
      expect(source).toContain("user_id: integer!");
      expect(source).toContain(
        "ref posts.user_id > users.id [onDelete: cascade]"
      );
      expect(source).toContain("body: text @index");
      expect(source).toContain(
        "entity memberships @primary_key(user_id, team_id):"
      );
      expect(source).toContain("user_id: integer");
      expect(source).toContain("team_id: integer");

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
    } finally {
      db.close();
    }
  });

  it("keeps a foreign key to a missing table", () => {
    const db = new Database(":memory:");

    try {
      db.exec(`
        CREATE TABLE posts (
          id INTEGER PRIMARY KEY,
          ghost_id INTEGER REFERENCES ghosts(id)
        );
      `);

      const ast = introspectSQLite(db);
      const source = renderSchema(ast);

      expect(source).toContain("@fk(> ghosts.id");
      expect(source).not.toContain("ref posts.ghost_id");

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
      expect(resolveRelationships(parsed.ast).errors).toEqual([]);
    } finally {
      db.close();
    }
  });
});

describe("MySQL introspection", () => {
  function createFake(): MySQLQueryable {
    const result = {
      schemas: [{ schema_name: "app" }],
      columns: [
        {
          table_schema: "app",
          table_name: "users",
          column_name: "id",
          data_type: "int",
          column_type: "int(11)",
          is_nullable: "NO",
          column_default: null,
          character_maximum_length: null,
          numeric_precision: 10,
          numeric_scale: 0,
          extra: "auto_increment",
          ordinal_position: 1,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "email",
          data_type: "varchar",
          column_type: "varchar(255)",
          is_nullable: "NO",
          column_default: null,
          character_maximum_length: 255,
          numeric_precision: null,
          numeric_scale: null,
          extra: "",
          ordinal_position: 2,
          column_comment: "Login email",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "status",
          data_type: "enum",
          column_type: "enum('active','inactive')",
          is_nullable: "YES",
          column_default: "active",
          character_maximum_length: 7,
          numeric_precision: null,
          numeric_scale: null,
          extra: "",
          ordinal_position: 3,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "balance",
          data_type: "decimal",
          column_type: "decimal(10,2)",
          is_nullable: "YES",
          column_default: "0.00",
          character_maximum_length: null,
          numeric_precision: 10,
          numeric_scale: 2,
          extra: "",
          ordinal_position: 4,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "created_at",
          data_type: "timestamp",
          column_type: "timestamp",
          is_nullable: "NO",
          column_default: "CURRENT_TIMESTAMP",
          character_maximum_length: null,
          numeric_precision: null,
          numeric_scale: null,
          extra: "",
          ordinal_position: 5,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "tenant_id",
          data_type: "int",
          column_type: "int(11)",
          is_nullable: "NO",
          column_default: null,
          character_maximum_length: null,
          numeric_precision: 10,
          numeric_scale: 0,
          extra: "",
          ordinal_position: 6,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "id",
          data_type: "bigint",
          column_type: "bigint(20)",
          is_nullable: "NO",
          column_default: null,
          character_maximum_length: null,
          numeric_precision: 20,
          numeric_scale: 0,
          extra: "auto_increment",
          ordinal_position: 1,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "user_id",
          data_type: "int",
          column_type: "int(11)",
          is_nullable: "NO",
          column_default: null,
          character_maximum_length: null,
          numeric_precision: 10,
          numeric_scale: 0,
          extra: "",
          ordinal_position: 2,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "body",
          data_type: "text",
          column_type: "text",
          is_nullable: "YES",
          column_default: null,
          character_maximum_length: 65535,
          numeric_precision: null,
          numeric_scale: null,
          extra: "",
          ordinal_position: 3,
          column_comment: "",
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "status",
          data_type: "enum",
          column_type: "enum('active','inactive')",
          is_nullable: "YES",
          column_default: "active",
          character_maximum_length: 7,
          numeric_precision: null,
          numeric_scale: null,
          extra: "",
          ordinal_position: 4,
          column_comment: "",
        },
      ],
      tableComments: [
        {
          table_schema: "app",
          table_name: "users",
          table_comment: "Application users",
        },
      ],
      constraints: [
        {
          table_schema: "app",
          table_name: "users",
          constraint_name: "PRIMARY",
          constraint_type: "PRIMARY KEY",
          column_name: "id",
          ordinal_position: 1,
        },
        {
          table_schema: "app",
          table_name: "users",
          constraint_name: "email",
          constraint_type: "UNIQUE",
          column_name: "email",
          ordinal_position: 1,
        },
        {
          table_schema: "app",
          table_name: "posts",
          constraint_name: "PRIMARY",
          constraint_type: "PRIMARY KEY",
          column_name: "id",
          ordinal_position: 1,
        },
      ],
      indexes: [
        {
          table_schema: "app",
          table_name: "users",
          index_name: "PRIMARY",
          non_unique: 0,
          seq_in_index: 1,
          column_name: "id",
        },
        {
          table_schema: "app",
          table_name: "users",
          index_name: "email",
          non_unique: 0,
          seq_in_index: 1,
          column_name: "email",
        },
        {
          table_schema: "app",
          table_name: "users",
          index_name: "users_created_at_idx",
          non_unique: 1,
          seq_in_index: 1,
          column_name: "created_at",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "PRIMARY",
          non_unique: 0,
          seq_in_index: 1,
          column_name: "id",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "posts_body_idx",
          non_unique: 1,
          seq_in_index: 1,
          column_name: "body",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "posts_user_status_idx",
          non_unique: 1,
          seq_in_index: 1,
          column_name: "user_id",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "posts_user_status_idx",
          non_unique: 1,
          seq_in_index: 2,
          column_name: "status",
        },
      ],
      referential: [
        {
          constraint_schema: "app",
          constraint_name: "posts_user_fk",
          delete_rule: "CASCADE",
          update_rule: "NO ACTION",
        },
      ],
      foreignKeys: [
        {
          constraint_name: "posts_user_fk",
          table_schema: "app",
          table_name: "posts",
          column_name: "user_id",
          foreign_table_schema: "app",
          foreign_table_name: "users",
          foreign_column_name: "id",
        },
      ],
    };

    return {
      async query<T>(sql: string): Promise<[T[], unknown]> {
        let rows: unknown[] = [];
        if (sql.includes("information_schema.schemata")) {
          rows = result.schemas;
        } else if (sql.includes("information_schema.columns c")) {
          rows = result.columns;
        } else if (sql.includes("table_comment")) {
          rows = result.tableComments;
        } else if (sql.includes("information_schema.table_constraints")) {
          rows = result.constraints;
        } else if (sql.includes("information_schema.statistics")) {
          rows = result.indexes;
        } else if (sql.includes("information_schema.referential_constraints")) {
          rows = result.referential;
        } else if (sql.includes("referenced_table_name")) {
          rows = result.foreignKeys;
        }
        return [rows as T[], undefined];
      },
    };
  }

  it("reconstructs a schema from information_schema", async () => {
    const ast = await introspectMySQL(createFake(), { schemas: ["app"] });
    const source = renderSchema(ast);

    expect(source).toContain("namespace app:");
    expect(source).toContain("enum users_status:");
    expect(source).toContain("enum posts_status:");
    expect(source).toContain("entity users @note('Application users'):");
    expect(source).toContain("id: serial @pk");
    expect(source).toContain(
      "email: varchar(255)! @unique @note('Login email')"
    );
    expect(source).toContain("status: users_status @default('active')");
    expect(source).toContain("balance: decimal(10, 2) @default(0.00)");
    expect(source).toContain("created_at: timestamp! @index @default(now())");
    expect(source).toContain("tenant_id: integer!");
    expect(source).toContain("id: bigserial @pk");
    expect(source).toContain("user_id: integer!");
    expect(source).toContain(
      "ref posts.user_id > users.id [onDelete: cascade, map: 'posts_user_fk']"
    );
    expect(source).toContain("body: text @index");
    expect(source).toContain("entity posts @index(user_id, status):");

    const parsed = new YetiParser(source).parse();
    expect(parsed.errors).toEqual([]);
  });
});

describe("MSSQL introspection", () => {
  function createFake(): MSSQLQueryable {
    const result = {
      schemas: [{ schema_name: "app" }],
      columns: [
        {
          table_schema: "app",
          table_name: "users",
          column_name: "id",
          data_type: "int",
          max_length: 4,
          precision: 10,
          scale: 0,
          is_nullable: false,
          is_identity: true,
          is_computed: false,
          column_id: 1,
          column_default: null,
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "email",
          data_type: "nvarchar",
          max_length: 510,
          precision: 0,
          scale: 0,
          is_nullable: false,
          is_identity: false,
          is_computed: false,
          column_id: 2,
          column_default: null,
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "is_active",
          data_type: "bit",
          max_length: 1,
          precision: 1,
          scale: 0,
          is_nullable: false,
          is_identity: false,
          is_computed: false,
          column_id: 3,
          column_default: "((1))",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "status",
          data_type: "nvarchar",
          max_length: 510,
          precision: 0,
          scale: 0,
          is_nullable: false,
          is_identity: false,
          is_computed: false,
          column_id: 4,
          column_default: "(N'active')",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "balance",
          data_type: "decimal",
          max_length: 9,
          precision: 10,
          scale: 2,
          is_nullable: true,
          is_identity: false,
          is_computed: false,
          column_id: 5,
          column_default: "((0.00))",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "created_at",
          data_type: "datetime2",
          max_length: 8,
          precision: 27,
          scale: 7,
          is_nullable: false,
          is_identity: false,
          is_computed: false,
          column_id: 6,
          column_default: "(getdate())",
        },
        {
          table_schema: "app",
          table_name: "users",
          column_name: "external_id",
          data_type: "uniqueidentifier",
          max_length: 16,
          precision: 0,
          scale: 0,
          is_nullable: true,
          is_identity: false,
          is_computed: false,
          column_id: 7,
          column_default: "(newid())",
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "id",
          data_type: "bigint",
          max_length: 8,
          precision: 19,
          scale: 0,
          is_nullable: false,
          is_identity: true,
          is_computed: false,
          column_id: 1,
          column_default: null,
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "user_id",
          data_type: "int",
          max_length: 4,
          precision: 10,
          scale: 0,
          is_nullable: false,
          is_identity: false,
          is_computed: false,
          column_id: 2,
          column_default: null,
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "body",
          data_type: "nvarchar",
          max_length: -1,
          precision: 0,
          scale: 0,
          is_nullable: true,
          is_identity: false,
          is_computed: false,
          column_id: 3,
          column_default: null,
        },
        {
          table_schema: "app",
          table_name: "posts",
          column_name: "tenant_id",
          data_type: "smallint",
          max_length: 2,
          precision: 5,
          scale: 0,
          is_nullable: false,
          is_identity: false,
          is_computed: false,
          column_id: 4,
          column_default: null,
        },
      ],
      tableComments: [
        {
          table_schema: "app",
          table_name: "users",
          table_comment: "Application users",
        },
      ],
      columnComments: [
        {
          table_schema: "app",
          table_name: "users",
          column_name: "email",
          column_comment: "Login email",
        },
      ],
      indexes: [
        {
          table_schema: "app",
          table_name: "users",
          index_name: "PK_users",
          is_primary_key: true,
          is_unique_constraint: false,
          is_unique: true,
          key_ordinal: 1,
          column_name: "id",
        },
        {
          table_schema: "app",
          table_name: "users",
          index_name: "UQ_users_email",
          is_primary_key: false,
          is_unique_constraint: true,
          is_unique: true,
          key_ordinal: 1,
          column_name: "email",
        },
        {
          table_schema: "app",
          table_name: "users",
          index_name: "IX_users_created_at",
          is_primary_key: false,
          is_unique_constraint: false,
          is_unique: false,
          key_ordinal: 1,
          column_name: "created_at",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "PK_posts",
          is_primary_key: true,
          is_unique_constraint: false,
          is_unique: true,
          key_ordinal: 1,
          column_name: "id",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "IX_posts_body",
          is_primary_key: false,
          is_unique_constraint: false,
          is_unique: false,
          key_ordinal: 1,
          column_name: "body",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "IX_posts_user_tenant",
          is_primary_key: false,
          is_unique_constraint: false,
          is_unique: false,
          key_ordinal: 1,
          column_name: "user_id",
        },
        {
          table_schema: "app",
          table_name: "posts",
          index_name: "IX_posts_user_tenant",
          is_primary_key: false,
          is_unique_constraint: false,
          is_unique: false,
          key_ordinal: 2,
          column_name: "tenant_id",
        },
      ],
      foreignKeys: [
        {
          constraint_name: "posts_user_fk",
          table_schema: "app",
          table_name: "posts",
          column_name: "user_id",
          foreign_table_schema: "app",
          foreign_table_name: "users",
          foreign_column_name: "id",
          delete_rule: "CASCADE",
          update_rule: "NO_ACTION",
        },
      ],
    };

    return {
      async query<T>(sql: string): Promise<{ recordset: T[] }> {
        let rows: unknown[] = [];
        if (
          sql.includes("sys.extended_properties") &&
          sql.includes("minor_id = 0")
        ) {
          rows = result.tableComments;
        } else if (
          sql.includes("sys.extended_properties") &&
          sql.includes("column_id = ep.minor_id")
        ) {
          rows = result.columnComments;
        } else if (sql.includes("sys.foreign_keys")) {
          rows = result.foreignKeys;
        } else if (sql.includes("sys.indexes")) {
          rows = result.indexes;
        } else if (sql.includes("FROM sys.columns AS c")) {
          rows = result.columns;
        } else if (sql.includes("s.name NOT IN")) {
          rows = result.schemas;
        }
        return { recordset: rows as T[] };
      },
    };
  }

  it("reconstructs a schema from sys catalogs", async () => {
    const ast = await introspectMSSQL(createFake(), { schemas: ["app"] });
    const source = renderSchema(ast);

    expect(source).toContain("namespace app:");
    expect(source).toContain("entity users @note('Application users'):");
    expect(source).toContain("id: serial @pk");
    expect(source).toContain(
      "email: varchar(255)! @unique @note('Login email')"
    );
    expect(source).toContain("is_active: boolean! @default(true)");
    expect(source).toContain("status: varchar(255)! @default('active')");
    expect(source).toContain("balance: numeric(10, 2) @default(0.00)");
    expect(source).toContain("created_at: timestamp! @index @default(now())");
    expect(source).toContain("external_id: uuid @default(uuid())");
    expect(source).toContain("id: bigserial @pk");
    expect(source).toContain("user_id: integer!");
    expect(source).toContain(
      "ref posts.user_id > users.id [onDelete: cascade, map: 'posts_user_fk']"
    );
    expect(source).toContain("body: varchar(max) @index");
    expect(source).toContain("tenant_id: smallint!");
    expect(source).toContain("entity posts @index(user_id, tenant_id):");

    const parsed = new YetiParser(source).parse();
    expect(parsed.errors).toEqual([]);
  });
});
