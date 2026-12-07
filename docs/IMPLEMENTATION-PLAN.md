# Yeti Implementation Plan

Ordered from low-hanging fruit to complex features. Each phase is independently
shippable, includes tests, and leaves the repo in a working state.

**Effort legend:** `S` ≤ 0.5 day · `M` 1–2 days · `L` 3–5 days · `XL` > 1 week.

## Status

- **2026-12-06:** Phase 0 (release hygiene) complete. Phase 1.1–1.6
  (numeric/null literals, default expression handling, keyword-prefixed and
  quoted identifiers, defensive visitor, located/coded errors, URL defaults)
  complete with tests. Phase 2.1–2.4 (cross-namespace FKs, enum/type fixes,
  `@index`, referential actions) complete with tests. Phase 3.1–3.3
  (`@yeti-org/cli`, `@yeti-org/sqlite-generator`, PostgreSQL/SQLite integration tests)
  complete with tests. Phase 4 (semantic validator, CLI integration, VS Code
  diagnostics) complete with tests. Phase 5 core language features (type
  arguments, arrays, nullability, composite constraints, `@map`, `@note`)
  complete with tests. Phase 6 (PostgreSQL schema diff, CLI `diff`,
  destructive gating, PGlite integration) complete with tests. Phase 7 includes
  TypeScript/Zod generation (`@yeti-org/ts`, `yeti types`), database introspection
  for PostgreSQL, SQLite, MySQL, and SQL Server (`@yeti-org/introspect`, `yeti
  pull`), PostgreSQL and SQLite schema diffing (`@yeti-org/diff`, `yeti diff`),
  multi-file imports (`@yeti-org/project`), the formatter (`@yeti-org/format`, `yeti
  format`), the language server (`@yeti-org/lsp`, `yeti lsp`), MySQL/SQL Server
  generators, typed attribute params, the plugin API (`@yeti-org/plugins`,
  `--plugin`), VS Code LSP-client adoption, Monaco tokens
  (`@yeti-org/monaco`), and the browser playground at `/playground`.

---

## Phase 0 — Release hygiene (S, ~1 day)

**Goal:** packages are actually installable and CI is meaningful.

- [ ] Add `"files": ["dist"]` to `@yeti-org/parse`, `@yeti-org/generator`,
      `@yeti-org/pg-generator` (npm currently excludes `dist` because `.gitignore`
      ignores it, and includes `src/`, tests, and configs instead).
- [ ] Add `prepack` (or `prepare`) script that runs `tsup` so `dist` always
      exists before packing.
- [ ] Add root `LICENSE` (MIT) and `"license": "MIT"` to every package.
- [ ] Add `description`, `repository`, `engines`, `keywords` to every package.
- [ ] Move `@yeti-org/parse` from `devDependencies` to `dependencies` in
      `@yeti-org/generator` (its `.d.ts` imports `@yeti-org/parse` types).
- [ ] Move `@yeti-org/generator` from `devDependencies` to `dependencies` in
      `@yeti-org/pg-generator` (same reason).
- [ ] Bundle the VS Code extension with esbuild/tsup (`noExternal` for the
      `@yeti-org/*` packages), or set `vsce.dependencies: true`. Today the compiled
      extension contains bare `require("@yeti-org/parse")` calls while
      `vsce.dependencies` is `false`, so the VSIX cannot load.
- [ ] Add a `build` script to `vscode-plugin` so `turbo run build` covers it.
- [ ] Change `packages/parse` test script from `vitest` to `vitest run`.
- [ ] Align vitest on one version (root is `^4.0.18`, parse is `^3.0.4`) and
      declare vitest in packages that run it.
- [ ] Add `check-types` (`tsc --noEmit`) scripts to every package.
- [ ] Update CI to run lint/test/build for **all** workspaces, not
      `--filter=web`; add a `npm pack --dry-run` check that fails if `dist` is
      missing.

**Acceptance:** a fresh temp project can install and import each package; the
VSIX activates; CI runs the core package tests; `npm pack` contains `dist/`.

---

## Phase 1 — Parser correctness (M, ~2–3 days)

**Goal:** no crashes, no silent data loss, usable diagnostics.

### 1.1 Numeric and null literals (S)

- [ ] Add a `NumberLiteral` token (optional sign, decimals, exponent) and a
      `Null` token.
- [ ] Add both to `allTokens` before `Identifier` and add `parsedParam`
      alternatives.
- [ ] Return the literal image from the AST visitor.
- [ ] Tests: `@default(0)`, `42`, `3.14`, `-1`, `1e9`, `null`.

### 1.2 Default expression handling (S)

- [ ] In `PostgresDialect.generateDefaultConstraint`:
      - `null` → `DEFAULT NULL`
      - known bare keywords (`CURRENT_TIMESTAMP`, `CURRENT_DATE`, `CURRENT_TIME`)
        → unquoted
      - function calls (`uuid()`, `gen_random_uuid()`, …) → unquoted
      - signed numeric regex → unquoted
      - everything else → quoted string (current behavior)
- [ ] Add a dialect option/whitelist so arbitrary SQL is explicit rather than
      accidental.
- [ ] Tests for `null`, `CURRENT_TIMESTAMP`, `uuid()`, `-1`, `3.14`, `'it''s'`.

### 1.3 Keyword-prefixed and quoted identifiers (M)

- [ ] Add `longer_alt: Identifier` to keyword tokens so `namespacefoo` and
      `truevalue` parse as identifiers.
- [ ] Add a `QuotedIdentifier` token (`"..."` with `""` escaping) for exact
      keyword names and names with spaces (`"true"`, `"user name"`).
- [ ] Use quoted identifiers in namespace/entity/field names.
- [ ] Tests for both cases.

### 1.4 Defensive visitor + error locations (M)

- [ ] Guard every `ctx.X?.[0]` in the AST visitor; skip incomplete nodes instead
      of throwing.
- [ ] Map Chevrotain lexer errors (`line`, `column`, `length`) and parser
      exceptions (`token.startLine`, `startColumn`) into `Location`.
- [ ] Add a stable `code` to `YetiError` (e.g. `PARSE.UNEXPECTED_TOKEN`).
- [ ] Tests: `@@@`, `;;;`, missing colon, unterminated string, bad URL.

### 1.5 String escape decoding (S)

- [ ] Decode `\\`, `\'`, `\n`, `\t`, `\r`, `\uXXXX` in string params.
- [ ] Tests for each escape and for SQL output round-tripping.

### 1.6 URL / phantom-field fix (S)

- [ ] Replace the ad-hoc URL grammar with a single `UrlLiteral` token or treat
      the whole default as a raw expression.
- [ ] Guarantee no extra fields are created from URL paths/query strings.
- [ ] Tests: `https://example.com/a/b?x=1#frag`.

**Acceptance:** malformed input never throws; all default forms round-trip; every
error has a location and code.

---

## Phase 2 — Generator correctness (M, ~3–4 days)

**Goal:** generated SQL is valid and complete.

### 2.1 Cross-namespace foreign keys (M)

- [ ] Parse `> schema.table.column` in addition to `> table.column`.
- [ ] Extend `FKParams` with `targetNamespace`.
- [ ] Restructure `generateSQL` into two passes:
      1. all schemas, enums, tables, indexes
      2. all foreign keys (global order)
- [ ] Throw a clear, located error for unresolved references.
- [ ] Tests with two namespaces and a cross-namespace FK.

### 2.2 Enum and type fixes (S)

- [ ] Case-insensitive enum lookup.
- [ ] Skip or reject empty enums (`CREATE TYPE ... AS ENUM ()` is invalid).
- [ ] Unknown type → diagnostic (or explicit `RAW(...)` escape hatch) instead of
      silently uppercasing typos.
- [ ] Add a canonical type alias map (`string`→`TEXT`, `int`→`INTEGER`,
      `bool`→`BOOLEAN`, `datetime`→`TIMESTAMP`).

### 2.3 `@index` implementation (S)

- [ ] Add an `index(namespace, table, columns, name?)` template.
- [ ] Implement `generateFieldIndexes` (currently returns `[]`).
- [ ] Update README/site claims once it works.
- [ ] Tests: `@index`, `@unique`, reserved-word index names.

### 2.4 Referential actions (M)

- [ ] Extend `@fk` to accept named options, e.g.
      `@fk(> users.id, onDelete: cascade, onUpdate: no action)`.
- [ ] Make `ON DELETE SET NULL` configurable instead of hardcoded.
- [ ] Validate compatibility with nullability (reject `SET NULL` on `NOT NULL`).
- [ ] Tests for `cascade`, `restrict`, `set null`, `no action`.

**Acceptance:** generated DDL applies cleanly to real PostgreSQL/SQLite; snapshot
tests cover each dialect.

---

## Phase 3 — CLI + SQLite generator (M, ~4–5 days)

**Goal:** usable outside VS Code and directly consumable by DbUp-style runners.

### 3.1 `@yeti-org/cli` (M)

- [ ] New `packages/cli` with `bin: { yeti: "./dist/index.js" }`.
- [ ] Commands:
      - `yeti generate <file> --dialect postgres|sqlite -o out.sql`
      - `yeti validate <file>`
      - `yeti parse <file> --json`
      - `yeti format <file>` (stub until Phase 7)
- [ ] Output flags: `--if-not-exists`, `--header`, `--split`,
      `--transaction`, `--quiet`, `--json`.
- [ ] Exit codes: `0` OK, `1` internal, `2` usage, `3` findings (validation
      errors). Follow Prisma's CLI style guide for streams and `--json`.
- [ ] Tests with temp directories and fixture schemas.

### 3.2 `@yeti-org/sqlite-generator` (M)

- [ ] Implement `SQLDialect` + `TemplateProvider` for SQLite.
- [ ] SQLite specifics: no schemas (prefix or ignore namespace), enums as
      `TEXT` + `CHECK`, `AUTOINCREMENT` for serial, no `ALTER TABLE ADD CONSTRAINT`.
- [ ] Tests applying output to `better-sqlite3`.

### 3.3 Integration tests (M)

- [ ] Apply generated Postgres SQL to PGlite and assert `information_schema`.
- [ ] Apply generated SQLite SQL and assert `sqlite_master`.
- [ ] Add snapshot tests for full output.

**Acceptance:** `yeti generate schema.yeti -o migrations/001_init.sql` produces a
script that applies cleanly; SQLite output works end-to-end.

---

## Phase 4 — Validator + diagnostics (M, ~3–4 days)

**Goal:** semantic errors are caught before SQL generation.

- [ ] New `@yeti-org/validate` package with rule functions:
      duplicate namespaces/entities/fields/enums, unknown types, unknown
      attributes, missing FK targets, unresolved enum references, empty enums,
      duplicate enum values, missing primary key (warning), invalid defaults.
- [ ] `Diagnostic` shape: `code`, `severity`, `message`, `location`, `quickFix?`.
- [ ] Wire into CLI (`validate`, `--json`) and VS Code
      `DiagnosticCollection` (none exists today).
- [ ] Tests for every rule.

**Acceptance:** every semantic error has a location and code; VS Code shows
squiggles; `yeti validate` exits `3` on findings.

---

## Phase 5 — Language depth (L, ~1–2 weeks)

**Goal:** cover real-world schema needs.

- [ ] **Nullability:** `?` after type and/or `@not_null` / `@null`.
- [ ] **Type arguments:** `varchar(255)`, `numeric(10,2)`, `decimal(10,2)`.
- [ ] **Arrays:** `integer[]`, `text[]` (dialect-gated).
- [ ] **Composite keys/indexes/checks:** entity-level syntax, e.g.
      `index (country, booking_date) @unique`, `check: \`debt + wealth >= 0\``,
      `primary_key (id, country)`.
- [ ] **Typed attribute params:** replace `params: string[]` with a
      discriminated union (`string | number | boolean | null | reference |
      expression | function`) so generators stop inferring from strings.
- [ ] **Notes/comments:** `@note('...')` and doc comments → `COMMENT ON TABLE/COLUMN`.
- [ ] **Name mapping:** `@map('physical_name')`, `@@map('physical_table')`.
- [ ] **Quoted identifiers** everywhere (from Phase 1.3).

**Acceptance:** a schema using each feature generates correct SQL; examples are
documented.

---

## Phase 6 — DbUp-friendly diff (L, ~1–2 weeks)

**Goal:** replace the removed migration engine without owning migration runtime.

- [ ] `yeti diff old.yeti new.yeti --dialect postgres -o 002_change.sql`.
- [ ] Handle: add/remove entity, add/remove field, type change, nullability,
      defaults, FK/index changes.
- [ ] Rename detection via explicit annotations (`@renamed_from`) or a
      confirmation prompt; never guess destructively.
- [ ] Output modes: `--transaction`, `--if-not-exists`, `--split`.
- [ ] Refuse destructive changes unless `--allow-destructive` is passed.
- [ ] Tests: apply `old` → DB, apply `diff` output, assert DB matches `new`.

**Acceptance:** diff output is a valid DbUp script; no history table, no runtime
dependency.

---

## Phase 7 — Ecosystem (XL, ongoing)

- [x] **Multi-file imports:** `use * from './base'` and selective imports
      (modeled on DBML's module system); cycle detection.
- [x] **Introspection:** `yeti pull postgres://...`, SQLite, MySQL, and SQL
      Server → `.yeti` (modeled on DBML `db2dbml` and Prisma `db pull`).
- [x] **Formatter:** comment-preserving canonical output (modeled on ZenStack's
      formatter).
- [x] **LSP:** language features in `@yeti-org/lsp`; the VS Code extension now
      starts the bundled server through `vscode-languageclient`.
- [x] **TypeScript/Zod generation:** `@yeti-org/ts` / `yeti types` from the AST.
- [x] **More dialects:** MySQL, MSSQL generators and introspectors (DBML has
      exporters for both).
- [x] **Plugin API:** generator/validator plugin interface (ZenStack-style).
- [x] **SQLite diff:** table/column/index migrations with rebuild diagnostics
      for changes SQLite cannot alter in place.
- [x] **JSON/AST export + Monaco tokens** for editor/playground consumers
      (`yeti parse --json`, `yeti pull --json`, `@yeti-org/monaco`, `/playground`).

---

## Milestones

| Milestone | Scope | Target |
|---|---|---|
| M1 | Phase 0 + 1.1–1.3 | week 1 |
| M2 | Phase 1.4–1.6 + Phase 2 | week 2 |
| M3 | Phase 3 + Phase 4 | weeks 3–4 |
| M4 | Phase 5 | weeks 5–6 |
| M5 | Phase 6 | weeks 7–8 |
| M6 | Phase 7 | ongoing |

## First two days (recommended starting point)

1. Phase 0 packaging fixes (files/deps/VSIX/LICENSE).
2. Phase 1.1 numeric + null literals.
3. Phase 1.2 default expression handling.
4. Phase 1.3 `longer_alt` + quoted identifiers.
5. Add regression tests for every case.

These are all isolated, low-risk, and remove the worst silent-failure paths.

## Decisions to make early

- **Typed params now or later?** Doing it in Phase 1 avoids a second AST change,
  but touches every generator and test. Recommended: Phase 1 minimal literals,
  typed params in Phase 5.
- **VSIX strategy:** bundling (recommended) vs publishing workspace packages and
  setting `vsce.dependencies: true`.
- **SQLite semantics:** table prefix vs ignoring namespaces; enums as
  `TEXT + CHECK` vs lookup tables.
- **Breaking-change policy:** bump to `0.1.0` and add a `CHANGELOG.md` before the
  AST changes.
- **Comment preservation:** required for a real formatter; decide whether to
  attach trivia during lexing or keep a separate raw-text formatter.

## Test strategy

- Unit tests per package (existing Vitest).
- Snapshot tests for generated SQL per dialect.
- Integration tests: PGlite for PostgreSQL, `better-sqlite3` for SQLite.
- CLI end-to-end tests in temp directories (exit codes, `--json`, `-o`).
- CI matrix: Node 20/22 + Bun; run all workspaces, not just `web`.
