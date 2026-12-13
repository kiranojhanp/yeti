# `yeti migrate refs` Design

**Date:** 2026-12-13
**Status:** Approved

## Intent

Give users a mechanical way to move a schema from legacy relationship syntax
(inline `@fk`, composite body `@fk`, entity-typed relation fields, `@relation`)
to top-level refs. Generated DDL is unchanged. Property names declared by
relation fields are preserved with `as:`/`inverse:`; bare foreign keys gain the
ref-inferred TypeScript/Zod relationship properties.

This is the migration tooling that gates deprecation warnings and eventual
removal of the legacy syntax.

## Goals

- Add `yeti migrate refs <file>` with `--write`, `-o/--out-file`, and `--json`.
- Migrate one file at a time; imported files are left alone.
- Preserve DDL: generate SQL from the original and migrated ASTs and require the
  same output.
- Preserve TypeScript/Zod property names declared by relation fields by carrying
  them into `as:`/`inverse:`. Bare foreign keys gain the ref-inferred properties.
- Be idempotent: a migrated file is unchanged by a second run.
- Report every declaration that cannot be migrated instead of guessing.
- Never run automatically from `yeti format`.

## Non-goals

- Grouped `refs:` blocks or multiline settings.
- Migrating `@relation(through:)` join entities.
- Migrating logical-only relation fields that have no database foreign key.
- Moving doc comments or trailing comments onto refs (refs cannot render them
  yet).
- Rewriting imported files or project-wide migration.
- Removing the legacy syntax.

## Approaches

**A. Parse, transform the AST, format with `formatAst`.** Reuses the parser and
formatter, keeps imports and unrelated layout, and is easy to test. Chosen.

**B. Textual rewrite with regexes/line edits.** Smaller diffs in theory, but
fragile around comments, multiline definitions, composite tuples, and options.
Rejected.

**C. Re-emit from the canonical relationship IR.** Clean in theory, but it would
normalize the whole file and lose comments/docs unrelated to relationships.
Rejected.

## CLI

```bash
yeti migrate refs schema.yeti
yeti migrate refs schema.yeti --write
yeti migrate refs schema.yeti -o schema-migrated.yeti
yeti migrate refs schema.yeti --json
```

- Default prints the migrated source to stdout.
- `--write` rewrites the input file.
- `-o` writes to another file.
- `--json` emits `{ ok, code, changed, migrated, skipped, errors }`.
- Parse or format errors exit `3`; skipped declarations are warnings and do not
  fail the command.
- Read errors use the existing CLI usage exit.

## Transform Rules

### Inline foreign keys

```yeti
user_id: integer! @fk(> users.id, onDelete: cascade, map: 'posts_user_fk')
```

becomes:

```yeti
user_id: integer!

ref posts.user_id > users.id [onDelete: cascade, map: 'posts_user_fk']
```

- Remove the `@fk` attribute from the field.
- `>` by default. Use `-` when the field is `@pk`/`@unique` or the entity has a
  single-column unique constraint on the field. Leave the existing `@pk`/
  `@unique` in place; the ref expansion will not duplicate it.
- Preserve `onDelete`, `onUpdate`, `map`, and `name` options.
- Target namespace qualification is preserved from the `@fk` reference.

### Composite foreign keys

```yeti
@fk((order_id, region), > orders.(id, region), onDelete: cascade)
```

becomes:

```yeti
ref order_items.(order_id, region) > orders.(id, region) [onDelete: cascade]
```

- Remove the body `@fk`.
- Use `-` when the tuple is the entity's primary key or has a matching entity
  `@unique`.
- Preserve options and namespace qualification.

### Entity-typed relation fields

When a relation field is backed by an FK (`from` names the local column, or the
inferred `<field>_id` has an `@fk`):

- Emit one ref from the backing FK.
- Add `as: <relation field name>` and, when a paired back-relation exists,
  `inverse: <back-relation field name>`.
- Remove the forward relation field and its paired back-relation.
- Remove the backing inline `@fk` or composite body `@fk`.

If the relation field has no backing FK, skip it and report `logical-only`.
If it has a doc or trailing comment, skip it and report `comment`.

### Implicit many-to-many

Two entity-array fields that point at each other become:

```yeti
ref posts.id <> tags.id
```

- Only when both entities have single-column primary keys.
- Remove both relation fields.
- Skip and report when either side uses `through:` or extra join columns.

### `@relation` metadata

- `from` and `references` identify the endpoints.
- `map`, `onDelete`, and `onUpdate` are carried to the ref.
- `@relation` with `through:` skips the whole relation and reports
  `through-unsupported`.

## Reporting

Each skipped item reports a reason and location:

- `through-unsupported`
- `logical-only`
- `comment`
- `unresolved-target`
- `ambiguous-property`
- `unsupported-relation`

Warnings go to stderr in text mode and into `skipped` in JSON mode. They do not
change the exit code. The command prints a one-line summary in text mode:
`migrated N declarations, skipped M`.

## Parity

The command must not change generated SQL. Tests compare
`generateSQL(originalAst)` with `generateSQL(migratedAst)` for each fixture.
TypeScript/Zod parity is checked by comparing generated output for
relation-name preservation fixtures.

## Deferred Minor Fixes Included

- Preserve MySQL/MSSQL single-column FK constraint names with `map:` during
  introspection.
- Report self many-to-many refs with `VALIDATE.SELF_REF_INVERSE_MISSING` instead
  of a property collision.
- Add a golden full-output legacy TypeScript and Zod test to lock the
  byte-identical guarantee.

## Files

- `packages/cli/src/commands/migrate.ts` — command implementation and transform.
- `packages/cli/src/index.ts` — register `migrate refs`.
- `packages/cli/src/__tests__/migrate.test.ts` — command tests.
- `packages/cli/src/__tests__/cli.test.ts` — CLI wiring and JSON/`--write` tests.
- `packages/introspect/src/mysql.ts`, `packages/introspect/src/mssql.ts` — `map:`.
- `packages/parse/src/relationships.ts` — self-M:N diagnostic.
- `packages/ts/src/__tests__/generate.test.ts` — golden legacy output.
