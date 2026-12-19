<div align="center">

<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/yeti-jojo.png" alt="Yeti striking a JoJo pose: Write your schema once. Generate SQL for PostgreSQL, MySQL, SQLite, or SQL Server." width="100%" />

[![CI](https://github.com/kiranojhanp/yeti/actions/workflows/ci.yml/badge.svg)](https://github.com/kiranojhanp/yeti/actions/workflows/ci.yml)
[![Coverage](https://raw.githubusercontent.com/kiranojhanp/yeti/gh-pages/badges/coverage.svg)](https://github.com/kiranojhanp/yeti/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Status: pre-1.0](https://img.shields.io/badge/status-pre--1.0-orange)](#status)
[![Playground](https://img.shields.io/badge/try-playground-2ea44f)](https://kiranojhanp.github.io/yeti/playground/)

[Quick start](#quick-start) · [Language](#language-at-a-glance) · [CLI](#cli) · [Databases](#database-support) · [Documentation](docs/README.md) · [Playground](https://kiranojhanp.github.io/yeti/playground/)

</div>

---

Yeti is a schema language for databases. You describe entities, fields, constraints, and relationships in one readable `.yeti` file. Yeti turns that file into DDL for your database. It does not ship a runtime, an ORM, or a migration framework.

```yeti
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
```

```sql
CREATE TABLE "app"."users" (
  "id" SERIAL PRIMARY KEY,
  "email" VARCHAR(255) UNIQUE NOT NULL
);
```

<a id="status"></a>

> [!NOTE]
> **Status: pre-1.0.** The packages are published to npm under the `@yeti-org` scope. The syntax is usable, but APIs may change before 1.0.

## Why Yeti?

- **One schema, four databases.** Change `--dialect` instead of rewriting the schema. PostgreSQL, MySQL, SQLite, and SQL Server are supported today.
- **Plain SQL output.** Apply it with `psql`, your database client, or a DbUp-style runner. There is no migration framework to adopt and no runtime in your app.
- **The schema is the documentation.** Entities, keys, and relationships are readable without a diagram.
- **Works with your editor.** A VS Code extension, a language server, and Monaco tokens ship in the repo.
- **Use only the pieces you need.** Parse, generate, validate, format, introspect, diff, or generate TypeScript types as separate packages.
- **Runs where your build runs.** Node.js 18+ and Bun are supported. No JVM, no native service, no database connection required to generate SQL.

## Quick start

### 1. Install the CLI

```bash
npm install -g @yeti-org/cli
# or
bun add -g @yeti-org/cli
```

Run it without installing:

```bash
npx @yeti-org/cli --version
# or
bunx @yeti-org/cli --version
```

Working on Yeti itself? Build from source instead:

```bash
git clone https://github.com/kiranojhanp/yeti.git
cd yeti
bun install
bun run build
```

From a checkout, `bun run yeti` is a shortcut for `node packages/cli/dist/index.js`.

### 2. Write a schema

Save this as `schema.yeti`:

```yeti
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    role: role! @default('member')
    created_at: timestamp! @default(now())

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    title: varchar(200)!
    body: text
    published_at: timestamp

  enum role:
    member
    editor
    admin
```

### 3. Generate SQL

```bash
yeti generate schema.yeti --dialect postgres
```

```sql
CREATE SCHEMA IF NOT EXISTS "app";

CREATE TYPE "app"."role" AS ENUM ('member', 'editor', 'admin');

CREATE TABLE "app"."users" (
  "id" SERIAL PRIMARY KEY,
  "email" VARCHAR(255) UNIQUE NOT NULL,
  "role" "app"."role" DEFAULT 'member' NOT NULL,
  "created_at" TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "app"."posts" (
  "id" SERIAL PRIMARY KEY,
  "author_id" INTEGER NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "body" TEXT,
  "published_at" TIMESTAMP
);

ALTER TABLE "app"."posts"
  ADD CONSTRAINT "author_id"
  FOREIGN KEY ("author_id") REFERENCES "app"."users" ("id")
  ON DELETE CASCADE;
```

Use `--dialect mysql`, `--dialect sqlite`, or `--dialect mssql` for the other targets.

### 4. Validate and format

```bash
yeti validate schema.yeti
yeti format schema.yeti --write
```

`validate` exits with code `3` when the schema has errors. `format --write` rewrites the file in place.

## Language at a glance

| You want to…                       | Write                                                     |
| ---------------------------------- | --------------------------------------------------------- |
| Give a field a type                | `email: varchar(255)`                                     |
| Mark it required                   | `email: varchar(255)!` or `@not_null`                     |
| Set a default                      | `@default(now())`, `@default('member')`, `@default(true)` |
| Make it a key                      | `@pk`, `@unique`, or `@index`                             |
| Add a relation                     | `ref posts.author_id > users.id [onDelete: cascade]`      |
| Use an enum                        | `role: role!` plus an `enum role:` block                  |
| Add a composite key                | `entity post_tags @primary_key(post_id, tag_id):`         |
| Add a composite unique constraint  | `@unique(country, number)`                                |
| Name a constraint or index         | `@unique(email, name: 'users_email_key')`                 |
| Choose an index type or sort       | `@index(created_at, type: hash, sort: desc)`              |
| Use a database-native type         | `@db.VarChar(255)`, `@db.Timestamptz(3)`                  |
| Add a check                        | `@check('total >= 0')`                                    |
| Map a physical name                | `@map('users_tbl')` on an entity or field                 |
| Add a note                         | `@note('Customer invoices')`                              |
| Document a declaration             | `/// Login email.`                                        |
| Mark an application-managed update | `updated_at: timestamp @updated_at`                       |
| Validate a field for Zod and SQL   | `@email`, `@length(8, 64)`, `@gte(0)`                     |
| Reuse fields across entities       | `partial timestamps:` + `~timestamps`                     |
| Name a reusable field type         | `type email = varchar(255)`                               |
| Declare a PostgreSQL composite     | `type address:` with fields                               |
| Add a read-only view               | `view active_users:` + `sql('SELECT ...')`                |
| Describe a relation edge           | `author: users` + `posts: posts[]`                        |
| Add a composite foreign key        | `@fk((order_id, region), > orders.(id, region))`          |
| Declare a relationship separately  | `ref OrderCustomer: orders.customer_id > customers.id`    |
| Add a many-to-many relation        | `ref posts.id <> tags.id`                                 |
| Split the schema across files      | `use * from './base'`                                     |

Indentation is for humans. Yeti is whitespace-insensitive; the formatter applies two-space indentation for you.

Read the full syntax reference in [Language](docs/language.md).

## CLI

| Command                    | What it does                                              |
| -------------------------- | --------------------------------------------------------- |
| `yeti generate <file>`     | Generate SQL for PostgreSQL, MySQL, SQLite, or SQL Server |
| `yeti validate <file>`     | Parse the schema and run semantic checks                  |
| `yeti format <file>`       | Format a schema; `--write`, `--check`, or print to stdout |
| `yeti parse <file>`        | Print the parsed AST as JSON                              |
| `yeti migrate refs <file>` | Rewrite legacy `@fk`/`@relation` syntax as top-level refs |
| `yeti types <file>`        | Generate TypeScript interfaces or Zod schemas             |
| `yeti pull`                | Introspect an existing database into a `.yeti` schema     |
| `yeti diff <old> <new>`    | Generate SQL to move from one schema to another           |
| `yeti lsp`                 | Start the language server on stdio                        |

```bash
yeti generate schema.yeti --dialect sqlite -o schema.sql
yeti types schema.yeti -o types.ts
yeti types schema.yeti --zod -o schemas.ts
yeti pull --dialect postgres --url postgres://user:pass@localhost/app --schema app
yeti diff old.yeti new.yeti --transaction -o 002_change.sql
```

Command options, exit codes, and JSON output are documented in [CLI](docs/cli.md).

## Database support

| Database   | Generate | Introspect | Diff | Notes                                                                            |
| ---------- | :------: | :--------: | :--: | -------------------------------------------------------------------------------- |
| PostgreSQL |   Yes    |    Yes     | Yes  | Native enums, arrays, comments                                                   |
| MySQL      |   Yes    |    Yes     |  No  | Inline enums, `AUTO_INCREMENT`, comments                                         |
| SQLite     |   Yes    |    Yes     | Yes  | Enums become `TEXT` + `CHECK`; unsupported alterations report a rebuild required |
| SQL Server |   Yes    |    Yes     |  No  | `IDENTITY(1,1)`, `BIT`, extended-property notes                                  |

Arrays are PostgreSQL-only. The other generators reject them with an error instead of emitting invalid SQL. See [Dialects](docs/dialects.md) for the full matrix.

## Introspection and diffing

### Pull an existing database

```bash
# PostgreSQL
yeti pull --dialect postgres --url postgres://user:pass@localhost/app --schema app -o schema.yeti

# SQLite
yeti pull --dialect sqlite --path app.sqlite -o schema.yeti

# MySQL
yeti pull --dialect mysql --url mysql://user:pass@localhost:3306/app -o schema.yeti

# SQL Server
yeti pull --dialect mssql \
  --url 'sqlserver://user:pass@localhost:1433/app?encrypt=false' \
  -o schema.yeti
```

Introspection recovers tables, columns, defaults, keys, indexes, foreign keys, and notes where the database exposes them. See [Introspection](docs/introspection.md) for what each dialect captures and what it cannot.

### Diff two schemas

```bash
yeti diff old.yeti new.yeti -o 002_change.sql
```

`yeti diff` refuses destructive changes unless you pass `--allow-destructive`. Renames are explicit with `@renamed_from('old_name')` on an entity or field; the differ never guesses. The output is plain SQL, ready for a DbUp-style runner.

Diff currently supports PostgreSQL and SQLite. MySQL and SQL Server can generate and introspect, but not diff yet. See [Diffing](docs/diffing.md).

## TypeScript and Zod

```bash
yeti types schema.yeti -o types.ts
yeti types schema.yeti --zod -o schemas.ts
```

```ts
export type Role = "member" | "editor" | "admin";

export interface Users {
  id: number;
  email: string;
  role: Role;
  created_at: string;
}
```

Fields are nullable by default. `!`, `@not_null`, and primary-key membership make them non-null. Enum types become string unions or `z.enum(...)`. See [TypeScript and Zod](docs/typescript.md).

## Editor support

- **VS Code extension.** Diagnostics, completion, hover, go-to-definition, rename, document symbols, formatting, and an ER diagram preview with SQL generation. [Install from the Marketplace](https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti).
- **Language server.** `yeti lsp` starts the server on stdio for any LSP client.
- **Monaco.** `@yeti-org/monaco` exports Monarch tokens and language configuration for the [playground](https://kiranojhanp.github.io/yeti/playground/) or your own editor.

See [Editor setup](docs/editor.md).

## Documentation

| If you want to…                              | Read                                       |
| -------------------------------------------- | ------------------------------------------ |
| Install and generate your first schema       | [Getting started](docs/getting-started.md) |
| Learn the syntax, attributes, and types      | [Language](docs/language.md)               |
| Look up a CLI command or exit code           | [CLI](docs/cli.md)                         |
| Choose a database and see its limits         | [Dialects](docs/dialects.md)               |
| Turn an existing database into a schema      | [Introspection](docs/introspection.md)     |
| Generate migration SQL                       | [Diffing](docs/diffing.md)                 |
| Generate TypeScript types or Zod schemas     | [TypeScript and Zod](docs/typescript.md)   |
| Add a custom transform or validation rule    | [Plugins](docs/plugins.md)                 |
| Set up VS Code, an LSP client, or Monaco     | [Editor setup](docs/editor.md)             |
| Understand the packages and extension points | [Architecture](docs/architecture.md)       |

The [documentation index](docs/README.md) groups guides by task.

## Where Yeti stops

- **It does not apply migrations.** `yeti diff` writes SQL. A runner such as DbUp, Flyway, or your own script applies it.
- **Diff is not available for MySQL or SQL Server yet.** Generation and introspection are.
- **SQLite cannot alter many column properties in place.** The differ reports `DIFF.SQLITE_REBUILD_REQUIRED` so you can write a table rebuild deliberately instead of running SQL that fails.
- **Arrays are PostgreSQL-only.**
- **SQL Server check constraints are not turned back into Yeti enums during introspection.** Review the pulled schema before using it as a source of truth.

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) for the repo layout, checks, and the steps for adding a dialect.

```bash
bun install
bun run test
bun run build
bun run lint
```

## License

MIT. See [LICENSE](LICENSE).

The design draws on [DBML](https://dbml.dbdiagram.io/) for exporter structure and introspection, [Prisma](https://www.prisma.io/) for attribute arguments and `db pull`, and [ZenStack](https://zenstack.dev/) for formatter ideas. Parsing uses [Chevrotain](https://chevrotain.io/).
