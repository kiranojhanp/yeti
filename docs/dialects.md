# Dialects

One schema can target PostgreSQL, MySQL, SQLite, or SQL Server. The language is
the same; the dialect decides types, quoting, enum handling, and how constraints
are emitted.

## Contents

- [At a glance](#at-a-glance)
- [PostgreSQL](#postgresql)
- [MySQL](#mysql)
- [SQLite](#sqlite)
- [SQL Server](#sql-server)
- [Type mapping](#type-mapping)
- [Defaults and expressions](#defaults-and-expressions)
- [Constraint and index options](#constraint-and-index-options)
- [Native types](#native-types)
- [Enums](#enums)
- [Composite types](#composite-types)
- [Views](#views)
- [Notes and comments](#notes-and-comments)
- [Arrays](#arrays)
- [Identifiers](#identifiers)
- [Choosing a dialect](#choosing-a-dialect)

## At a glance

| Capability             | PostgreSQL |      MySQL       |      SQLite      |      SQL Server      |
| ---------------------- | :--------: | :--------------: | :--------------: | :------------------: |
| Generate SQL           |    Yes     |       Yes        |       Yes        |         Yes          |
| Introspect a database  |    Yes     |       Yes        |       Yes        |         Yes          |
| Diff two schemas       |    Yes     |        No        |       Yes        |          No          |
| Native enum type       |    Yes     |  Inline `ENUM`   | `TEXT` + `CHECK` | `NVARCHAR` + `CHECK` |
| Arrays                 |    Yes     |        No        |        No        |          No          |
| Composite types        |    Yes     |     Rejected     |     Rejected     |       Rejected       |
| Views                  |    Yes     |       Yes        |       Yes        |         Yes          |
| Table and column notes |  Comments  |    `COMMENT`     |     Ignored      | Extended properties  |
| Auto-increment         |  `SERIAL`  | `AUTO_INCREMENT` | `AUTOINCREMENT`  |   `IDENTITY(1,1)`    |

Use `--dialect <name>` with `generate`, `pull`, and `diff`. Diff accepts only
`postgres` and `sqlite` today.

## PostgreSQL

The primary target. PostgreSQL gets the most complete output:

- Native `CREATE TYPE ... AS ENUM`
- `SERIAL`, `BIGSERIAL`, and `SMALLSERIAL`
- Arrays such as `text[]` and `numeric(10, 2)[]`
- `@note` as `COMMENT ON TABLE` / `COMMENT ON COLUMN`
- Double-quoted identifiers
- Schema creation with `CREATE SCHEMA IF NOT EXISTS`

```bash
yeti generate schema.yeti --dialect postgres -o schema.sql
```

## MySQL

- Backtick-quoted identifiers
- `serial` becomes `INT AUTO_INCREMENT`
- Enums are inline `ENUM('a', 'b')`
- `boolean` becomes `TINYINT(1)`, with `1`/`0` defaults
- Notes become `COMMENT` clauses
- `@note` on a field becomes a column comment; an entity note becomes a table comment
- Arrays are rejected

```bash
yeti generate schema.yeti --dialect mysql -o schema.sql
```

MySQL is the most forgiving of the three non-PostgreSQL targets for enums because
the values live in the column definition. Changing enum values later means an
`ALTER TABLE ... MODIFY COLUMN`, which the current differ does not generate.

## SQLite

SQLite has no schemas, no enum types, and limited `ALTER TABLE` support. The
generator adapts:

- Namespaces are flattened and emitted as comments
- Enums become `TEXT` with a `CHECK (column IN (...))`
- Foreign keys are emitted inline in `CREATE TABLE`
- A single `serial` primary key becomes `INTEGER PRIMARY KEY AUTOINCREMENT`
- Output starts with `PRAGMA foreign_keys = ON;`
- Type arguments are emitted (`TEXT(255)`), but SQLite stores them by affinity

```bash
yeti generate schema.yeti --dialect sqlite -o schema.sql
```

Diffing works for tables, columns, indexes, and renames. SQLite cannot alter a
column's type, nullability, or default in place, and cannot add `@pk` or
`@unique` with `ALTER TABLE`. In those cases the differ reports
`DIFF.SQLITE_REBUILD_REQUIRED` instead of emitting SQL that would fail. See
[Diffing](diffing.md#sqlite).

## SQL Server

- Bracket-quoted identifiers
- `serial` becomes `INT IDENTITY(1,1)`
- Enums become `NVARCHAR(255)` with a `CHECK (column IN (...))`
- `boolean` becomes `BIT`, with `1`/`0` defaults
- `now()` becomes `GETDATE()`
- `uuid()` becomes `NEWID()`
- Notes become `sp_addextendedproperty` calls
- Schema creation is guarded with `IF SCHEMA_ID(...) IS NULL`
- Arrays are rejected

```bash
yeti generate schema.yeti --dialect mssql -o schema.sql
```

The generated script does not use `GO` separators. Run each statement through
your SQL Server client or split on semicolons where your runner requires it.

## Type mapping

| Yeti type                | PostgreSQL         | MySQL                     | SQLite                              | SQL Server               |
| ------------------------ | ------------------ | ------------------------- | ----------------------------------- | ------------------------ |
| `serial`                 | `SERIAL`           | `INT AUTO_INCREMENT`      | `INTEGER PRIMARY KEY AUTOINCREMENT` | `INT IDENTITY(1,1)`      |
| `bigserial`              | `BIGSERIAL`        | `BIGINT AUTO_INCREMENT`   | `INTEGER`                           | `BIGINT IDENTITY(1,1)`   |
| `smallserial`            | `SMALLSERIAL`      | `SMALLINT AUTO_INCREMENT` | `INTEGER`                           | `SMALLINT IDENTITY(1,1)` |
| `integer` / `int`        | `INTEGER`          | `INT`                     | `INTEGER`                           | `INT`                    |
| `bigint`                 | `BIGINT`           | `BIGINT`                  | `INTEGER`                           | `BIGINT`                 |
| `smallint`               | `SMALLINT`         | `SMALLINT`                | `INTEGER`                           | `SMALLINT`               |
| `varchar`                | `VARCHAR(255)`     | `VARCHAR(255)`            | `TEXT`                              | `NVARCHAR(255)`          |
| `text` / `string`        | `TEXT`             | `TEXT`                    | `TEXT`                              | `NVARCHAR(MAX)`          |
| `char`                   | `CHAR(1)`          | `CHAR(1)`                 | `TEXT`                              | `NCHAR(1)`               |
| `timestamp` / `datetime` | `TIMESTAMP`        | `DATETIME`                | `TEXT`                              | `DATETIME2`              |
| `timestamptz`            | `TIMESTAMPTZ`      | `TIMESTAMP`               | `TEXT`                              | `DATETIMEOFFSET`         |
| `date`                   | `DATE`             | `DATE`                    | `TEXT`                              | `DATE`                   |
| `time`                   | `TIME`             | `TIME`                    | `TEXT`                              | `TIME`                   |
| `boolean` / `bool`       | `BOOLEAN`          | `TINYINT(1)`              | `INTEGER`                           | `BIT`                    |
| `decimal` / `numeric`    | `NUMERIC`          | `DECIMAL`                 | `NUMERIC`                           | `DECIMAL`                |
| `float`                  | `FLOAT`            | `FLOAT`                   | `REAL`                              | `FLOAT`                  |
| `real`                   | `REAL`             | `FLOAT`                   | `REAL`                              | `REAL`                   |
| `double`                 | `DOUBLE PRECISION` | `DOUBLE`                  | `REAL`                              | `FLOAT`                  |
| `json` / `jsonb`         | `JSONB`            | `JSON`                    | `TEXT`                              | `NVARCHAR(MAX)`          |
| `uuid`                   | `UUID`             | `CHAR(36)`                | `TEXT`                              | `UNIQUEIDENTIFIER`       |
| `bytea` / `blob`         | `BYTEA`            | `BLOB`                    | `BLOB`                              | `VARBINARY(MAX)`         |

Unknown type names are uppercased and passed through. That lets you use native
types not in the table, but check the output for your dialect.

## Defaults and expressions

`@default(...)` keeps the difference between strings, numbers, booleans, null,
and expressions. The dialect translates common expressions:

| Schema               | PostgreSQL           | MySQL               | SQLite              | SQL Server  |
| -------------------- | -------------------- | ------------------- | ------------------- | ----------- |
| `@default(now())`    | `CURRENT_TIMESTAMP`  | `CURRENT_TIMESTAMP` | `CURRENT_TIMESTAMP` | `GETDATE()` |
| `@default(true)`     | `true`               | `1`                 | `1`                 | `1`         |
| `@default('member')` | `'member'`           | `'member'`          | `'member'`          | `'member'`  |
| `@default(null)`     | `NULL`               | `NULL`              | `NULL`              | `NULL`      |
| `@default(uuid())`   | `uuid()` passthrough | `(uuid())`          | `(uuid())`          | `NEWID()`   |

For PostgreSQL, prefer `gen_random_uuid()` if you are on PostgreSQL 13+ and want
a built-in UUID default. `uuid()` is passed through and may not exist in your
database. SQLite has no built-in `uuid()`; add an extension or generate the value
in your application. SQL Server has no `gen_random_uuid()`; use `uuid()` so the
generator emits `NEWID()`. Arbitrary function calls are passed through, so only
use a function your target database provides.

`@default(autoincrement())` uses the dialect's identity form: `SERIAL`,
`INT AUTO_INCREMENT`, `INTEGER PRIMARY KEY AUTOINCREMENT`, or
`INT IDENTITY(1,1)`. `@default(dbgenerated('...'))` emits the expression as raw
SQL. `cuid()`, `nanoid()`, and `ulid()` are application-generated, so no SQL
default is emitted. `@updated_at`, `@on_create`, and `@on_update` are
application-managed and do not change DDL. Validation attributes such as
`@email` and `@length` also emit `CHECK` constraints where the dialect supports
them: length, comparisons, and string-position checks work everywhere;
regex-based checks work on PostgreSQL and MySQL. `@trim`, `@lower`, and `@upper`
remain application-only.

## Constraint and index options

`name`/`map` sets the physical constraint or index name on every dialect. Index
options differ by target:

| Option         |                    PostgreSQL                    |      MySQL      |    SQLite     |    SQL Server    |
| -------------- | :----------------------------------------------: | :-------------: | :-----------: | :--------------: |
| `name` / `map` |                       Yes                        |       Yes       |      Yes      |       Yes        |
| `type`         | `btree`, `hash`, `gin`, `gist`, `spgist`, `brin` | `btree`, `hash` |    Ignored    |     Ignored      |
| `sort`         |                  `asc`, `desc`                   |  `asc`, `desc`  | `asc`, `desc` |  `asc`, `desc`   |
| `length`       |                     Ignored                      |  Prefix length  |    Ignored    |     Ignored      |
| `clustered`    |                     Ignored                      |     Ignored     |    Ignored    | `true` / `false` |
| `where`        |                       Yes                        |     Ignored     |      Yes      |       Yes        |
| `fulltext`     |                GIN `to_tsvector`                 |   `FULLTEXT`    |   Rejected    |     Rejected     |
| `language`     |                       Yes                        |     Ignored     |   Rejected    |     Rejected     |
| `expression`   |                       Yes                        |       Yes       |      Yes      |     Rejected     |

Per-column sort modifiers such as `created_at: desc` work on every dialect that
supports `sort`. Unsupported options are ignored by that dialect unless the
generator rejects them (expression indexes on SQL Server, full-text indexes on
SQLite and SQL Server). Check the generated SQL.

## Native types

`@db.*` overrides the logical type when the target understands it:

| Dialect    | Examples                                                                                | Behavior                                      |
| ---------- | --------------------------------------------------------------------------------------- | --------------------------------------------- |
| PostgreSQL | `@db.VarChar(255)`, `@db.Timestamptz(3)`, `@db.Decimal(12, 4)`, `@db.Uuid`, `@db.JsonB` | Used as the column type                       |
| MySQL      | `@db.VarChar(255)`, `@db.UnsignedInt`, `@db.LongText`, `@db.Json`                       | Used as the column type                       |
| SQLite     | `@db.VarChar(255)`                                                                      | Ignored; logical type maps to SQLite affinity |
| SQL Server | `@db.NVarChar(255)`, `@db.DateTime2`, `@db.UniqueIdentifier`                            | Used as the column type                       |

A native type that a dialect does not know falls back to the logical type.
TypeScript and Zod always use the logical type. Native type introspection is not
implemented yet, so `yeti pull` emits logical types unless the catalog type has
no logical equivalent.

## Enums

The same schema:

```yeti
entity users:
  id: serial @pk
  role: role! @default('member')

enum role:
  member
  editor
  admin
```

| Dialect    | Output                                                              |
| ---------- | ------------------------------------------------------------------- |
| PostgreSQL | `CREATE TYPE "role" AS ENUM ('member', 'editor', 'admin')`          |
| MySQL      | `` `role` ENUM('member', 'editor', 'admin') ``                      |
| SQLite     | `TEXT ... CHECK ("role" IN ('member', 'editor', 'admin'))`          |
| SQL Server | `NVARCHAR(255) ... CHECK ([role] IN ('member', 'editor', 'admin'))` |

Enum values must be non-empty and unique.

## Composite types

`type name:` blocks emit `CREATE TYPE ... AS (...)` on PostgreSQL:

```yeti
type address:
  street: text!
  city: text!
  postal_code: varchar(16)
```

```sql
CREATE TYPE "address" AS (
  "street" TEXT,
  "city" TEXT,
  "postal_code" VARCHAR(16)
);
```

MySQL, SQLite, and SQL Server reject composite types because they have no
equivalent. Simple `type name = ...` aliases work on every dialect because they
are inlined before generation.

## Views

Views emit after tables:

```yeti
view active_users:
  sql('SELECT id, email FROM app.users WHERE active')
```

| Dialect    | Output                                              |
| ---------- | --------------------------------------------------- |
| PostgreSQL | `CREATE VIEW "app"."active_users" AS SELECT ...;`   |
| MySQL      | ``CREATE VIEW `app`.`active_users` AS SELECT ...;`` |
| SQLite     | `CREATE VIEW "active_users" AS SELECT ...;`         |
| SQL Server | `CREATE VIEW [app].[active_users] AS SELECT ...;`   |

The `SELECT` body is emitted as written, so use syntax the target supports. A
view without `sql` is treated as an existing view and is skipped by `generate`;
`yeti pull` renders it with `@map`.

## Notes and comments

`@note('...')` on an entity or field is carried in the AST:

- PostgreSQL emits `COMMENT ON TABLE` / `COMMENT ON COLUMN`.
- MySQL emits `COMMENT = '...'` on the table and `COMMENT '...'` on the column.
- SQL Server emits `sp_addextendedproperty` with `MS_Description`.
- SQLite ignores notes in generated SQL. The formatter still preserves them in
  the schema file.

Introspection recovers notes from PostgreSQL comments, MySQL comments, and SQL
Server extended properties. SQLite has no comment metadata to recover.

## Arrays

Arrays are PostgreSQL-only:

```yeti
tags: text[]
```

The MySQL, SQLite, and SQL Server generators throw an error instead of emitting
invalid SQL. Use a join table or a JSON column on those targets.

## Identifiers

| Dialect    | Quoting           |
| ---------- | ----------------- |
| PostgreSQL | `"double_quotes"` |
| MySQL      | `` `backticks` `` |
| SQLite     | `"double_quotes"` |
| SQL Server | `[brackets]`      |

The schema can use unquoted names, double-quoted names, or `@map` to set the
physical name. Generated identifiers are always quoted for the target.

## Choosing a dialect

- **PostgreSQL** if you want the most complete feature set, including arrays,
  native enums, and in-place diffs.
- **MySQL** if you need inline enums and comments and can write enum changes by
  hand.
- **SQLite** for local development, tests, and small applications. Expect table
  rebuilds for some changes.
- **SQL Server** for `IDENTITY` columns and extended-property notes. Diffing is
  not implemented yet.

See [CLI](cli.md) for the command options and [Introspection](introspection.md)
for pulling an existing database.
