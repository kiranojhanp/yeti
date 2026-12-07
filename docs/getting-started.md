# Getting started

Go from an installed CLI (or a source checkout) to a generated schema, then add
validation, formatting, type generation, introspection, and diffing. Each
section stands alone.

## Contents

- [Before you start](#before-you-start)
- [Install](#install)
- [Write a schema](#write-a-schema)
- [Generate SQL](#generate-sql)
- [Validate and format](#validate-and-format)
- [Inspect the AST](#inspect-the-ast)
- [Generate TypeScript or Zod](#generate-typescript-or-zod)
- [Pull an existing database](#pull-an-existing-database)
- [Diff two schemas](#diff-two-schemas)
- [Use the playground and VS Code](#use-the-playground-and-vs-code)
- [Next steps](#next-steps)

## Before you start

Yeti is pre-1.0 and published on npm under the `@yeti-org` scope. Install the
CLI, or build from a source checkout if you are working on the repo. You need:

- Node.js 18 or newer to run the CLI and language server.
- [Bun](https://bun.sh/) 1.2 or newer only if you build from source.
- A database only if you want to use `yeti pull` or apply generated SQL.

## Install

```bash
npm install -g @yeti-org/cli
# or
bun add -g @yeti-org/cli
```

Check the install:

```bash
yeti --version
# 0.0.4
```

You can also run the CLI without installing it globally:

```bash
npx @yeti-org/cli --version
```

Working on Yeti itself? Build from source instead:

```bash
git clone https://github.com/kiranojhanp/yeti.git
cd yeti
bun install
bun run build
```

From a checkout, `bun run yeti` is a shortcut for
`node packages/cli/dist/index.js`. If you edit the TypeScript packages, run
`bun run build` again before using the CLI.

## Write a schema

Create `schema.yeti` in the repo root:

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

A namespace groups tables. An entity is a table. A field is a column. The `!`
means the column is `NOT NULL`. `@pk`, `@unique`, `@default`, and `@fk` are
attributes. The `role` field uses the `role` enum defined at the bottom.

Indentation is a readability convention. See [Language](language.md) for the
full syntax.

## Generate SQL

PostgreSQL is the default dialect:

```bash
yeti generate schema.yeti
```

Use `--dialect` for the others:

```bash
yeti generate schema.yeti --dialect mysql
yeti generate schema.yeti --dialect sqlite
yeti generate schema.yeti --dialect mssql
```

Write the output to a file instead of stdout:

```bash
yeti generate schema.yeti --dialect postgres -o schema.sql
```

Add a generated-by header:

```bash
yeti generate schema.yeti --header -o schema.sql
```

The output is plain DDL. Apply it with `psql`, your database client, or a
migration runner.

## Validate and format

```bash
yeti validate schema.yeti
# schema.yeti: OK
```

`validate` runs the parser and the semantic checks: duplicate names, unknown
types, missing foreign-key targets, invalid referential actions, empty enums,
and primary-key problems. It exits with code `3` when there are errors.

Format the file in place:

```bash
yeti format schema.yeti --write
```

Check formatting in CI without changing the file:

```bash
yeti format schema.yeti --check
```

Omit both flags to print the formatted schema to stdout, or use `-o` to write it
somewhere else.

## Inspect the AST

```bash
yeti parse schema.yeti
```

The command prints the typed AST as JSON. It is useful for debugging a plugin or
building your own tooling on top of the parser:

```json
[
  {
    "name": "app",
    "entities": [
      {
        "name": "users",
        "fields": [
          {
            "name": "id",
            "type": "serial",
            "attributes": [{ "name": "pk", "params": [] }]
          }
        ]
      }
    ],
    "enums": [{ "name": "role", "values": ["member", "editor", "admin"] }]
  }
]
```

## Generate TypeScript or Zod

```bash
yeti types schema.yeti -o types.ts
yeti types schema.yeti --zod -o schemas.ts
```

`types` writes interfaces and string-union enums. `--zod` writes Zod schemas and
`z.infer` types. Fields are `T | null` unless they are required or part of a
primary key. See [TypeScript and Zod](typescript.md).

## Pull an existing database

```bash
# PostgreSQL
yeti pull --dialect postgres \
  --url postgres://user:pass@localhost/app \
  --schema app \
  -o schema.yeti

# SQLite
yeti pull --dialect sqlite --path app.sqlite -o schema.yeti
```

MySQL and SQL Server use `--url` as well:

```bash
yeti pull --dialect mysql --url mysql://user:pass@localhost:3306/app -o schema.yeti
yeti pull --dialect mssql \
  --url 'sqlserver://user:pass@localhost:1433/app?encrypt=false' \
  -o schema.yeti
```

`pull` writes a formatted `.yeti` schema. Review it before treating it as the
source of truth: some database details do not survive the round trip. See
[Introspection](introspection.md).

## Diff two schemas

Commit or save the old schema, edit the new one, then run:

```bash
yeti diff old.yeti new.yeti
```

```sql
ALTER TABLE "app"."posts" ADD COLUMN "summary" TEXT;
```

Write the SQL to a file for your migration runner:

```bash
yeti diff old.yeti new.yeti -o 002_add_summary.sql
```

Destructive changes are refused by default:

```bash
yeti diff old.yeti new.yeti --allow-destructive
```

Renames are explicit. Add `@renamed_from('old_name')` to the new entity or field
so the differ emits a rename instead of a drop and create. See
[Diffing](diffing.md).

## Use the playground and VS Code

- [Playground](https://kiranojhanp.github.io/yeti/playground/) — edit a schema
  and see SQL for all four dialects in the browser.
- [VS Code extension](https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti-vscode-plugin)
  — diagnostics, completion, hover, go-to-definition, rename, and formatting.
- `yeti lsp` — start the language server for another editor.

See [Editor setup](editor.md).

## Next steps

- [Language](language.md) — every field and entity attribute.
- [CLI](cli.md) — all commands, options, and exit codes.
- [Dialects](dialects.md) — what changes between PostgreSQL, MySQL, SQLite, and SQL Server.
- [Plugins](plugins.md) — add your own transform or validation rule.
- [Architecture](architecture.md) — how the packages fit together.
