import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { diffPostgres } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function sql(result: ReturnType<typeof diffPostgres>) {
  return result.statements.map((statement) => statement.sql).join("\n");
}

describe("tables", () => {
  it("creates new tables", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
`);

    const result = diffPostgres(oldAst, newAst);

    expect(result.diagnostics).toEqual([]);
    expect(sql(result)).toContain('CREATE TABLE "app"."posts"');
    expect(result.statements.every((statement) => !statement.destructive)).toBe(
      true
    );
  });

  it("drops removed tables destructively", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
`);

    const result = diffPostgres(oldAst, newAst);
    const drop = result.statements.find((statement) =>
      statement.sql.includes('DROP TABLE "app"."posts"')
    );

    expect(drop).toBeDefined();
    expect(drop?.destructive).toBe(true);
  });

  it("renames tables via @renamed_from", () => {
    const oldAst = ast(`
namespace app:
  entity people:
    id: serial @pk
`);
    const newAst = ast(`
namespace app:
  entity users @renamed_from('people'):
    id: serial @pk
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain(
      'ALTER TABLE "app"."people" RENAME TO "users";'
    );
    expect(sql(result)).not.toContain("DROP TABLE");
    expect(sql(result)).not.toContain("CREATE TABLE");
  });

  it("drops old-named columns and constraints before renaming", () => {
    const oldAst = ast(`
namespace app:
  entity people:
    id: serial @pk
    email: varchar @unique
    legacy: text @index
`);
    const newAst = ast(`
namespace app:
  entity users @renamed_from('people'):
    id: serial @pk
    email: varchar
`);

    const result = diffPostgres(oldAst, newAst);
    const output = sql(result);

    expect(output).toContain(
      'ALTER TABLE "app"."people" DROP COLUMN "legacy";'
    );
    expect(output).toContain(
      'ALTER TABLE "app"."people" DROP CONSTRAINT "people_email_key";'
    );
    expect(output).toContain('ALTER TABLE "app"."people" RENAME TO "users";');
  });
});

describe("columns", () => {
  it("adds columns", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)!
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain(
      'ALTER TABLE "app"."users" ADD COLUMN "email" VARCHAR(255) NOT NULL;'
    );
    expect(
      result.diagnostics.some(
        (diagnostic) => diagnostic.code === "DIFF.NOT_NULL_WITHOUT_DEFAULT"
      )
    ).toBe(true);
  });

  it("drops columns destructively", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
`);

    const result = diffPostgres(oldAst, newAst);
    const drop = result.statements.find((statement) =>
      statement.sql.includes('DROP COLUMN "email"')
    );

    expect(drop).toBeDefined();
    expect(drop?.destructive).toBe(true);
  });

  it("renames columns via @renamed_from", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    full_name: varchar
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: varchar @renamed_from('full_name')
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain(
      'ALTER TABLE "app"."users" RENAME COLUMN "full_name" TO "name";'
    );
    expect(sql(result)).not.toContain("DROP COLUMN");
    expect(sql(result)).not.toContain("ADD COLUMN");
  });

  it("changes types, nullability, and defaults", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: varchar
    created_at: timestamp
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: text!
    created_at: timestamp @default(now())
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain(
      'ALTER COLUMN "name" TYPE TEXT USING "name"::TEXT;'
    );
    expect(sql(result)).toContain('ALTER COLUMN "name" SET NOT NULL;');
    expect(sql(result)).toContain(
      'ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;'
    );
  });

  it("detects physical name changes without @renamed_from", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: varchar
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: varchar @map('full_name')
`);

    const result = diffPostgres(oldAst, newAst);

    expect(
      result.diagnostics.some(
        (diagnostic) => diagnostic.code === "DIFF.PHYSICAL_COLUMN_CHANGED"
      )
    ).toBe(true);
  });
});

describe("indexes and constraints", () => {
  it("adds and drops field indexes", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar @index
`);

    const added = diffPostgres(oldAst, newAst);
    expect(sql(added)).toContain(
      'CREATE INDEX "users_email_idx" ON "app"."users" ("email");'
    );

    const removed = diffPostgres(newAst, oldAst);
    expect(sql(removed)).toContain(
      'DROP INDEX IF EXISTS "app"."users_email_idx";'
    );
  });

  it("adds and drops foreign keys", () => {
    const withoutFk = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer
`);
    const withFk = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
`);

    const added = diffPostgres(withoutFk, withFk);
    expect(sql(added)).toContain(
      'ADD CONSTRAINT "user_id" FOREIGN KEY ("user_id") REFERENCES "app"."users" ("id") ON DELETE SET NULL;'
    );

    const removed = diffPostgres(withFk, withoutFk);
    expect(sql(removed)).toContain(
      'ALTER TABLE "app"."posts" DROP CONSTRAINT "user_id";'
    );
  });

  it("resolves mapped foreign-key targets", () => {
    const oldAst = ast(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer
namespace auth:
  entity users @map('people'):
    id: serial @pk @map('person_id')
`);
    const newAst = ast(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> auth.users.id)
namespace auth:
  entity users @map('people'):
    id: serial @pk @map('person_id')
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain('REFERENCES "auth"."people" ("person_id")');
  });

  it("resolves an unqualified foreign key to a unique imported entity", () => {
    const oldAst = ast(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer
namespace auth:
  entity users:
    id: serial @pk
`);
    const newAst = ast(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
namespace auth:
  entity users:
    id: serial @pk
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain('REFERENCES "auth"."users" ("id")');
  });

  it("renames field indexes and unique constraints", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar @index @unique(name: 'users_email_old')
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar @index(name: 'users_email_lookup') @unique(name: 'users_email_new')
`);

    const result = diffPostgres(oldAst, newAst);
    const output = sql(result);

    expect(output).toContain('DROP INDEX IF EXISTS "app"."users_email_idx";');
    expect(output).toContain(
      'CREATE INDEX "users_email_lookup" ON "app"."users" ("email");'
    );
    expect(output).toContain('DROP CONSTRAINT "users_email_old";');
    expect(output).toContain(
      'ADD CONSTRAINT "users_email_new" UNIQUE ("email");'
    );
  });

  it("renames entity-level composite indexes", () => {
    const oldAst = ast(`
namespace app:
  entity users @index(email, created_at):
    id: serial @pk
    email: varchar
    created_at: timestamp
`);
    const newAst = ast(`
namespace app:
  entity users @index(email, created_at, name: 'users_email_created_idx'):
    id: serial @pk
    email: varchar
    created_at: timestamp
`);

    const result = diffPostgres(oldAst, newAst);
    const output = sql(result);

    expect(output).toContain(
      'DROP INDEX IF EXISTS "app"."users_email_created_at_idx";'
    );
    expect(output).toContain(
      'CREATE INDEX "users_email_created_idx" ON "app"."users" ("email", "created_at");'
    );
  });

  it("rejects unsupported entity-level constraint changes", () => {
    const oldAst = ast(`
namespace app:
  entity bookings @unique(country):
    id: serial @pk
    country: varchar
`);
    const newAst = ast(`
namespace app:
  entity bookings @unique(country, id):
    id: serial @pk
    country: varchar
`);

    const result = diffPostgres(oldAst, newAst);

    expect(
      result.diagnostics.some(
        (diagnostic) => diagnostic.code === "DIFF.UNSUPPORTED_ENTITY_CONSTRAINT"
      )
    ).toBe(true);
  });
});

describe("enums", () => {
  it("adds enum values", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  enum status:
    draft
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  enum status:
    draft
    published
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain(
      `ALTER TYPE "app"."status" ADD VALUE IF NOT EXISTS 'published';`
    );
  });

  it("adds mapped enum values using the physical value", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  enum status:
    draft
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  enum status:
    draft
    published @map('PUBLISHED')
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain(
      `ALTER TYPE "app"."status" ADD VALUE IF NOT EXISTS 'PUBLISHED';`
    );
  });

  it("rejects removed or reordered enum values", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  enum status:
    draft
    published
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  enum status:
    draft
`);

    const result = diffPostgres(oldAst, newAst);

    expect(
      result.diagnostics.some(
        (diagnostic) => diagnostic.code === "DIFF.ENUM_VALUES_CHANGED"
      )
    ).toBe(true);
  });
});

describe("native types", () => {
  it("alters a PostgreSQL column when the native type changes", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: text @db.VarChar(100)
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    name: text @db.VarChar(200)
`);

    const result = diffPostgres(oldAst, newAst);

    expect(sql(result)).toContain(
      'ALTER COLUMN "name" TYPE VARCHAR(200) USING "name"::VARCHAR(200);'
    );
  });
});

describe("relations", () => {
  it("ignores relation fields when diffing", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor')
  entity posts:
    id: serial @pk
    author_id: integer!
    author: users @relation('PostAuthor', from: author_id, references: id)
`);

    const result = diffPostgres(oldAst, newAst);

    expect(result.diagnostics).toEqual([]);
    expect(result.statements).toEqual([]);
  });
});

describe("composite foreign keys", () => {
  it("adds a composite foreign key", () => {
    const oldAst = ast(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
`);
    const newAst = ast(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`);

    const result = diffPostgres(oldAst, newAst);
    const sqlText = sql(result);

    expect(result.diagnostics).toEqual([]);
    expect(sqlText).toContain(
      'ADD CONSTRAINT "order_items_order_id_region_fkey" FOREIGN KEY ("order_id", "region") REFERENCES "app"."orders" ("id", "region") ON DELETE CASCADE;'
    );
  });

  it("recreates a composite foreign key when its target changes", () => {
    const oldAst = ast(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
    @fk((order_id, region), > orders.(id, region))
`);
    const newAst = ast(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
    @fk((order_id, region), > orders.(region, id))
`);

    const result = diffPostgres(oldAst, newAst);
    const sqlText = sql(result);

    expect(sqlText).toContain(
      'DROP CONSTRAINT "order_items_order_id_region_fkey";'
    );
    expect(sqlText).toContain('REFERENCES "app"."orders" ("region", "id")');
  });
});

describe("implicit many-to-many", () => {
  const base = `
namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
`;

  it("creates the join table when a many-to-many relation is added", () => {
    const newAst = ast(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
`);

    const result = diffPostgres(ast(base), newAst);
    const sqlText = sql(result);

    expect(result.diagnostics).toEqual([]);
    expect(sqlText).toContain('CREATE TABLE "app"."posts_tags"');
    expect(sqlText).toContain(
      'FOREIGN KEY ("posts_id") REFERENCES "app"."posts" ("id")'
    );
  });

  it("drops the join table when the relation is removed", () => {
    const oldAst = ast(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
`);

    const result = diffPostgres(oldAst, ast(base));
    const sqlText = sql(result);

    expect(sqlText).toContain('DROP TABLE "app"."posts_tags"');
  });
});

describe("relation metadata", () => {
  it("recreates a foreign key when the relation map or actions change", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('PostAuthor', >, from: author_id, map: 'posts_author_fk', onDelete: restrict)
`);

    const result = diffPostgres(oldAst, newAst);
    const sqlText = sql(result);

    expect(sqlText).toContain('DROP CONSTRAINT "author_id";');
    expect(sqlText).toContain('ADD CONSTRAINT "posts_author_fk"');
    expect(sqlText).toContain("ON DELETE RESTRICT");
  });
});

describe("top-level refs", () => {
  it("adds a foreign key from a ref", () => {
    const oldAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
`);
    const newAst = ast(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']
`);

    const result = diffPostgres(oldAst, newAst);

    expect(result.diagnostics).toEqual([]);
    expect(sql(result)).toContain(
      'ADD CONSTRAINT "posts_author_fk" FOREIGN KEY ("author_id") REFERENCES "app"."users" ("id") ON DELETE CASCADE'
    );
  });
});

describe("advanced entity indexes", () => {
  const base = `
namespace app:
  entity users:
    id: serial @pk
    email: varchar
    status: varchar
    body: text
`;

  it("creates expression indexes", () => {
    const oldAst = ast(`${base}  entity other:\n    id: serial @pk\n`);
    const newAst = ast(`
namespace app:
  entity users @index(lower(email)):
    id: serial @pk
    email: varchar
    status: varchar
    body: text
  entity other:
    id: serial @pk
`);

    const output = sql(diffPostgres(oldAst, newAst));

    expect(output).toContain(
      'CREATE INDEX "users_lower_email_idx" ON "app"."users" (lower(email));'
    );
  });

  it("creates partial indexes", () => {
    const oldAst = ast(`${base}  entity other:\n    id: serial @pk\n`);
    const newAst = ast(`
namespace app:
  entity users @index(status, where: 'status is not null'):
    id: serial @pk
    email: varchar
    status: varchar
    body: text
  entity other:
    id: serial @pk
`);

    const output = sql(diffPostgres(oldAst, newAst));

    expect(output).toContain(
      'CREATE INDEX "users_status_idx" ON "app"."users" ("status") WHERE status is not null;'
    );
  });

  it("creates full-text indexes", () => {
    const oldAst = ast(`${base}  entity other:\n    id: serial @pk\n`);
    const newAst = ast(`
namespace app:
  entity users @index(body, fulltext: true):
    id: serial @pk
    email: varchar
    status: varchar
    body: text
  entity other:
    id: serial @pk
`);

    const output = sql(diffPostgres(oldAst, newAst));

    expect(output).toContain(
      'CREATE INDEX "users_body_fts_idx" ON "app"."users" USING GIN (to_tsvector(\'english\', "body"::text));'
    );
  });

  it("recreates an index when only the predicate changes", () => {
    const oldAst = ast(`
namespace app:
  entity users @index(status, name: 'users_status_idx'):
    id: serial @pk
    status: varchar
`);
    const newAst = ast(`
namespace app:
  entity users @index(status, name: 'users_status_idx', where: 'status is not null'):
    id: serial @pk
    status: varchar
`);

    const output = sql(diffPostgres(oldAst, newAst));

    expect(output).toContain('DROP INDEX IF EXISTS "app"."users_status_idx";');
    expect(output).toContain(
      'CREATE INDEX "users_status_idx" ON "app"."users" ("status") WHERE status is not null;'
    );
  });
});
