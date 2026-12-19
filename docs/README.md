# Yeti documentation

Pick the task you want to do. Each guide is self-contained. The root
[README](../README.md) is the short version.

## Start here

| If you want to…                                       | Read                                  |
| ----------------------------------------------------- | ------------------------------------- |
| Install the CLI and generate your first schema        | [Getting started](getting-started.md) |
| Learn the syntax, types, attributes, and nullability  | [Language](language.md)               |
| Look up a command, option, or exit code               | [CLI](cli.md)                         |
| Choose a database and see what each dialect supports  | [Dialects](dialects.md)               |
| Turn an existing database into a `.yeti` schema       | [Introspection](introspection.md)     |
| Generate SQL to move between two schemas              | [Diffing](diffing.md)                 |
| Generate TypeScript interfaces or Zod schemas         | [TypeScript and Zod](typescript.md)   |
| Add a transform, validation rule, or extra SQL        | [Plugins](plugins.md)                 |
| Set up VS Code, an LSP client, or Monaco              | [Editor setup](editor.md)             |
| Understand the packages and extension points          | [Architecture](architecture.md)       |
| See how Yeti compares with Prisma, DBML, and ZenStack | [Comparison](comparison.md)           |
| See the plan for closing language gaps                | [Roadmap](roadmap.md)                 |

## Task recipes

| Task                                                   | Guide                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| Add a foreign key with `ON DELETE CASCADE`             | [Language: top-level refs](language.md#top-level-refs)       |
| Add a composite primary key or unique constraint       | [Language: entity attributes](language.md#entity-attributes) |
| Reuse audit fields across entities                     | [Language: partials](language.md#partials)                   |
| Name a reusable field type or add a composite type     | [Language: type aliases](language.md#type-aliases)           |
| Expose a read-only query as a view                     | [Language: views](language.md#views)                         |
| Map a table or column to a different physical name     | [Language: physical names](language.md#physical-names)       |
| Rename a table or column in a generated diff           | [Diffing: renames](diffing.md#renames)                       |
| Pull a PostgreSQL schema and edit it                   | [Introspection: PostgreSQL](introspection.md#postgresql)     |
| Add a `created_at` field to every entity with a plugin | [Plugins: AST transform](plugins.md#transform-the-ast)       |
| Generate Zod schemas instead of TypeScript types       | [TypeScript and Zod](typescript.md#zod-schemas)              |
| Try the schema in a browser                            | [Playground](https://kiranojhanp.github.io/yeti/playground/) |

## Reference

- [CLI](cli.md) — commands, options, exit codes, and JSON output.
- [Language](language.md) — grammar-level reference for files, entities, fields, attributes, and enums.
- [Dialects](dialects.md) — type mapping and feature differences for PostgreSQL, MySQL, SQLite, and SQL Server.
- [Architecture](architecture.md) — package map, parse/generate pipeline, extension points, and tests.
- [Comparison](comparison.md) — Yeti vs Prisma, DBML, and ZenStack.
- [Roadmap](roadmap.md) — phased plan for closing the language gaps.
- Package READMEs — the API surface of each package lives next to its code under [`packages/`](../packages).

## Project

- [Root README](../README.md) — what Yeti is, quick start, and the feature overview.
- [Contributing](../CONTRIBUTING.md) — setup, checks, and how to add a dialect.
- [Security](../SECURITY.md) — how to report a vulnerability.
- [Implementation plan](IMPLEMENTATION-PLAN.md) — internal roadmap and phase history.
- [License](../LICENSE) — MIT.

## The short version

Commands in these guides are written as `yeti ...`. From a source checkout, use
`bun run yeti ...` (or run `node packages/cli/dist/index.js` directly).

- A schema file starts with `namespace app:`.
- An entity is `entity users:` followed by fields.
- A field is `name: type`, with optional `!`, `@pk`, `@unique`, `@index`, and `@default(...)`. Relationships are declared with a top-level `ref ...`; inline `@fk` is deprecated but still supported.
- An enum is `enum role:` followed by values.
- `yeti generate` turns the schema into SQL. `yeti validate` checks it. `yeti diff` writes migration SQL.
- The packages are pre-1.0 and published as `@yeti-org/*` on npm.
