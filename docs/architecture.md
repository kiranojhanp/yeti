# Architecture

This guide is for people working on Yeti itself. If you only want to use the
tool, start with [Getting started](getting-started.md) or the
[CLI reference](cli.md).

## Contents

- [Repository layout](#repository-layout)
- [The pipeline](#the-pipeline)
- [Parsing](#parsing)
- [Validation](#validation)
- [Generation](#generation)
- [Multi-file projects](#multi-file-projects)
- [Plugins](#plugins)
- [Introspection](#introspection)
- [Diffing](#diffing)
- [Editor tooling](#editor-tooling)
- [Tests](#tests)
- [Build and packaging](#build-and-packaging)
- [Adding a dialect](#adding-a-dialect)
- [Adding a CLI command](#adding-a-cli-command)

## Repository layout

The repo is a Bun workspace with `apps/*` and `packages/*`.

| Package                      | Responsibility                                         |
| ---------------------------- | ------------------------------------------------------ |
| `@yeti-org/parse`            | Lexer, CST parser, AST, comments, source locations     |
| `@yeti-org/validate`         | Semantic checks on the AST                             |
| `@yeti-org/generator`        | `BaseSQLGenerator`, `SQLDialect`, `TemplateProvider`   |
| `@yeti-org/pg-generator`     | PostgreSQL dialect and templates                       |
| `@yeti-org/mysql-generator`  | MySQL dialect and templates                            |
| `@yeti-org/sqlite-generator` | SQLite dialect and templates                           |
| `@yeti-org/mssql-generator`  | SQL Server dialect and templates                       |
| `@yeti-org/project`          | Multi-file import resolution                           |
| `@yeti-org/format`           | Comment-preserving formatter                           |
| `@yeti-org/introspect`       | Database catalogs to AST                               |
| `@yeti-org/diff`             | PostgreSQL and SQLite schema diffing                   |
| `@yeti-org/ts`               | TypeScript and Zod generation                          |
| `@yeti-org/plugins`          | Plugin hooks and composition                           |
| `@yeti-org/lsp`              | Language server                                        |
| `@yeti-org/monaco`           | Monarch tokens and language configuration              |
| `@yeti-org/diagram`          | Reusable ER diagram UI for the VS Code preview and web |
| `@yeti-org/cli`              | The `yeti` command                                     |
| `yeti`                       | VS Code extension (`packages/vscode-plugin`)           |
| `apps/web`                   | Marketing site and playground                          |

`packages/typescript-config` holds the shared `tsconfig` base. It is internal.

## The pipeline

```text
entry file
   |
   v
@yeti-org/project  ->  @yeti-org/parse  ->  AST
                                      |
                                      v
                              @yeti-org/validate
                                      |
                                      v
                              @yeti-org/plugins (transform + validate)
                                      |
                     +----------------+----------------+
                     |                |                |
                     v                v                v
                  generators        @yeti-org/diff      @yeti-org/ts
                     |                |                |
                     v                v                v
                    SQL          migration SQL    types / Zod
```

The CLI wires these steps together. The packages do not depend on the CLI, so
you can use any stage on its own.

## Parsing

`@yeti-org/parse` uses [Chevrotain](https://chevrotain.io/). The lexer produces
tokens with source locations. The CST parser uses error recovery so one syntax
mistake does not hide the rest of the file. The visitor turns the CST into a
typed AST:

```ts
interface Namespace {
  name: string;
  entities: Entity[];
  enums: Enum[];
  partials?: Partial[];
  types?: TypeDeclaration[];
  views?: View[];
  refs?: Ref[];
  comments?: Comment[];
  loc?: Location;
}

interface Entity {
  name: string;
  fields: Field[];
  attributes?: Attribute[];
  loc?: Location;
}

interface Field {
  name: string;
  type: string;
  typeArgs?: string[];
  isArray?: boolean;
  nullability?: "nullable" | "not_null";
  attributes: Attribute[];
  loc?: Location;
}
```

Attributes carry a `paramKinds` array parallel to `params`. The kind (`string`,
`number`, `boolean`, `null`, `identifier`, `reference`, `expression`, `tuple`,
`operator`, `keyValue`) lets generators keep `@default('42')` and
`@default(42)` different.

Whitespace is skipped by the lexer. The structure comes from keywords and
punctuation, not indentation. Comments are attached to AST nodes after parsing
using their line numbers.

## Validation

`@yeti-org/validate` walks the AST and returns diagnostics with `code`, `severity`,
`message`, and `loc`. It checks duplicates, types, attributes, foreign keys,
referential actions, composite constraints, nullability conflicts, empty enums,
and primary-key rules. Unknown types are warnings so native database types pass.

The CLI treats any error-severity diagnostic as a finding and exits `3`.

## Generation

`BaseSQLGenerator` owns the traversal. A dialect supplies two pieces:

```ts
interface SQLDialect {
  readonly name: string;
  readonly typeMap: Map<string, string>;
  readonly nativeTypeMap: Map<string, string>;
  readonly quoteIdentifier: (id: string) => string;
  readonly serialType: string;
  readonly supportsArrays: boolean;
  generateConstraint(attr: Attribute, fieldType: string): string | null;
}

interface TemplateProvider {
  schema: (namespace: string) => string;
  enum: (namespace: string, name: string, values: string) => string;
  compositeType?: (namespace: string, name: string, fields: string) => string;
  view?: (namespace: string, name: string, sql: string) => string;
  table: (namespace: string, name: string, columns: string) => string;
  compositeForeignKey?: (params: CompositeFKParams) => string;
  index(
    namespace: string,
    tableName: string,
    columns: IndexColumn[],
    options?: IndexOptions
  ): string;
  uniqueIndex: (
    namespace: string,
    tableName: string,
    fieldName: string
  ) => string;
  foreignKey: (params: FKParams) => string;
}
```

The base class handles ordering, foreign keys, indexes, comments, enum lookup,
and physical names. The dialect handles SQL syntax. This is the same split DBML
uses between a model exporter and a dialect exporter.

Each generator extends `BaseSQLGenerator` and can override hooks:

```ts
class SQLiteGenerator extends BaseSQLGenerator {
  protected supportsEnums(): boolean {
    return false;
  }

  protected createTable(entity: Entity): string {
    // SQLite needs inline foreign keys and CHECK constraints.
  }
}
```

## Multi-file projects

`@yeti-org/project` loads an entry file, resolves `use * from './base'` and
`import './base'`, merges namespaces, and reports missing files and cycles as
`PROJECT.*` diagnostics. All CLI commands accept the entry file.

## Plugins

`@yeti-org/plugins` exposes `definePlugin`, `applyAstPlugins`, and
`applyGeneratePlugins`. Plugins run in order. `applyAstPlugins` returns the
transformed AST and any plugin diagnostics; `applyGeneratePlugins` returns the
final SQL. The CLI loads plugin modules with dynamic `import`, resolving relative
paths from the working directory.

This composes the way DBML output plugins and Prisma extension descriptors do:
one small object, named hooks, deterministic order.

## Introspection

`@yeti-org/introspect` is driver-agnostic. Each introspector accepts a small
interface instead of a concrete client:

| Introspector         | Accepts                              | Used by          |
| -------------------- | ------------------------------------ | ---------------- |
| `introspectPostgres` | `query()` returning `{ rows }`       | `pg`, PGlite     |
| `introspectSQLite`   | `prepare().all()`                    | `better-sqlite3` |
| `introspectMySQL`    | `query()` returning `[rows, fields]` | `mysql2`         |
| `introspectMSSQL`    | `query()` returning `{ recordset }`  | `mssql`          |

The introspectors read catalog views, build the same AST types as the parser, and
share helpers in `build.ts` for keys, indexes, and notes.

## Diffing

`@yeti-org/diff` has one differ per dialect:

- `diffPostgres` emits in-place `ALTER` statements and diagnostics for enum
  changes that cannot be done in place.
- `diffSQLite` emits changes SQLite can perform and
  `DIFF.SQLITE_REBUILD_REQUIRED` diagnostics for the rest.

Both differ modules return a `DiffResult` with `statements` and `diagnostics`.
Statements carry a `phase` for ordering and a `destructive` flag for the CLI gate.
The differ never applies SQL.

## Editor tooling

`@yeti-org/lsp` wraps the parser, validator, formatter, and symbol index in a
`vscode-languageserver` connection. The VS Code extension starts a bundled
server through `vscode-languageclient`. `@yeti-org/monaco` exports plain Monarch
tokens and language configuration; the playground registers them at runtime.

`@yeti-org/diagram` is the framework-free ER diagram UI. It owns the scoped
markup and styles, inline Phosphor icons, the Schema Orbit layout engine
(hierarchical, radial, and force-directed placement with orthogonal routing),
host font/size inference, and the `mountDiagram` API. The VS Code extension
feeds it schema data and persists positions; a web app can mount the same
package in any container.

## Tests

Every package uses Vitest. The heavier integration tests use real engines:

- PostgreSQL: PGlite for generation and diff application.
- SQLite: `better-sqlite3` for generation and diff application.
- MySQL and SQL Server introspection: fake queryables that return catalog rows.
- CLI: spawns the built `dist/index.js` with Node, because `better-sqlite3` has
  a Bun ABI mismatch in the test process.
- LSP: exercises the server handlers and protocol conversions.

Run the full suite from the repo root:

```bash
bun run test
bun run test:coverage   # CI gate: every included file at 100%
bunx turbo run check-types
bun run build
bun run lint
```

Turbo runs tests with `--concurrency 1` because the integration tests use shared
resources.

## Build and packaging

Every published package builds with `tsup` to ESM, CommonJS, and declaration
files. `turbo` runs `build`, `test`, `check-types`, and `lint` across the
workspace. The CLI bundles its entry point; the VS Code extension bundles both
the client and the language server so the VSIX has no runtime `node_modules`.

The packages publish from GitHub Actions when a release pull request is merged.
Run `bun run release` to bump every workspace version, commit, push a
`release/v<version>` branch, and open the pull request (`bump.config.ts` enables
bumpp's pull-request flow). Merging it runs
`.github/workflows/release.yml`, which builds the packages, publishes the public
`@yeti-org/*` packages to npm, creates the `v<version>` tag, and opens the GitHub
release. See `CONTRIBUTING.md` for the full flow.

## Adding a dialect

1. Create `packages/<dialect>-generator` with the standard package files.
2. Implement `SQLDialect` and `TemplateProvider`.
3. Extend `BaseSQLGenerator` and override `supportsEnums`, `createTable`, or
   `createForeignKeys` where the dialect needs it.
4. Export the generator and dialect classes.
5. Add generation tests covering types, defaults, keys, indexes, foreign keys,
   enums, and comments.
6. Add the package to the CLI dialect switch.
7. Add an introspector if the database exposes a catalog you want to support.
8. Add the package to the CI package-content check.
9. Update [Dialects](dialects.md) and the root README.

The base class does the traversal. The dialect should only contain SQL syntax.

## Adding a CLI command

1. Add `packages/cli/src/commands/<name>.ts` exporting a `run<Name>` function.
2. Return one of the `EXIT` codes from `packages/cli/src/errors.ts`.
3. Add the command and options in `packages/cli/src/index.ts`.
4. Add a test in `packages/cli/src/__tests__/cli.test.ts`; the tests spawn the
   built CLI, so run `bun run build` first or use `bun run test`.
5. Document the command in [CLI](cli.md).

See [Contributing](../CONTRIBUTING.md) for the full check list.
