# `yeti migrate refs` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a single-file `yeti migrate refs` command that rewrites legacy relationship syntax as top-level refs without changing generated DDL or TypeScript/Zod output.

**Architecture:** Parse the source, mutate a copy of the AST through focused migration passes (relation fields, composite FKs, inline FKs), format with `formatAst`, and print or write the result. Unsupported declarations are left untouched and reported.

**Tech Stack:** TypeScript, Commander, Vitest, `@yeti-org/parse`, `@yeti-org/format`, `@yeti-org/pg-generator`.

**Spec:** `docs/superpowers/specs/2026-12-13-refs-migrate-design.md`

## Global Constraints

- Single file only; never rewrite imported files.
- Never run migration from `yeti format`.
- Preserve DDL: generated SQL from the original and migrated ASTs must match.
- Preserve TypeScript/Zod property names by carrying relation-field names into `as:`/`inverse:`.
- Idempotent: a second run produces no changes.
- Skip and report rather than guessing; no numeric suffixes.
- Do not migrate `@relation(through:)`, logical-only relations, or relations with doc/trailing comments.
- Emit individual refs; no grouped `refs:` blocks or multiline settings.
- Build `packages/parse` before tests in dependent packages.

## Review Focus

- A schema with an inline `@fk` and an entity-typed relation field must migrate to one ref, not two.
- A one-to-one FK (`@unique`/`@pk`) must use `-`, and generated DDL must not gain a duplicate unique constraint.
- An implicit many-to-many pair must produce the same join table name and columns as before.
- `@relation(map:, onDelete:, onUpdate:)` must override the inline FK options on the migrated ref.
- A file with imports must keep its import lines and must not rewrite the imported files.

---

### Task 1: Command pipeline and inline FK migration

**Files:**
- Create: `packages/cli/src/commands/migrate.ts`
- Test: `packages/cli/src/__tests__/migrate.test.ts`

**Interfaces:**
- Produces: `migrateSource(source: string): MigrationResult`
- Produces: `interface MigrationResult { ok: boolean; code: string; changed: boolean; migrated: number; skipped: MigrationSkip[]; errors: YetiError[] }`
- Produces: `interface MigrationSkip { reason: MigrationSkipReason; message: string; loc?: Location }`
- Produces: `type MigrationSkipReason = "through-unsupported" | "logical-only" | "comment" | "unresolved-target" | "ambiguous-property" | "unsupported-relation"`
- Produces: `interface MigrationState { migrated: number; skipped: MigrationSkip[] }`

- [ ] **Step 1: Write the failing tests**

Create `packages/cli/src/__tests__/migrate.test.ts` with a helper:

```ts
function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function sql(source: string) {
  return new PostgresGenerator().generateSQL(ast(source));
}
```

Add:

```ts
it("migrates an inline foreign key", () => {
  const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade, map: 'posts_author_fk')
`;

  const result = migrateSource(source);

  expect(result.ok).toBe(true);
  expect(result.migrated).toBe(1);
  expect(result.code).toContain(
    "ref posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']"
  );
  expect(result.code).not.toContain("@fk");
  expect(sql(result.code)).toBe(sql(source));
});

it("uses the one-to-one operator for a unique foreign key", () => {
  const source = `namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer! @unique @fk(> users.id)
`;

  const result = migrateSource(source);

  expect(result.code).toContain("ref profiles.user_id - users.id");
  expect(sql(result.code)).toBe(sql(source));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd packages/parse && bun run build >/dev/null && cd ../cli && bunx vitest run src/__tests__/migrate.test.ts`
Expected: FAIL because `../commands/migrate` does not exist.

- [ ] **Step 3: Implement the source pipeline**

In `migrate.ts`:

- Extract import lines with the same pattern `formatSource` uses
  (`/^\s*(?:use\s+\*\s+from|import)\s+['"]([^'"]+)['"]\s*(?:#.*)?$/`), replace
  them with blank lines, and re-add them in front of the formatted output.
- Parse with `new YetiParser(stripped).parse()`. On parse errors return
  `{ ok: false, code: source, changed: false, migrated: 0, skipped: [], errors }`.
- Run `migrateInlineForeignKeys` over each namespace.
- Format with `formatAst(ast)` and prefix the imports.
- Return `{ ok: true, code, changed: code !== source, migrated, skipped, errors: [] }`.

Implement `migrateInlineForeignKeys(ast, state)`:

- For each entity, iterate fields.
- Find the `fk` attribute. Read `splitAttributeParams`; the reference is the
  positional param starting with `>` that is not a tuple.
- Parse `> [ns.]table.column` with a local `parseSingleReference`.
- Choose `-` when `isUniqueField(entity, field)`; otherwise `>`.
- Build `Ref` with `left: { table: entity.name, columns: [field.name] }` and
  `right: { namespace, table, columns: [column] }`.
- Carry every `fk` param except the reference as ref settings, with
  `paramKinds` all `"keyValue"`.
- Remove the `fk` attribute and push the ref to `namespace.refs`.
- Increment `state.migrated`.
- If the reference cannot be parsed, push a `unresolved-target` skip and leave
  the attribute alone.

Add `isUniqueField(entity, field)`:

- True for a field with `pk`/`unique`.
- True for an entity `primary_key`/`unique` whose positional params contain only
  that field.

- [ ] **Step 4: Run the tests**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli/src/commands/migrate.ts packages/cli/src/__tests__/migrate.test.ts
git commit -m "feat(cli): migrate inline foreign keys to refs"
```

---

### Task 2: Composite foreign keys

**Files:**
- Modify: `packages/cli/src/commands/migrate.ts`
- Test: `packages/cli/src/__tests__/migrate.test.ts`

**Interfaces:**
- Consumes: Task 1's `migrateSource`, `MigrationResult`, `migrated`, `skipped`.
- Produces: `migrateCompositeForeignKeys(ast, state)`.

- [ ] **Step 1: Write the failing test**

```ts
it("migrates a composite body foreign key", () => {
  const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`;

  const result = migrateSource(source);

  expect(result.code).toContain(
    "ref order_items.(order_id, region) > orders.(id, region) [onDelete: cascade]"
  );
  expect(result.code).not.toContain("@fk");
  expect(sql(result.code)).toBe(sql(source));
});
```

Add a unique-tuple case with an entity `@unique(order_id, region)` and assert
the ref uses `-`.

- [ ] **Step 2: Run it to verify it fails**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts -t "composite"`
Expected: FAIL because the body `@fk` is still present.

- [ ] **Step 3: Implement `migrateCompositeForeignKeys`**

- Use `getCompositeForeignKeys(entity)` to parse each body/header `@fk`.
- For each FK, build a `Ref` with tuple endpoints and the options from the
  original attribute minus the local tuple and reference params.
- Use `-` when `isUniqueTuple(entity, fk.localColumns)`; otherwise `>`.
- Remove the attribute from `entity.attributes` and `entity.bodyAttributes`
  (filter by object identity).
- Push the ref and increment `migrated`.

Add `isUniqueTuple(entity, columns)` comparing the positional params of entity
`primary_key`/`unique` attributes as sorted lists.

- [ ] **Step 4: Run the tests**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli/src/commands/migrate.ts packages/cli/src/__tests__/migrate.test.ts
git commit -m "feat(cli): migrate composite foreign keys to refs"
```

---

### Task 3: Scalar relation fields

**Files:**
- Modify: `packages/cli/src/commands/migrate.ts`
- Test: `packages/cli/src/__tests__/migrate.test.ts`

**Interfaces:**
- Consumes: Task 1's `migrateSource`, `isUniqueField`.
- Produces: `migrateScalarRelationFields(ast, state)`.
- Produces: `migrateRelationPairs` naming convention: ref `as:` = forward field name, `inverse:` = paired back-relation name.

- [ ] **Step 1: Write the failing tests**

```ts
it("migrates a relation field and its paired back-relation", () => {
  const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
`;

  const result = migrateSource(source);

  expect(result.code).toContain(
    "ref posts.author_id > users.id [as: author, inverse: posts]"
  );
  expect(result.code).not.toContain("author: users");
  expect(result.code).not.toContain("posts: posts[]");
  expect(sql(result.code)).toBe(sql(source));
});

it("carries @relation metadata onto the ref", () => {
  const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('PostAuthor', >, map: 'posts_author_fk', onDelete: restrict)
`;

  const result = migrateSource(source);

  expect(result.code).toContain("map: 'posts_author_fk'");
  expect(result.code).toContain("onDelete: restrict");
  expect(sql(result.code)).toBe(sql(source));
});
```

Add a skip test: a relation field with `/// Author.` produces `reason:
"comment"` and leaves the field and `@fk` untouched.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts -t "relation"`
Expected: FAIL because relation fields and their `@fk` are still present.

- [ ] **Step 3: Implement `migrateScalarRelationFields`**

- Run this pass **before** inline FK migration.
- Build `analyzeRelations(namespace)` once.
- Iterate non-array relation fields that have a backing FK:
  - `relation.from` when set; otherwise a field named `${field.name}_id`.
  - Require that field to have an `fk` attribute.
- If the relation has `through:` or no backing FK, skip with the matching reason.
- If the forward or paired field has `docComment`, `comments`, or
  `trailingComment`, skip with `comment`.
- Find the paired back-relation on the target entity: same relation name when
  set, target points back, array shape.
- Build the ref from the backing `fk` attribute, with `as: field.name` and
  `inverse: paired?.name`.
- Apply `relation.map` / `relation.onDelete` / `relation.onUpdate` as overrides,
  replacing any same-named `fk` options.
- Remove the `fk` attribute, the forward field, and the paired field.
- Increment `migrated`.

Defer array relation fields to a second sweep. In that sweep, remove an array
relation field only when its name matches a ref property inferred by
`resolveRelationships` on a copy of the namespace with all relation fields
removed. Report `logical-only` for unmatched array fields.

- [ ] **Step 4: Run the tests**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli/src/commands/migrate.ts packages/cli/src/__tests__/migrate.test.ts
git commit -m "feat(cli): migrate relation fields to refs"
```

---

### Task 4: Implicit many-to-many

**Files:**
- Modify: `packages/cli/src/commands/migrate.ts`
- Test: `packages/cli/src/__tests__/migrate.test.ts`

**Interfaces:**
- Consumes: Task 3's relation analysis.
- Produces: `migrateManyToMany(ast, state)`.

- [ ] **Step 1: Write the failing tests**

```ts
it("migrates an implicit many-to-many pair", () => {
  const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
`;

  const result = migrateSource(source);

  expect(result.code).toContain("ref posts.id <> tags.id");
  expect(result.code).not.toContain("tags: tags[]");
  expect(result.code).not.toContain("posts: posts[]");
  expect(sql(result.code)).toBe(sql(source));
});

it("skips a through relation", () => {
  const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
  entity post_tags:
    post_id: integer! @fk(> posts.id)
    tag_id: integer! @fk(> tags.id)
`;

  const result = migrateSource(source);

  expect(result.skipped).toContainEqual(
    expect.objectContaining({ reason: "through-unsupported" })
  );
  expect(result.code).toContain("through: post_tags");
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts -t "many-to-many"`
Expected: FAIL because both array fields are still present.

- [ ] **Step 3: Implement `migrateManyToMany`**

- Use `analyzeRelations`; process fields whose `kind === "manyToMany"` once.
- Skip and report when either side has `through:`.
- Skip and report when either entity does not have a single-column primary key.
- Emit `ref <left>.<pk> <> <right>.<pk>`, using `map:` from the relation when
  present.
- Remove both fields.
- Skip and report `comment` when either field has comments.

- [ ] **Step 4: Run the tests**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli/src/commands/migrate.ts packages/cli/src/__tests__/migrate.test.ts
git commit -m "feat(cli): migrate implicit many-to-many relations"
```

---

### Task 5: Skip reporting, imports, idempotency, JSON

**Files:**
- Modify: `packages/cli/src/commands/migrate.ts`
- Test: `packages/cli/src/__tests__/migrate.test.ts`

**Interfaces:**
- Consumes: all prior passes.
- Produces: `MigrationResult.skipped`, `MigrationResult.migrated`, `MigrationResult.changed`.

- [ ] **Step 1: Write the failing tests**

- A logical-only relation field (`author: users`, no `author_id @fk`) leaves the
  field and returns `reason: "logical-only"`.
- A relation field with a doc comment returns `reason: "comment"`.
- `migrateSource(result.code).code === result.code` (idempotency).
- A source starting with `use * from './shared.yeti'` keeps that line first.
- `result.changed` is `false` for an already-migrated schema.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Finish reporting and pipeline behavior**

- Record every skip with `reason`, a human message, and `loc`.
- Ensure `changed` compares the final formatted code to the source.
- Ensure imports are stripped before parsing and re-added in their original
  order before the formatted body.
- Return `ok: false` only for parse/format errors.

- [ ] **Step 4: Run the tests**

Run: `cd packages/cli && bunx vitest run src/__tests__/migrate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli/src/commands/migrate.ts packages/cli/src/__tests__/migrate.test.ts
git commit -m "feat(cli): report skipped migrations and preserve imports"
```

---

### Task 6: Wire `yeti migrate refs`

**Files:**
- Modify: `packages/cli/src/index.ts`
- Modify: `packages/cli/src/commands/migrate.ts`
- Test: `packages/cli/src/__tests__/cli.test.ts`

**Interfaces:**
- Consumes: `migrateSource`, `MigrationResult`.
- Produces: `runMigrate(file: string, options: MigrateOptions): number`
- Produces: `interface MigrateOptions { write?: boolean; outFile?: string; json?: boolean }`.

- [ ] **Step 1: Write the failing CLI tests**

Add to `describe("yeti types")`'s sibling, a new `describe("yeti migrate refs")`:

- `run(["migrate", "refs", schema])` prints migrated code and exits 0.
- `run(["migrate", "refs", legacy, "--write"])` rewrites the file.
- `run(["migrate", "refs", legacy, "-o", out])` writes to `out` and leaves the
  input unchanged.
- `run(["migrate", "refs", bad, "--json"])` returns `{ ok: false, errors }` and
  exits 3.
- A valid migration with a skipped relation in `--json` includes `skipped` and
  `migrated`.

Use the existing `run` helper and `mkdtempSync` fixtures.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd packages/cli && bun run build && bunx vitest run src/__tests__/cli.test.ts -t "migrate"`
Expected: FAIL because the command is not registered.

- [ ] **Step 3: Implement `runMigrate` and register the command**

`runMigrate`:

- Read the file (usage exit on read error).
- Call `migrateSource`.
- On errors: print diagnostics (or JSON) and return `EXIT.FINDINGS`.
- On success:
  - `--json`: print `{ ok, code, changed, migrated, skipped, errors }`.
  - `--write`: write the code in place, print `file: migrated N, skipped M`.
  - `-o`: write the code to the out file.
  - Default: write the code to stdout.
- Print skips to stderr as warnings with `formatDiagnostic`.

Register:

```ts
const migrate = program
  .command("migrate")
  .description("Migrate a .yeti schema");

migrate
  .command("refs <file>")
  .description("Rewrite legacy relationship syntax as top-level refs")
  .option("--write", "write the migrated file in place")
  .option("-o, --out-file <path>", "write the migrated output to a file")
  .option("--json", "emit JSON")
  .action(async (file, options) => {
    const { runMigrate } = await import("./commands/migrate");
    process.exitCode = runMigrate(file, options);
  });
```

Reject `--write` with `-o` as a usage error.

- [ ] **Step 4: Run the tests**

Run: `cd packages/cli && bun run build && bunx vitest run src/__tests__/cli.test.ts -t "migrate"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli/src/index.ts packages/cli/src/commands/migrate.ts packages/cli/src/__tests__/cli.test.ts
git commit -m "feat(cli): add yeti migrate refs"
```

---

### Task 7: MySQL/MSSQL constraint names

**Files:**
- Modify: `packages/introspect/src/mysql.ts`
- Modify: `packages/introspect/src/mssql.ts`
- Test: `packages/introspect/src/__tests__/introspect.test.ts`

**Interfaces:**
- Consumes: existing `foreignKeysByTable` grouping.
- Produces: single-column refs with `map:` when the DB constraint name differs from the column name.

- [ ] **Step 1: Write the failing assertions**

In the MySQL and MSSQL reconstruction tests, add a fixture FK with a custom
constraint name (or update the existing fake rows to use one) and assert the
rendered source contains `map: '<constraint>'`. Use the existing fixtures'
`constraint_name` values.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd packages/introspect && bunx vitest run src/__tests__/introspect.test.ts -t "MySQL"` and `-t "MSSQL"`
Expected: FAIL because the refs omit `map:`.

- [ ] **Step 3: Carry the constraint name**

- Add `constraintName: string` to the `foreignKeysByTable` entry type.
- Push `constraintName: row.constraint_name` in the single-column branch.
- When building the single-column ref, append `map: ${constraintName}` when it
  differs from the column name.

- [ ] **Step 4: Run the introspect tests**

Run: `cd packages/introspect && bunx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/introspect/src/mysql.ts packages/introspect/src/mssql.ts packages/introspect/src/__tests__/introspect.test.ts
git commit -m "fix(introspect): preserve mysql and mssql constraint names"
```

---

### Task 8: Self many-to-many diagnostic

**Files:**
- Modify: `packages/parse/src/relationships.ts`
- Test: `packages/parse/src/__tests__/relationships.test.ts`

**Interfaces:**
- Consumes: existing `resolveRelationships` `<>` branch.
- Produces: `VALIDATE.SELF_REF_INVERSE_MISSING` warning and a single forward property for self many-to-many refs.

- [ ] **Step 1: Write the failing test**

```ts
test("warns and omits the inverse for self many-to-many refs", () => {
  const result = resolve(`
namespace app:
  entity users:
    id: serial @pk
  ref users.id <> users.id
`);

  expect(properties(result, "users")).toHaveLength(1);
  expect(result.errors).toContainEqual(
    expect.objectContaining({
      code: "VALIDATE.SELF_REF_INVERSE_MISSING",
      severity: "warning",
    })
  );
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd packages/parse && bunx vitest run src/__tests__/relationships.test.ts -t "self many-to-many"`
Expected: FAIL with a collision error.

- [ ] **Step 3: Implement the self check**

In the `<>` branch, when `sameEntity(left, right)`:

- Add only the forward property.
- Push the `SELF_REF_INVERSE_MISSING` warning.
- Do not add the inverse or a collision error.

- [ ] **Step 4: Run the tests**

Run: `cd packages/parse && bun run build && bunx vitest run src/__tests__/relationships.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/parse/src/relationships.ts packages/parse/src/__tests__/relationships.test.ts
git commit -m "fix(parse): warn on self many-to-many refs"
```

---

### Task 9: Golden legacy TypeScript and Zod output

**Files:**
- Modify: `packages/ts/src/__tests__/generate.test.ts`

**Interfaces:**
- Consumes: `generateTypes`, `generateZod`.
- Produces: snapshot coverage for a legacy schema with an entity relation field and inline `@fk`.

- [ ] **Step 1: Add the snapshots**

Use the existing `relationSchema` fixture (or add one with inline `@fk` and an
entity relation field) and add:

```ts
it("keeps legacy TypeScript output stable", () => {
  expect(generateTypes(ast(relationSchema))).toMatchSnapshot();
});

it("keeps legacy Zod output stable", () => {
  expect(generateZod(ast(relationSchema), { relations: true })).toMatchSnapshot();
});
```

- [ ] **Step 2: Run once to create the snapshots**

Run: `cd packages/parse && bun run build >/dev/null && cd ../ts && bunx vitest run src/__tests__/generate.test.ts -u`
Expected: snapshots created.

- [ ] **Step 3: Run again to verify**

Run: `cd packages/ts && bunx vitest run src/__tests__/generate.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/ts/src/__tests__/generate.test.ts packages/ts/src/__tests__/__snapshots__
git commit -m "test(ts): lock legacy TypeScript and Zod output"
```

---

### Task 10: Documentation and full verification

**Files:**
- Modify: `docs/cli.md`
- Modify: `docs/language.md` (top-level refs section)
- Modify: `docs/roadmap.md`

**Interfaces:**
- Consumes: the finished command.
- Produces: user-facing docs for `yeti migrate refs`.

- [ ] **Step 1: Document the command**

In `docs/cli.md`, add a `migrate refs` section with the three examples, the
`--write`/`-o`/`--json` flags, and the list of skipped cases.

In `docs/language.md`, add one line to the top-level refs section: legacy syntax
can be converted with `yeti migrate refs <file>`.

In `docs/roadmap.md`, mark migration tooling done and note grouped refs and
consumer migration as remaining.

- [ ] **Step 2: Run the full verification**

Run:

```bash
bun run build
bunx turbo run test --concurrency 1 --force
```

Expected: all packages build and all tests pass.

- [ ] **Step 3: Verify the command end to end**

Create a scratch legacy schema outside the repo, run
`bun packages/cli/dist/index.js migrate refs <scratch> --write`, then run
`yeti validate` and `yeti types` on it. Confirm the migrated file has refs, no
`@fk`/relation fields, and the same generated SQL as before.

- [ ] **Step 4: Commit**

```bash
git add docs/cli.md docs/language.md docs/roadmap.md
git commit -m "docs: document yeti migrate refs"
```
