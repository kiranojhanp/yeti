# Introspection

`yeti pull` reads an existing database and writes a `.yeti` schema. Use it to
bring a legacy database under version control, bootstrap a new project, or
compare what is actually deployed with what you think is deployed.

## Contents

- [How it works](#how-it-works)
- [PostgreSQL](#postgresql)
- [SQLite](#sqlite)
- [MySQL](#mysql)
- [SQL Server](#sql-server)
- [What survives a round trip](#what-survives-a-round-trip)
- [Filtering and JSON](#filtering-and-json)
- [Review the output](#review-the-output)

## How it works

`pull` connects to the database, reads its catalog, and builds the same AST that
the parser produces. The schema is then rendered in the same canonical format as
`yeti format`. Foreign keys are emitted as top-level `ref` declarations
(including composite refs), not as `@fk` attributes on fields.

```bash
yeti pull --dialect <dialect> [options]
```

The CLI bundles the drivers it needs: `pg`, `better-sqlite3`, `mysql2`, and
`mssql`. You do not install them separately.

## PostgreSQL

```bash
yeti pull --dialect postgres \
  --url postgres://user:pass@localhost:5432/app \
  --schema app \
  -o schema.yeti
```

- `--url` is a standard PostgreSQL connection string.
- `--schema` limits the pull to one schema. Omit it to include all non-system
  schemas.
- Captures schemas, enums, tables, columns, defaults, primary keys, unique
  constraints, indexes, foreign keys with referential actions, arrays, and
  table/column comments.
- `SERIAL`, `BIGSERIAL`, and `SMALLSERIAL` columns come back as `serial`,
  `bigserial`, and `smallserial`.
- `nextval(...)` defaults are treated as serial and not emitted twice.
- Arrays come back as `type[]`.

## SQLite

```bash
yeti pull --dialect sqlite --path app.sqlite -o schema.yeti
```

- `--path` is the database file. The CLI opens it read-only.
- `--namespace` sets the namespace for the pulled tables. The default is `main`.
- Captures tables, columns, defaults, primary keys, unique constraints, indexes,
  foreign keys, and auto-increment columns.
- SQLite has no schemas, enums, or comments. Tables are placed under the chosen
  namespace; enums and notes are not recoverable.
- Types come back based on SQLite affinity (`TEXT`, `INTEGER`, `REAL`, `BLOB`,
  `NUMERIC`), so a `varchar(255)` may return as `text`. Check the output before
  treating it as the source of truth.

## MySQL

```bash
yeti pull --dialect mysql \
  --url mysql://user:pass@localhost:3306/app \
  --schema app \
  -o schema.yeti
```

- `--url` is a `mysql://` connection string.
- `--schema` limits the pull to one database schema (`information_schema` calls
  it a schema; in MySQL it is the database).
- Captures tables, columns, `AUTO_INCREMENT`, defaults, primary keys, unique
  constraints, indexes, foreign keys with referential actions, and table/column
  comments.
- Inline MySQL enums come back as Yeti enums named `<table>_<column>`. Two
  columns with the same values still become separate enums because that is how
  MySQL stores them.
- `TINYINT(1)` comes back as `boolean`. Other `TINYINT` columns come back as
  `smallint`.

## SQL Server

```bash
yeti pull --dialect mssql \
  --url 'sqlserver://user:pass@localhost:1433/app?encrypt=false' \
  -o schema.yeti
```

The URL form accepts query parameters:

| Parameter                | Default | Meaning                                            |
| ------------------------ | ------- | -------------------------------------------------- |
| `encrypt`                | `true`  | Set `encrypt=false` for a local server without TLS |
| `trustServerCertificate` | `false` | Set `true` for a self-signed certificate           |

You can also pass an ADO-style connection string instead of a URL.

- `--schema` limits the pull to one schema.
- Captures tables, columns, identity columns, defaults, primary keys, unique
  constraints, indexes, foreign keys with referential actions, and
  `MS_Description` extended-property notes.
- `IDENTITY` columns come back as `serial`, `bigserial`, or `smallserial` based
  on the integer width.
- SQL Server has no enum type. Check constraints that restrict a column to a
  list of values are not reconstructed as Yeti enums. Review those columns and
  add an `enum` by hand if you want the generator to keep the check.

## What survives a round trip

| Database detail                              | Result                                                  |
| -------------------------------------------- | ------------------------------------------------------- |
| Tables, columns, keys, indexes, foreign keys | Recovered; foreign keys as top-level `ref`s             |
| Primary-key and foreign-key actions          | Recovered                                               |
| Defaults                                     | Recovered when they match a known literal or expression |
| PostgreSQL enums and arrays                  | Recovered                                               |
| MySQL inline enums                           | Recovered as separate, generated enum names             |
| SQL Server check-constraint enums            | Not recovered as enums                                  |
| SQLite type names                            | Normalized to affinity names                            |
| SQLite namespaces and comments               | Not recoverable                                         |
| SQL Server `rowversion` / `timestamp`        | Recovered as `blob`                                     |
| Computed columns                             | Not represented as expressions                          |

Pulling is a starting point, not a lossless copy. Read the generated schema,
rename generated enums, and add notes or checks that the database does not
expose.

## Filtering and JSON

Pull one schema:

```bash
yeti pull --dialect postgres --url "$DATABASE_URL" --schema billing
```

Get the AST instead of a `.yeti` file:

```bash
yeti pull --dialect postgres --url "$DATABASE_URL" --json
```

Omit the generated-by header:

```bash
yeti pull --dialect sqlite --path app.sqlite --no-header
```

## Review the output

Run the validator on the pulled schema:

```bash
yeti validate schema.yeti
```

Then generate SQL for the same dialect and compare:

```bash
yeti generate schema.yeti --dialect postgres > schema.sql
```

If the generated SQL differs from what is deployed, the difference is either a
detail the preview does not capture or a real drift. Resolve it before you start
using the schema for diffs.

See [Diffing](diffing.md) for the next step.
