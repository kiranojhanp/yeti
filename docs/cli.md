# CLI

The `yeti` command generates SQL, validates schemas, formats files, introspects
databases, and writes migration SQL. It is a build-time tool; it does not run in
your application.

## Contents

- [Run the CLI](#run-the-cli)
- [Exit codes](#exit-codes)
- [generate](#generate)
- [validate](#validate)
- [format](#format)
- [migrate refs](#migrate-refs)
- [parse](#parse)
- [types](#types)
- [pull](#pull)
- [diff](#diff)
- [lsp](#lsp)
- [Plugins](#plugins)
- [JSON output](#json-output)
- [Multi-file schemas](#multi-file-schemas)

## Run the CLI

Install the CLI globally:

```bash
npm install -g @yeti-org/cli
# or
bun add -g @yeti-org/cli
```

You can also run it without installing:

```bash
npx @yeti-org/cli --help
npx @yeti-org/cli --version
```

The examples below use `yeti` for brevity. From a source checkout, use
`bun run yeti` instead, for example `bun run yeti generate schema.yeti`.

## Exit codes

| Code | Meaning                                                                                                                   |
| ---: | ------------------------------------------------------------------------------------------------------------------------- |
|  `0` | Success                                                                                                                   |
|  `1` | Internal error (plugin failure, generator failure, pull/connection failure)                                               |
|  `2` | Usage error (bad flag, missing required option; unreadable input file for `format` / `migrate refs`)                      |
|  `3` | Schema findings (parse errors, validation errors, missing input/import files, unformatted file, destructive diff refused) |

If you run `yeti` in CI, fail the job on any non-zero exit code.

## generate

Generate SQL for a dialect.

```bash
yeti generate <file> [options]
```

| Option                    | Default    | Meaning                                           |
| ------------------------- | ---------- | ------------------------------------------------- |
| `-d, --dialect <dialect>` | `postgres` | `postgres`, `sqlite`, `mysql`, or `mssql`         |
| `-o, --out-file <path>`   | stdout     | Write SQL to a file                               |
| `--header`                | off        | Add a generated-by header with source and dialect |
| `--plugin <module>`       | —          | Load a plugin; repeatable                         |
| `--json`                  | off        | Print `{ ok, dialect, sql, diagnostics }`         |

```bash
yeti generate schema.yeti
yeti generate schema.yeti --dialect mysql -o schema.sql
yeti generate schema.yeti --dialect sqlite --header -o schema.sql
```

Parse and validation errors stop generation and exit with code `3`. Warnings are
printed to stderr but do not stop the output.

## validate

Parse a schema and run semantic checks.

```bash
yeti validate <file> [options]
```

| Option              | Meaning                   |
| ------------------- | ------------------------- |
| `--plugin <module>` | Load a plugin; repeatable |
| `--json`            | Print `{ ok, errors }`    |

```bash
yeti validate schema.yeti
# schema.yeti: OK
```

Error output uses `file:line:column: severity [CODE]: message`:

```text
schema.yeti:7:5: error [VALIDATE.UNKNOWN_FK_TARGET]: Foreign key target "users" was not found
```

## format

Format a schema with the canonical formatter.

```bash
yeti format <file> [options]
```

| Option                  | Meaning                                |
| ----------------------- | -------------------------------------- |
| `--write`               | Rewrite the file in place              |
| `--check`               | Exit `3` if the file is not formatted  |
| `-o, --out-file <path>` | Write formatted output to another file |
| `--json`                | Print JSON instead of text             |

```bash
yeti format schema.yeti            # print to stdout
yeti format schema.yeti --write    # rewrite in place
yeti format schema.yeti --check    # fail CI when formatting drifts
```

The formatter preserves comments and imports, normalizes indentation to two
spaces, sorts attributes, and standardizes spacing.

## migrate refs

Rewrite inline `@fk`, composite body `@fk`, and entity-typed relation fields as
top-level refs without changing the generated DDL. It migrates one file at a
time and leaves imports and imported files alone.

```bash
yeti migrate refs <file> [options]
```

| Option                  | Meaning                               |
| ----------------------- | ------------------------------------- |
| `--write`               | Rewrite the file in place             |
| `-o, --out-file <path>` | Write migrated output to another file |
| `--json`                | Print JSON instead of text            |

```bash
yeti migrate refs schema.yeti                 # print to stdout
yeti migrate refs schema.yeti --write         # rewrite in place
yeti migrate refs schema.yeti -o migrated.yeti
```

The command is idempotent. It skips and warns about declarations it cannot move
without guessing:

- unsupported or conflicting `through:` shapes
- malformed targets and property-name collisions

Entity-typed relation fields with no database foreign key migrate to logical
refs (`~>`, `~<`, or `~-`), which generate properties without a constraint.

A ref is the relationship source, so migrating a bare `@fk` also adds the
inferred TypeScript/Zod relationship properties (for example `author` and
`posts`). Names already declared on relation fields are preserved with
`as:`/`inverse:`.

Warnings do not change the exit code. Parse errors exit `3`.

With `--json`, the result includes `migrated`, `skipped`, `changed`, and the
migrated `code`.

## parse

Print the parsed AST as JSON.

```bash
yeti parse <file>
```

```bash
yeti parse schema.yeti > ast.json
```

On success the command prints the AST array directly. With `--json`, parse
errors print `{ ok: false, ast, errors }`; without it, diagnostics go to stderr.
Both exit `3` on parse errors.

## types

Generate TypeScript interfaces or Zod schemas.

```bash
yeti types <file> [options]
```

| Option                  | Meaning                                               |
| ----------------------- | ----------------------------------------------------- |
| `--zod`                 | Generate Zod schemas instead of TypeScript interfaces |
| `-o, --out-file <path>` | Write output to a file                                |
| `--no-header`           | Omit the generated-by comment                         |
| `--namespace-prefix`    | Always prefix type names with the namespace           |
| `--plugin <module>`     | Load a plugin; repeatable                             |
| `--json`                | Format diagnostics as JSON; code output is unchanged  |

```bash
yeti types schema.yeti -o types.ts
yeti types schema.yeti --zod -o schemas.ts
```

Type names are PascalCase (`users` becomes `Users`). When a schema has more than
one namespace, names are prefixed automatically to avoid collisions. See
[TypeScript and Zod](typescript.md).

## pull

Introspect a database into a `.yeti` schema.

```bash
yeti pull [options]
```

| Option                      | Meaning                                                |
| --------------------------- | ------------------------------------------------------ |
| `-d, --dialect <dialect>`   | `postgres`, `sqlite`, `mysql`, or `mssql`              |
| `--url <connection-string>` | PostgreSQL, MySQL, or SQL Server URL                   |
| `--path <file>`             | SQLite database file                                   |
| `--schema <name>`           | Schema to include for PostgreSQL, MySQL, or SQL Server |
| `--namespace <name>`        | Namespace for SQLite tables; default `main`            |
| `-o, --out-file <path>`     | Write the schema to a file                             |
| `--no-header`               | Omit the generated-by header                           |
| `--json`                    | Print the AST as JSON                                  |

```bash
yeti pull --dialect postgres --url postgres://user:pass@localhost/app --schema app -o schema.yeti
yeti pull --dialect sqlite --path app.sqlite -o schema.yeti
yeti pull --dialect mysql --url mysql://user:pass@localhost:3306/app -o schema.yeti
yeti pull --dialect mssql \
  --url 'sqlserver://user:pass@localhost:1433/app?encrypt=false' \
  -o schema.yeti
```

See [Introspection](introspection.md) for connection strings, what each dialect
captures, and round-trip caveats.

## diff

Generate SQL that moves one schema to another.

```bash
yeti diff <old> <new> [options]
```

| Option                    | Meaning                                    |
| ------------------------- | ------------------------------------------ |
| `-d, --dialect <dialect>` | `postgres` or `sqlite`; default `postgres` |
| `-o, --out-file <path>`   | Write SQL to a file                        |
| `--allow-destructive`     | Include drops and destructive alterations  |
| `--transaction`           | Wrap the output in `BEGIN; ... COMMIT;`    |
| `--json`                  | Print statements and diagnostics as JSON   |

```bash
yeti diff old.yeti new.yeti
yeti diff old.yeti new.yeti --allow-destructive -o 002_change.sql
yeti diff old.yeti new.yeti --transaction -o 002_change.sql
```

Without `--allow-destructive`, the command exits `3` and lists the destructive
statements it refused to emit. Renames require `@renamed_from('old_name')`; the
differ never guesses. See [Diffing](diffing.md).

MySQL and SQL Server diffing are not implemented yet. Use the PostgreSQL or
SQLite dialect, or write the migration by hand.

## lsp

Start the language server on stdio.

```bash
yeti lsp
```

The server is used by the VS Code extension and any other LSP client. See
[Editor setup](editor.md).

## Plugins

`generate`, `validate`, and `types` accept `--plugin`:

```bash
yeti generate schema.yeti --plugin ./timestamps.mjs
yeti validate schema.yeti --plugin ./checks.mjs
yeti types schema.yeti --plugin ./timestamps.mjs
```

Plugins load in the order you pass them. Each plugin sees the AST produced by
the previous one. See [Plugins](plugins.md).

## JSON output

The JSON shapes are stable enough for scripts, but they are not a versioned API
before 1.0.

| Command                     | Shape                                              |
| --------------------------- | -------------------------------------------------- |
| `generate --json` (success) | `{ ok: true, dialect, sql, diagnostics }`          |
| `generate --json` (errors)  | `{ ok: false, errors }`                            |
| `validate --json`           | `{ ok, errors }`                                   |
| `format --json`             | `{ ok, code, changed }` or `{ ok, errors }`        |
| `format --check --json`     | `{ ok, formatted }`                                |
| `migrate refs --json`       | `{ ok, code, changed, migrated, skipped, errors }` |
| `parse`                     | AST array, or `{ ok: false, ast, errors }`         |
| `pull --json`               | AST array                                          |
| `diff --json`               | `{ ok, destructive, statements, diagnostics }`     |

Every diagnostic has `message`, `severity` (`error` or `warning`), and usually
`code` and `loc` with `startLine`, `startColumn`, `endLine`, and `endColumn`.

## Multi-file schemas

All commands accept the entry file. Imports are resolved relative to the
importing file:

```yeti
use * from './base'

namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
```

```bash
yeti generate schema/main.yeti
yeti validate schema/main.yeti
yeti diff old/main.yeti new/main.yeti
```

Missing files and cycles are reported as `PROJECT.*` diagnostics. See
[Language: imports](language.md#imports).
