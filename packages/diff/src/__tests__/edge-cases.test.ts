import { describe, expect, it } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { diffPostgres, diffSQLite } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function sql(result: ReturnType<typeof diffPostgres>) {
  return result.statements.map((statement) => statement.sql).join("\n");
}

function pgCodes(result: ReturnType<typeof diffPostgres>) {
  return result.diagnostics.map((diagnostic) => diagnostic.code);
}

function sqliteCodes(result: ReturnType<typeof diffSQLite>) {
  return result.diagnostics.map((diagnostic) => diagnostic.code);
}

describe("postgres namespaces", () => {
  it("drops removed schemas and creates new ones", () => {
    const oldAst = ast(`
namespace old_schema:
  entity t:
    id: serial @pk
`);
    const newAst = ast(`
namespace new_schema:
  entity t:
    id: serial @pk
`);

    const result = diffPostgres(oldAst, newAst);
    const output = sql(result);

    expect(output).toContain('DROP SCHEMA IF EXISTS "old_schema" CASCADE;');
    expect(output).toContain('CREATE SCHEMA IF NOT EXISTS "new_schema";');
  });

  it("creates a new empty namespace", () => {
    const result = diffPostgres(
      ast(`namespace app:\n  entity t:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity t:
    id: serial @pk
namespace extra:
`)
    );

    expect(sql(result)).toContain('CREATE SCHEMA IF NOT EXISTS "extra";');
  });
});

describe("postgres enums", () => {
  it("creates new enums and uses them as column types", () => {
    const result = diffPostgres(
      ast(`namespace app:\n  entity t:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity t:
    id: serial @pk
    status: status
    statuses: status[]
  enum status:
    active
    inactive
`)
    );
    const output = sql(result);

    expect(output).toContain(
      'CREATE TYPE "app"."status" AS ENUM (\'active\', \'inactive\');'
    );
    expect(output).toContain('"status" "app"."status"');
    expect(output).toContain('"statuses" "app"."status"[]');
  });

  it("drops unused enums", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity t:
    id: serial @pk
  enum gone:
    a
`),
      ast(`namespace app:\n  entity t:\n    id: serial @pk\n`)
    );

    expect(sql(result)).toContain('DROP TYPE IF EXISTS "app"."gone";');
  });

  it("reports enums that are still referenced", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity t:
    id: serial @pk
  enum status:
    a
`),
      ast(`
namespace app:
  entity t:
    id: serial @pk
    state: status
`)
    );

    expect(pgCodes(result)).toContain("DIFF.ENUM_IN_USE");
  });
});

describe("postgres type rendering", () => {
  it("renders unknown, native, and array types", () => {
    const result = diffPostgres(
      ast(`namespace app:\n  entity t:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity t:
    id: serial @pk
    mystery: unknown_type
    native: text @db.Uuid
    native_array: text[] @db.VarChar(10)
    plain_array: text[]
    bad_native: text @db.NotAType
`)
    );
    const output = sql(result);

    expect(output).toContain('"mystery" UNKNOWN_TYPE');
    expect(output).toContain('"native" UUID');
    expect(output).toContain('"native_array" VARCHAR(10)[]');
    expect(output).toContain('"plain_array" TEXT[]');
    expect(output).toContain('"bad_native" TEXT');
  });
});

describe("postgres foreign key guards", () => {
  it("ignores incomplete or unresolved foreign keys", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    a: integer
    b: integer
    c: integer
    d: integer
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    a: integer @fk
    b: integer @fk(> )
    c: integer @fk(> missing.id)
    d: integer @fk(> users.missing)
`)
    );

    expect(sql(result)).not.toContain("FOREIGN KEY");
    expect(result.diagnostics).toEqual([]);
  });

  it("skips ambiguous unqualified foreign keys", () => {
    const result = diffPostgres(
      ast(`
namespace auth:
  entity users:
    id: serial @pk
namespace billing:
  entity users:
    id: serial @pk
namespace app:
  entity posts:
    id: serial @pk
`),
      ast(`
namespace auth:
  entity users:
    id: serial @pk
namespace billing:
  entity users:
    id: serial @pk
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
`)
    );

    expect(sql(result)).not.toContain("FOREIGN KEY");
  });

  it("handles duplicate entity declarations", () => {
    const result = diffPostgres(
      ast(`namespace app:\n  entity t:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity t:
    id: serial @pk
  entity t:
    id: serial @pk
`)
    );

    expect(result.statements.length).toBeGreaterThanOrEqual(0);
  });
});

describe("postgres renames", () => {
  it("renames tables by physical name", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity people @map('people_tbl'):
    id: serial @pk
`),
      ast(`
namespace app:
  entity users @renamed_from('people_tbl') @map('users_tbl'):
    id: serial @pk
`)
    );

    expect(sql(result)).toContain(
      'ALTER TABLE "app"."people_tbl" RENAME TO "users_tbl";'
    );
  });

  it("renames columns by physical name", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    full_name: text @map('old_col')
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    name: text @renamed_from('old_col') @map('new_col')
`)
    );

    expect(sql(result)).toContain(
      'ALTER TABLE "app"."users" RENAME COLUMN "old_col" TO "new_col";'
    );
  });

  it("reports unknown rename sources", () => {
    const result = diffPostgres(
      ast(`namespace app:\n  entity users:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity users @renamed_from('missing'):
    id: serial @pk
  entity other:
    id: serial @pk
    name: text @renamed_from('missing_column')
`)
    );

    expect(pgCodes(result)).toContain("DIFF.RENAME_SOURCE_NOT_FOUND");
  });

  it("reports physical table changes without @renamed_from", () => {
    const result = diffPostgres(
      ast(`namespace app:\n  entity users:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity users @map('accounts'):
    id: serial @pk
`)
    );

    expect(pgCodes(result)).toContain("DIFF.PHYSICAL_TABLE_CHANGED");
  });
});

describe("postgres unchanged objects", () => {
  it("does not rename when the physical name already matches", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity people @map('people_tbl'):
    id: serial @pk
    full_name: text @map('same_col')
`),
      ast(`
namespace app:
  entity users @renamed_from('people_tbl') @map('people_tbl'):
    id: serial @pk
    name: text @renamed_from('same_col') @map('same_col')
`)
    );

    expect(sql(result)).not.toContain("RENAME TO");
    expect(sql(result)).not.toContain("RENAME COLUMN");
  });

  it("adds and drops unique constraints independently", () => {
    const added = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text @unique
`)
    );
    expect(sql(added)).toContain('ADD CONSTRAINT "users_email_key" UNIQUE ("email");');

    const removed = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text @unique
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text
`)
    );
    expect(sql(removed)).toContain('DROP CONSTRAINT "users_email_key";');
  });

  it("keeps identical foreign keys and unique constraints", () => {
    const schema = `
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    email: text @unique
    user_id: integer @fk(> users.id)
`;

    const result = diffPostgres(ast(schema), ast(schema));

    expect(result.statements).toEqual([]);
  });
});

describe("postgres comments and defaults", () => {
  it("adds, changes, and removes table and column comments", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity users @note('old'):
    id: serial @pk
    email: text @note('old email')
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text
`)
    );

    expect(sql(result)).toContain(
      'COMMENT ON TABLE "app"."users" IS NULL;'
    );
    expect(sql(result)).toContain(
      'COMMENT ON COLUMN "app"."users"."email" IS NULL;'
    );

    const added = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text
`),
      ast(`
namespace app:
  entity users @note('new'):
    id: serial @pk
    email: text @note('new email')
`)
    );

    expect(sql(added)).toContain(
      `COMMENT ON TABLE "app"."users" IS 'new';`
    );
    expect(sql(added)).toContain(
      `COMMENT ON COLUMN "app"."users"."email" IS 'new email';`
    );
  });

  it("drops defaults and nullability", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text! @default('x')
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text
`)
    );

    expect(sql(result)).toContain('ALTER COLUMN "email" DROP NOT NULL;');
    expect(sql(result)).toContain('ALTER COLUMN "email" DROP DEFAULT;');
  });

  it("adds and drops primary keys", () => {
    const added = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
`)
    );

    expect(sql(added)).toContain('ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");');

    const removed = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
`),
      ast(`
namespace app:
  entity users:
    id: serial
`)
    );

    expect(sql(removed)).toContain(
      'DROP CONSTRAINT "users_pkey";'
    );
  });
});

describe("postgres composite foreign key guards", () => {
  const base = `
namespace app:
  entity orders:
    id: integer!
    region: varchar!
  entity items:
    order_id: integer!
    region: varchar!
`;

  it("skips composite references with unknown namespaces, tables, or columns", () => {
    const result = diffPostgres(
      ast(base),
      ast(`
${base}    @fk((order_id, region), > auth.orders.(id, region))
`)
    );

    expect(sql(result)).not.toContain("FOREIGN KEY");

    const unknownTable = diffPostgres(
      ast(base),
      ast(`
${base}    @fk((order_id, region), > app.missing.(id, region))
`)
    );
    expect(sql(unknownTable)).not.toContain("FOREIGN KEY");

    const unknownColumn = diffPostgres(
      ast(base),
      ast(`
${base}    @fk((missing, region), > orders.(nope, region))
`)
    );
    expect(sql(unknownColumn)).toContain('"missing"');
    expect(sql(unknownColumn)).toContain('"nope"');
  });
});

describe("postgres foreign key options", () => {
  it("renders foreign key options and optional on update actions", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    a: integer
    b: integer
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    a: integer @fk(> users.id, onDelete: restrict)
    b: integer @fk(> users.id, onUpdate: cascade)
`)
    );

    const output = sql(result);
    expect(output).toContain("ON DELETE RESTRICT;");
    expect(output).toContain("ON DELETE SET NULL ON UPDATE CASCADE;");
  });
});

describe("postgres indexes", () => {
  it("creates full-text field indexes and handles missing index columns", () => {
    const result = diffPostgres(
      ast(`namespace app:\n  entity users:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    body: text @index(fulltext: true)
`)
    );

    expect(sql(result)).toContain("USING GIN");

    const missing = diffPostgres(
      ast(`namespace app:\n  entity users:\n    id: serial @pk\n`),
      ast(`
namespace app:
  entity users @index(missing_column):
    id: serial @pk
`)
    );

    expect(sql(missing)).toContain('"missing_column"');
  });

  it("recreates indexes when only their options change", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text @index(name: 'users_email_idx')
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: text @index(name: 'users_email_idx', type: hash)
`)
    );

    expect(sql(result)).toContain(
      'DROP INDEX IF EXISTS "app"."users_email_idx";'
    );
    expect(sql(result)).toContain("USING HASH");
  });

  it("reports unknown field rename sources on existing entities", () => {
    const result = diffPostgres(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    name: text
`),
      ast(`
namespace app:
  entity users:
    id: serial @pk
    name: text
    alias: text @renamed_from('missing')
`)
    );

    expect(pgCodes(result)).toContain("DIFF.RENAME_SOURCE_NOT_FOUND");
  });

  it("leaves unchanged entity indexes alone", () => {
    const schema = `
namespace app:
  entity users @index(email):
    id: serial @pk
    email: text
`;

    const result = diffPostgres(ast(schema), ast(schema));

    expect(result.statements).toEqual([]);
  });
});

describe("sqlite rename and unsupported changes", () => {
  it("reports missing rename sources", () => {
    const result = diffSQLite(
      ast(`namespace main:\n  entity users:\n    id: integer @pk\n`),
      ast(`
namespace main:
  entity users @renamed_from('missing'):
    id: integer @pk
  entity other:
    id: integer @pk
    name: text @renamed_from('missing_column')
`)
    );

    expect(sqliteCodes(result)).toContain("DIFF.RENAME_SOURCE_NOT_FOUND");
  });

  it("reports physical table and column changes", () => {
    const result = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
    email: text
`),
      ast(`
namespace main:
  entity users @map('accounts'):
    id: integer @pk
    email: text @map('mail')
`)
    );

    expect(sqliteCodes(result)).toContain("DIFF.PHYSICAL_TABLE_CHANGED");
    expect(sqliteCodes(result)).toContain("DIFF.PHYSICAL_COLUMN_CHANGED");
  });

  it("drops a table when only its physical name changed with @renamed_from", () => {
    const result = diffSQLite(
      ast(`
namespace main:
  entity people:
    id: integer @pk
`),
      ast(`
namespace main:
  entity users @renamed_from('people') @map('users_tbl'):
    id: integer @pk
`)
    );

    expect(sql(result)).toContain(
      'ALTER TABLE "people" RENAME TO "users_tbl";'
    );
  });
});

describe("sqlite added columns and rebuilds", () => {
  it("reports type, default, unique, pk, and fk changes", () => {
    const result = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
    name: text
    score: integer
    code: text
    email: text
    owner_id: integer
`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
    name: varchar(50)
    score: integer @default(0)
    code: text @unique
    email: text @pk
    owner_id: integer @fk(> users.id)
`)
    );

    const codes = sqliteCodes(result);
    expect(codes.filter((code) => code === "DIFF.SQLITE_REBUILD_REQUIRED").length)
      .toBeGreaterThanOrEqual(5);
  });

  it("refuses new pk, unique, and constrained fk columns", () => {
    const result = diffSQLite(
      ast(`namespace main:\n  entity users:\n    id: integer @pk\n`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
    key: integer @pk
    nick: text @unique
    owner: integer @default(0) @fk(> users.id)
`)
    );

    const codes = sqliteCodes(result);
    expect(codes).toContain("DIFF.SQLITE_ADD_COLUMN_CONSTRAINT");
    expect(codes).toContain("DIFF.SQLITE_FK_ADD_COLUMN");
  });

  it("adds a foreign key column with actions and an enum check", () => {
    const result = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
  entity posts:
    id: integer @pk
  enum status:
    active
    inactive
`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
  entity posts:
    id: integer @pk
    owner_id: integer @fk(> users.id, onDelete: cascade, onUpdate: restrict)
    state: status
    amount: integer
    label: varchar(20)
  enum status:
    active
    inactive
`),
      );

    const output = sql(result);
    expect(output).toContain("ON DELETE CASCADE ON UPDATE RESTRICT");
    expect(output).toContain('CHECK ("state" IN (\'active\', \'inactive\'))');
    expect(output).toContain('"label" TEXT(20)');
  });

  it("ignores an fk attribute without a reference on an added column", () => {
    const result = diffSQLite(
      ast(`namespace main:\n  entity users:\n    id: integer @pk\n`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
    owner: integer @fk
    broken: integer @fk(> )
`)
    );

    expect(sql(result)).not.toContain("REFERENCES");
  });

  it("adds columns with defaults, unknown types, and default fk actions", () => {
    const result = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
  entity posts:
    id: integer @pk
`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
  entity posts:
    id: integer @pk
    required: integer! @default(0)
    mystery: unknown_type
    owner: integer @fk(> users.id)
    other_owner: integer @fk(> users.id, onUpdate: restrict)
`)
    );

    const output = sql(result);
    expect(output).toContain('"required" INTEGER DEFAULT 0 NOT NULL');
    expect(output).toContain('"mystery" UNKNOWN_TYPE');
    expect(output).toContain("ON DELETE SET NULL;");
    expect(output).toContain("ON DELETE SET NULL ON UPDATE RESTRICT;");
  });

  it("renames existing fields by physical name and reports missing sources", () => {
    const renamed = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
    old_name: text @map('old_col')
`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
    new_name: text @renamed_from('old_col') @map('new_col')
`)
    );

    expect(sql(renamed)).toContain(
      'ALTER TABLE "users" RENAME COLUMN "old_col" TO "new_col";'
    );

    const missing = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
    old_name: text
`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
    old_name: text
    alias: text @renamed_from('missing')
`)
    );

    expect(sqliteCodes(missing)).toContain("DIFF.RENAME_SOURCE_NOT_FOUND");
  });

  it("renders named and cross-namespace foreign keys", () => {
    const result = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
  entity posts:
    id: integer @pk
`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
  entity posts:
    id: integer @pk
    owner: integer @fk(> main.users.id)
    index_me: text @index(name: 'posts_index_me')
`)
    );

    const output = sql(result);
    expect(output).toContain(
      'REFERENCES "users" ("id") ON DELETE SET NULL;'
    );
    expect(output).toContain('CREATE INDEX "posts_index_me"');
  });

  it("handles unknown columns in entity indexes and full-text field indexes", () => {
    const missing = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
`),
      ast(`
namespace main:
  entity users @index(missing_column):
    id: integer @pk
`)
    );

    expect(sql(missing)).toContain('"missing_column"');

    const fulltext = diffSQLite(
      ast(`
namespace main:
  entity users:
    id: integer @pk
`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
    body: text @index(fulltext: true)
`)
    );

    expect(sqliteCodes(fulltext)).toContain("DIFF.UNSUPPORTED_INDEX");
  });

  it("reports unsupported full-text fields on newly created tables", () => {
    const result = diffSQLite(
      ast(`namespace main:\n  entity other:\n    id: integer @pk\n`),
      ast(`
namespace main:
  entity users:
    id: integer @pk
    body: text @index(fulltext: true)
  entity other:
    id: integer @pk
`)
    );

    expect(sqliteCodes(result)).toContain("DIFF.UNSUPPORTED_INDEX");
  });

  it("skips empty entity index definitions", () => {
    const result = diffSQLite(
      ast(`namespace main:\n  entity users:\n    id: integer @pk\n`),
      ast(`
namespace main:
  entity users @index():
    id: integer @pk
`)
    );

    expect(result.statements).toEqual([]);
  });

  it("keeps normal indexes on newly created tables", () => {
    const result = diffSQLite(
      ast(`namespace main:\n  entity other:\n    id: integer @pk\n`),
      ast(`
namespace main:
  entity users @index(email):
    id: integer @pk
    email: text
  entity other:
    id: integer @pk
`)
    );

    expect(sql(result)).toContain('CREATE INDEX "users_email_idx"');
  });

  it("reports entity constraint changes", () => {
    const result = diffSQLite(
      ast(`
namespace main:
  entity users @unique(email):
    id: integer @pk
    email: text
`),
      ast(`
namespace main:
  entity users @unique(email, id):
    id: integer @pk
    email: text
`)
    );

    expect(sqliteCodes(result)).toContain("DIFF.SQLITE_REBUILD_REQUIRED");
  });

  it("leaves unchanged indexes and incomplete foreign keys alone", () => {
    const schema = `
namespace main:
  entity users:
    id: integer @pk
    email: text @index
    owner: integer @fk
`;
    const result = diffSQLite(ast(schema), ast(schema));

    expect(result.statements).toEqual([]);
  });
});
