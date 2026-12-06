# Diffing

`yeti diff` compares two schema files and writes the SQL needed to move a
database from the first to the second. It does not connect to a database and it
does not apply anything. The output is plain SQL for your migration runner.

## Contents

- [What diff does](#what-diff-does)
- [What diff does not do](#what-diff-does-not-do)
- [Quick example](#quick-example)
- [Renames](#renames)
- [Destructive changes](#destructive-changes)
- [Transactions](#transactions)
- [PostgreSQL](#postgresql)
- [SQLite](#sqlite)
- [Diagnostics](#diagnostics)
- [A migration workflow](#a-migration-workflow)

## What diff does

- Creates and drops tables.
- Adds, drops, and renames columns.
- Adds and drops indexes.
- Changes column types, nullability, and defaults where the database allows it.
- Adds, drops, and alters foreign keys.
- Adds and removes enum values where the database allows it.
- Handles comments and notes on PostgreSQL.
- Refuses destructive statements unless you opt in.

## What diff does not do

- It does not run the SQL.
- It does not track which migrations have been applied. Use DbUp, Flyway,
  Liquibase, Atlas, or a small script for that.
- It does not guess renames. You declare them with `@renamed_from`.
- It does not support MySQL or SQL Server yet. Generation and introspection do.
- It does not rebuild SQLite tables automatically. When a change requires a
  rebuild, it reports a diagnostic instead.

## Quick example

Start with `old.yeti`:

```yeti
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
```

Change it to `new.yeti`:

```yeti
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    created_at: timestamp! @default(now())
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    title: varchar(200)!
```

Generate the migration:

```bash
yeti diff old.yeti new.yeti
```

```sql
CREATE TABLE "app"."posts" (
  "id" SERIAL PRIMARY KEY,
  "author_id" INTEGER NOT NULL,
  "title" VARCHAR(200) NOT NULL
);

ALTER TABLE "app"."users"
  ADD COLUMN "created_at" TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL;

ALTER TABLE "app"."posts"
  ADD CONSTRAINT "author_id"
  FOREIGN KEY ("author_id") REFERENCES "app"."users" ("id")
  ON DELETE CASCADE;
```

Write it to the next migration file:

```bash
yeti diff old.yeti new.yeti -o migrations/002_posts.sql
```

## Renames

The differ treats a missing table or column as a drop. To rename instead of
drop-and-create, add `@renamed_from` to the new definition.

```yeti
namespace app:
  entity people:
    id: serial @pk
    full_name: varchar(120)
```

```yeti
namespace app:
  entity users @renamed_from('people'):
    id: serial @pk
    name: varchar(120) @renamed_from('full_name')
```

```bash
yeti diff old.yeti new.yeti
```

```sql
ALTER TABLE "app"."people" RENAME TO "users";
ALTER TABLE "app"."users" RENAME COLUMN "full_name" TO "name";
```

Renames run before drops, so columns and constraints are dropped under the old
table name. If `@renamed_from` does not match anything, the differ reports
`DIFF.RENAME_SOURCE_NOT_FOUND` and exits with code `3`.

## Destructive changes

Dropping a table, dropping a column, and some type changes are destructive. By
default, the command exits `3` and lists what it refused to do:

```bash
yeti diff old.yeti new.yeti
# Refusing destructive changes. Re-run with --allow-destructive:
#   - Drop table "app"."posts"
```

Opt in when you mean it:

```bash
yeti diff old.yeti new.yeti --allow-destructive -o 003_remove_posts.sql
```

Review destructive migrations before applying them. The flag is a guardrail, not
a backup.

## Transactions

Wrap the output in a transaction:

```bash
yeti diff old.yeti new.yeti --transaction -o 002_change.sql
```

```sql
BEGIN;

-- statements

COMMIT;
```

PostgreSQL enum value additions may not be usable in the same transaction on
older server versions. The CLI prints a warning when `--transaction` is combined
with `ALTER TYPE ... ADD VALUE`.

## PostgreSQL

PostgreSQL supports in-place changes for:

- Column types (`ALTER COLUMN ... TYPE ... USING ...`)
- Nullability (`SET` / `DROP NOT NULL`)
- Defaults (`SET` / `DROP DEFAULT`)
- Single-column unique constraints and primary keys
- Indexes
- Foreign keys and referential actions
- Table and column comments
- Enum additions (`ALTER TYPE ... ADD VALUE`)

Enum changes that remove or reorder values cannot be done in place. The differ
reports `DIFF.ENUM_VALUES_CHANGED` and stops. Recreate the type manually and
migrate the column data.

Changing an entity-level composite primary key, unique constraint, or check is
reported as `DIFF.UNSUPPORTED_ENTITY_CONSTRAINT` so you can write the statement
by hand.

## SQLite

SQLite supports a smaller set of `ALTER TABLE` operations. The differ handles:

- Create and drop tables
- Rename tables and columns
- Add and drop columns
- Add and drop indexes

Adding a column with `@pk` or `@unique`, or adding a `NOT NULL` column without a
default, is rejected with a diagnostic instead of emitting SQL that would fail.

Changing a column's type, nullability, default, unique flag, primary key, or
foreign key requires a table rebuild. SQLite cannot alter those in place, so the
differ reports:

```text
[DIFF.SQLITE_REBUILD_REQUIRED] Column "users.email" changes nullability; SQLite requires a table rebuild
```

That is intentional. A correct rebuild creates a new table, copies the data,
drops the old table, and renames the new one. Write it explicitly so you can
review the data copy step.

## Diagnostics

Diff diagnostics use error severity for anything that would produce invalid or
lossy SQL. The CLI exits `3` when a diff has error diagnostics.

| Code                                 | Meaning                                                  |
| ------------------------------------ | -------------------------------------------------------- |
| `DIFF.RENAME_SOURCE_NOT_FOUND`       | `@renamed_from` does not match an entity or field        |
| `DIFF.PHYSICAL_TABLE_CHANGED`        | `@map` changed without `@renamed_from`                   |
| `DIFF.PHYSICAL_COLUMN_CHANGED`       | A column's physical name changed without `@renamed_from` |
| `DIFF.ENUM_VALUES_CHANGED`           | PostgreSQL enum values were removed or reordered         |
| `DIFF.ENUM_IN_USE`                   | A removed enum is still referenced by a field            |
| `DIFF.UNSUPPORTED_ENTITY_CONSTRAINT` | PostgreSQL composite constraint changed                  |
| `DIFF.NOT_NULL_WITHOUT_DEFAULT`      | Added column cannot be populated on existing rows        |
| `DIFF.SQLITE_REBUILD_REQUIRED`       | SQLite needs a manual table rebuild                      |
| `DIFF.SQLITE_ADD_COLUMN_CONSTRAINT`  | SQLite cannot add a `@pk` or `@unique` column            |
| `DIFF.SQLITE_FK_ADD_COLUMN`          | SQLite cannot add that foreign-key column safely         |

Use `--json` to get the statements and diagnostics in one payload:

```bash
yeti diff old.yeti new.yeti --json
```

## A migration workflow

1. Keep the current schema in version control as `schema.yeti`.
2. Copy it to `schema.next.yeti` and make the change there.
3. Generate the migration with `yeti diff schema.yeti schema.next.yeti`.
4. Review the SQL, especially destructive statements and SQLite rebuilds.
5. Apply it with your runner.
6. Replace `schema.yeti` with `schema.next.yeti` and commit both the schema and
   the migration file.

This keeps the schema readable while the migration history stays explicit.

See [Dialects](dialects.md) for what each database supports and [CLI](cli.md) for
the command options.
