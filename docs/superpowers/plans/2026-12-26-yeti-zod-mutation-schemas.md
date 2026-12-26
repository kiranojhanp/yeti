# Zod Mutation Schemas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate `XInsertSchema` and `XUpdateSchema` (plus inferred `XInsert` / `XUpdate` types) for every entity in `yeti types --zod`, derived from a shared base object.

**Architecture:** `generateZod` emits an internal `XBase = z.object({...})` for every entity and derives row, insert, and update schemas from it using `.omit()`, `.partial()`, and `.strict()`. Field classification lives in a small `mutation.ts` helper over the expanded AST. Cross-field refinements are extended with their field dependencies and applied to each derived schema after derivation, with update guards that only check rules when all referenced fields are present.

**Tech Stack:** TypeScript, Vitest, Zod 3 (generated output + runtime verification), Yeti parser AST.

**Spec:** `docs/superpowers/specs/2026-12-26-yeti-zod-mutation-schemas-design.md`

## Global Constraints

- Scope to `--zod` generation; `generateTypes` output stays unchanged.
- Existing exported row schema name `X` and inferred type `X` stay intact.
- Mutation schemas never include relation properties, even when `generateZod(ast, { relations: true })` includes them in the row schema.
- Generated/lifecycle fields are absent from both mutation schemas: `serial`/`bigserial`/`smallserial`, `@default(autoincrement())`, `@default(dbgenerated(...))`, `@default(now())`, `@default(uuid())`, `@default(cuid())`, `@default(nanoid())`, `@default(ulid())`, `@updated_at`, `@on_create(...)`, `@on_update(...)`.
- All primary keys are absent from update; non-generated primary keys stay required on insert.
- Nullable writable fields are `.nullable().optional()` on insert; fields with literal defaults are optional on insert; both remain optional on update.
- Mutation schemas are `.strict()`.
- Skip cross-field refinements whose referenced fields are absent from the derived schema; on update, only run a refinement when all referenced fields are defined.
- Keep all existing tests green; update snapshot/assertions that mention the old entity output shape.

## Review Focus

- Entities with `.superRefine(...)` cross-field validation: derivation must happen before refinement, and update schemas must not report missing-field errors when untouched fields are omitted.
- `generateZod(ast, { relations: true })`: lazy relation properties must be omitted from insert/update masks, including legacy entity-typed relation fields and ref-derived inverse properties.
- Composite primary keys and non-generated PKs: non-generated PKs are required on insert and omitted from update; composite PK columns all appear in the update omit mask.
- Defaults and partials: expanded partial fields must be classified correctly; literal defaults (string/number/boolean/null) stay writable while generated defaults and lifecycle aliases (`@updatedAt`, `@onCreate`, `@onUpdate`) are omitted.
- Quoted/unusual field names must be rendered as valid keys in `.omit({...})` / `.partial({...})` masks.

---

### Task 1: Field classification helpers

**Files:**
- Modify: `packages/ts/src/utils.ts`
- Create: `packages/ts/src/mutation.ts`
- Create: `packages/ts/src/__tests__/mutation.test.ts`

**Interfaces:**
- Consumes: `Field`, `Entity` from `@yeti-org/parse`; `hasAttr`, `isNotNull` from `./utils`.
- Produces:
  - `isPrimaryKey(entity: Entity, field: Field): boolean` in `utils.ts`
  - `interface MutationMasks { insertOmit: string[]; insertPartial: string[]; updateOmit: string[] }` in `mutation.ts`
  - `mutationMasks(entity: Entity, relationKeys: string[]): MutationMasks` in `mutation.ts`

- [ ] **Step 1: Write failing classification tests**

Create `packages/ts/src/__tests__/mutation.test.ts` using `YetiParser` and `expandPartials` (so partial fields are classified) and calling `mutationMasks`. Cover:

```ts
it("omits generated defaults and lifecycle fields from both mutations", () => {
  const source = `namespace app:
  entity tasks:
    id: uuid @pk @default(dbgenerated(gen_random_uuid()))
    title: varchar(200)!
    note: text
    status: text! @default('pending')
    position: integer! @default(0)
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at @on_update(now())
    token: uuid! @on_create(uuid())
    slug: text! @default(cuid())
    short_id: text! @default(nanoid())
    external_id: text! @default(ulid())
    uuid_default: uuid! @default(uuid())
    auto_id: integer! @default(autoincrement())
`;
  // expect:
  // insertOmit = ["id", "created_at", "updated_at", "token", "slug", "short_id", "external_id", "uuid_default", "auto_id"]
  // insertPartial = ["note", "status", "position"]
  // updateOmit equals insertOmit
});
```

Also cover:
- `it.each(["serial", "bigserial", "smallserial"])("omits %s primary keys from mutations")` with `id: <type> @pk` → `insertOmit: ["id"]`, `insertPartial: []`, `updateOmit: ["id"]`.
- Non-generated PK: `id: uuid @pk` + nullable `nickname: text` → `insertOmit: []`, `insertPartial: ["nickname"]`, `updateOmit: ["id"]`.
- Composite PK `entity memberships @primary_key(user_id, group_id)` with `user_id: uuid`, `group_id: uuid`, `role: text!` → `insertOmit: []`, `insertPartial: []`, `updateOmit: ["user_id", "group_id"]`.
- Relation keys: `entity posts` with `id: serial @pk`, `title: text`, and legacy relation field `author: users`; call `mutationMasks(entity, ["author", "comments"])` → `insertOmit: ["id", "author", "comments"]`, `insertPartial: ["title"]`, `updateOmit: ["id", "author", "comments"]`.
- Camel-case lifecycle aliases: `a: timestamp! @updatedAt`, `b: uuid! @onCreate(uuid())`, `c: timestamp! @onUpdate(now())` → all three in `insertOmit` and `updateOmit`.
- Partials: schema with `partial timestamps` (`created_at @default(now())`, `updated_at @updated_at`) and entity including `~timestamps` plus `id: serial @pk` → `insertOmit: ["id", "created_at", "updated_at"]`, `insertPartial: []`, `updateOmit: ["id", "created_at", "updated_at"]`.

- [ ] **Step 2: Run the new tests and watch them fail**

Run: `cd packages/ts && bunx vitest run src/__tests__/mutation.test.ts`
Expected: FAIL because `../mutation` does not exist.

- [ ] **Step 3: Implement `isPrimaryKey` and `mutationMasks`**

In `packages/ts/src/utils.ts`, add:

```ts
export function isPrimaryKey(entity: Entity, field: Field): boolean
```

It returns true for `@pk` or membership in entity-level `@primary_key(...)` params. Update `isNotNull` to use it.

In `packages/ts/src/mutation.ts`, implement:
- Generated types set: `serial`, `bigserial`, `smallserial`.
- Lifecycle attribute normalization: lowercase, remove `_`; match `updatedat`, `oncreate`, `onupdate`.
- Generated default regex: `/^(autoincrement|dbgenerated|now|uuid|cuid|nanoid|ulid)\s*\(/i` over the trimmed `@default` first param.
- Iterate `entity.fields` in order; skip fields whose name is in `relationKeys`.
- Generated field → push to `insertOmit` and `updateOmit`.
- Else: if `isPrimaryKey(entity, field)` push to `updateOmit`; if `!isNotNull(entity, field)` or `hasAttr(field, "default")` push to `insertPartial`.
- Append every `relationKey` not already present to both `insertOmit` and `updateOmit`.

- [ ] **Step 4: Run tests and verify pass**

Run: `cd packages/ts && bunx vitest run src/__tests__/mutation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/ts/src/utils.ts packages/ts/src/mutation.ts packages/ts/src/__tests__/mutation.test.ts
git commit -m "feat(ts): classify fields for mutation schemas"
```

---

### Task 2: Emit base objects and Insert/Update schemas

**Files:**
- Modify: `packages/ts/src/zod.ts`
- Create: `packages/ts/src/__tests__/mutation-schemas.test.ts`
- Modify assertions in: `packages/ts/src/__tests__/generate.test.ts`, `packages/ts/src/__tests__/edge-cases.test.ts`, `packages/cli/src/__tests__/cli.test.ts`
- Update snapshot: `packages/ts/src/__tests__/__snapshots__/generate.test.ts.snap`

**Interfaces:**
- Consumes: `mutationMasks` from `./mutation`; `propertyName` from `./utils`.
- Produces generated Zod entity block shape:
  - `const <Name>Base = z.object({ ... });` (existing row fields, including relations when enabled)
  - `export const <Name> = <Name>Base;` or `<Name>Base.superRefine(...)` when the entity has cross-field refinements
  - `export type <Name> = z.infer<typeof <Name>>;`
  - `export const <Name>InsertSchema = <Name>Base` + optional `.omit({ ... })` + optional `.partial({ ... })` + `.strict();`
  - `export type <Name>Insert = z.infer<typeof <Name>InsertSchema>;`
  - `export const <Name>UpdateSchema = <Name>Base` + optional `.omit({ ... })` + `.partial().strict();`
  - `export type <Name>Update = z.infer<typeof <Name>UpdateSchema>;`

- [ ] **Step 1: Write failing generation tests**

Create `packages/ts/src/__tests__/mutation-schemas.test.ts` asserting exact generated lines. Start with:

```ts
const schema = `namespace app:
  entity todos:
    id: uuid @pk @default(dbgenerated(gen_random_uuid()))
    owner_id: uuid!
    title: varchar(280)!
    note: text
    status: todo_status! @default('pending')
    position: integer! @default(0)
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at @on_update(now())
  enum todo_status:
    pending
    done
`;
```

Expect:
- `const TodosBase = z.object({`
- `export const Todos = TodosBase;`
- `export type Todos = z.infer<typeof Todos>;`
- `export const TodosInsertSchema = TodosBase.omit({ id: true, created_at: true, updated_at: true }).partial({ note: true, status: true, position: true }).strict();`
- `export type TodosInsert = z.infer<typeof TodosInsertSchema>;`
- `export const TodosUpdateSchema = TodosBase.omit({ id: true, created_at: true, updated_at: true }).partial().strict();`
- `export type TodosUpdate = z.infer<typeof TodosUpdateSchema>;`

Add tests for:
- Non-generated PK required on insert: `id: uuid @pk`, `email: text!` → insert is `<Name>Base.strict();`; update is `<Name>Base.omit({ id: true }).partial().strict();`.
- Quoted keys in masks: `entity "user data"` with `"user id": uuid @pk`, `"user name": text` → omit/partial masks use JSON-quoted keys (`"user id": true`, `"user name": true`).
- Relations opt-in: schema with `ref posts.author_id > users.id [as: author, inverse: authored_posts]` and `generateZod(ast, { relations: true })`; the `UsersInsertSchema`/`UsersUpdateSchema` lines contain `authored_posts: true` in `.omit(...)`, and `PostsInsertSchema`/`PostsUpdateSchema` lines contain `author: true` in `.omit(...)`. Base/row schemas still keep the lazy relation properties.
- Without `relations: true`, mutation schema lines do not contain relation property names.
- Entity with no refinements: no `superRefine` in output.

- [ ] **Step 2: Run tests and watch them fail**

Run: `cd packages/ts && bunx vitest run src/__tests__/mutation-schemas.test.ts`
Expected: FAIL with missing `TodosBase` / insert-update schemas.

- [ ] **Step 3: Implement base and mutation rendering in `zod.ts`**

Refactor the entity loop to:
1. Build the existing `z.object({...})` field lines into `const ${name}Base = z.object({ ... });`.
2. Preserve row behavior: if `objectRefinements(entity)` is non-empty emit `export const ${name} = ${name}Base.superRefine(...)`; otherwise `export const ${name} = ${name}Base;`, then `export type ${name} = z.infer<typeof ${name}>;`.
3. Compute `relationKeys` only when `includeRelations` is true:
   - legacy relation field names (`relations.has(field)`)
   - ref property names from `refProperties.get(...)`
4. Compute `mutationMasks(entity, relationKeys)`.
5. Emit insert schema chain from `${name}Base`, adding `.omit({ ... })` when `insertOmit` is non-empty (keys rendered with `propertyName`), `.partial({ ... })` when `insertPartial` is non-empty, then `.strict();`, followed by the inferred type.
6. Emit update schema chain from `${name}Base`, adding `.omit({ ... })` when `updateOmit` is non-empty, then `.partial().strict();`, followed by the inferred type.

Keep views and composite type output unchanged.

- [ ] **Step 4: Update existing assertions and snapshot**

- `generate.test.ts`: replace entity `export const Users = z.object({` assertion with `const UsersBase = z.object({` plus `export const Users = UsersBase;`. Replace `}).superRefine((data, ctx) => {` expectation with `export const Users = UsersBase.superRefine((data, ctx) => {` (confirm entity name in that schema).
- `edge-cases.test.ts`: change entity base assertions `_1stUserData`, `_1stAnonymous`, `T` from `export const <Name> = z.object({` to `const <Name>Base = z.object({`.
- `packages/cli/src/__tests__/cli.test.ts`: Zod CLI test should assert `const UsersBase = z.object({` (or `export const Users = UsersBase;`).
- Update snapshot by running `cd packages/ts && bunx vitest run src/__tests__/generate.test.ts -u`; inspect the diff to confirm only base + insert/update additions and relation omit masks changed.

- [ ] **Step 5: Run tests and verify pass**

Run: `cd packages/ts && bunx vitest run`
Expected: all files pass (existing refinement assertions may still be pending Task 3 changes if row superRefine formatting changed — adjust only row-superRefine assertion as in Step 4).

Run: `cd packages/cli && bunx tsup && bunx vitest run src/__tests__/cli.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/ts/src/zod.ts packages/ts/src/__tests__/mutation-schemas.test.ts packages/ts/src/__tests__/generate.test.ts packages/ts/src/__tests__/edge-cases.test.ts packages/ts/src/__tests__/__snapshots__/generate.test.ts.snap packages/cli/src/__tests__/cli.test.ts
git commit -m "feat(ts): generate zod insert and update schemas"
```

---

### Task 3: Apply cross-field refinements to derived schemas

**Files:**
- Modify: `packages/ts/src/validation.ts`
- Modify: `packages/ts/src/zod.ts`
- Modify: `packages/ts/src/__tests__/mutation-schemas.test.ts`
- Modify: `packages/ts/src/__tests__/generate.test.ts` (if refinement assertions need adjustment)

**Interfaces:**
- Consumes: `ObjectRefinement` from `./validation`; `mutationMasks`; `propertyName`.
- Produces:
  - `ObjectRefinement.fields: string[]` — dependency field names referenced by the refinement expression.
  - `dataProperty(name: string): string` exported from `validation.ts` (the existing `prop` helper) for update guards.

- [ ] **Step 1: Extend refinement metadata**

In `packages/ts/src/validation.ts`, add `fields` to every refinement pushed in `objectRefinements`:
- `equalsField`, `compareField`, `afterField`, `beforeField`, `requiredIf`: `[field.name, target]`.
- `exactlyOneOf`, `atLeastOneOf`: `[...new Set(attr.params)]`.

Export the existing `prop` helper as `dataProperty` and use it inside `objectRefinements`.

- [ ] **Step 2: Write failing tests for insert and update refinements**

Append to `packages/ts/src/__tests__/mutation-schemas.test.ts`:

```ts
const accounts = `namespace app:
  entity accounts:
    id: serial @pk
    password: text @equalsField('confirm')
    confirm: text
    role: text @requiredIf('status', 'active')
    status: text
`;
```

Assert the output:
- Insert schema contains `.strict().superRefine((data, ctx) => {` and `if (!(data.password === data.confirm))`.
- Update schema contains `if (data.password !== undefined && data.confirm !== undefined && !(data.password === data.confirm))`.
- Update schema contains `if (data.status !== undefined && data.role !== undefined && !(!(data.status === "active") || data.role != null))`.

Add a second test where a refinement references a generated/omitted field:

```ts
const items = `namespace app:
  entity items:
    id: serial @pk
    code: text @equalsField('id')
    alias: text
`;
```

Assert `data.code === data.id` appears exactly once in the full output (only the row schema's `superRefine`; insert and update filtered it out).

Also assert that insert/update schema chains still end in `;` correctly when they carry `.superRefine(...)` blocks.

- [ ] **Step 3: Run tests and watch them fail**

Run: `cd packages/ts && bunx vitest run src/__tests__/mutation-schemas.test.ts`
Expected: FAIL because derived schemas do not include refinements yet.

- [ ] **Step 4: Implement refinement rendering in `zod.ts`**

Add a helper in `zod.ts` that renders a `superRefine` chain from a list of `ObjectRefinement`:
- Row: all refinements; existing expression format unchanged.
- Insert: filter to refinements where every dependency in `fields` is in the insert schema's included field-name set (expanded non-relation fields minus `insertOmit`). Render as normal `if (!(expr))`.
- Update: filter to refinements where every dependency is in the update schema's included field-name set (minus `updateOmit`). Render guarded failure:

```ts
if (data.a !== undefined && data.b !== undefined && !(expr)) {
```

Use `dataProperty(dep)` for each dependency access. `ctx.addIssue(...)` body stays identical (same `message` and `path`).

Apply the helper:
- Row schema uses base object + all refinements (already in Task 2).
- Insert schema appends `.superRefine(...)` after `.strict()` when filtered refinements exist.
- Update schema appends `.superRefine(...)` after `.strict()` when filtered refinements exist.
- Ensure the inferred type lines come after the completed chain.

- [ ] **Step 5: Run tests and verify pass**

Run: `cd packages/ts && bunx vitest run`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/ts/src/validation.ts packages/ts/src/zod.ts packages/ts/src/__tests__/mutation-schemas.test.ts packages/ts/src/__tests__/generate.test.ts
git commit -m "feat(ts): apply cross-field refinements to mutation schemas"
```

---

### Task 4: Runtime verification with Zod

**Files:**
- Modify: `packages/ts/package.json` (add `zod` to `devDependencies`)
- Modify: `bun.lock` via `bun install`
- Modify: `packages/ts/src/__tests__/mutation-schemas.test.ts`

**Interfaces:**
- Consumes: `generateZod`; generated ESM output; `zod` runtime.
- Produces: runtime tests that import generated output from a temporary `.mjs` file under `packages/ts` (so bare `zod` resolves through the workspace root `node_modules`).

- [ ] **Step 1: Add zod devDependency**

Add `"zod": "^3.25.76"` to `devDependencies` in `packages/ts/package.json` and run `bun install` from the repo root. Verify `bun.lock` records `@yeti-org/ts` with zod dev dependency.

- [ ] **Step 2: Write runtime tests**

In `packages/ts/src/__tests__/mutation-schemas.test.ts`, add helper:

```ts
async function loadGenerated(source: string) {
  const file = join(process.cwd(), `.generated-mutation-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(file, generateZod(ast(source)));
  try {
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(file, { force: true });
  }
}
```

Using the `todos` schema from Task 2, assert with Zod parsing:
- Insert accepts `{ owner_id: "u", title: "t" }` (omitted `id`, `created_at`, `updated_at`, `note`, `status`, `position`).
- Insert accepts explicit overrides `{ owner_id: "u", title: "t", status: "done", position: 2 }`.
- Insert rejects missing `owner_id` / `title`.
- Insert rejects unknown keys such as `id` or `extra` because of `.strict()`.
- Update accepts `{ title: "t2" }` and `{ status: "done" }`; accepts `{ note: null }`; rejects `{ id: "..." }` and `{ extra: true }`.
- Cross-field insert: accounts schema rejects `{ password: "a" }` (missing/mismatched confirm), accepts `{ password: "a", confirm: "a" }`.
- Cross-field update: accepts `{ password: "a" }` (guard skips because confirm absent), rejects `{ password: "a", confirm: "b" }`.

Clean up temp file in `finally` even on failure.

- [ ] **Step 3: Run runtime tests and verify pass**

Run: `cd packages/ts && bunx vitest run src/__tests__/mutation-schemas.test.ts`
Expected: PASS (failures indicate generated Zod API issues; fix `zod.ts` until green).

- [ ] **Step 4: Commit**

```bash
git add packages/ts/package.json bun.lock packages/ts/src/__tests__/mutation-schemas.test.ts
git commit -m "test(ts): verify generated mutation schemas at runtime"
```

---

### Task 5: Documentation and full verification

**Files:**
- Modify: `docs/typescript.md`
- Modify: `packages/ts/README.md`

- [ ] **Step 1: Update docs**

In `docs/typescript.md`:
- Replace the line "`yeti types` does not generate separate create/update input schemas yet." with a new **Mutation schemas** section under Zod schemas.
- Include a short example with `Users`, `UsersInsertSchema`, `UsersUpdateSchema` and list the rules: generated/lifecycle/PK update fields omitted, nullable/defaulted fields optional on insert, update all mutable fields optional, `.strict()`, relations omitted, cross-field refinement behavior.

In `packages/ts/README.md`, mention that Zod output includes insert/update mutation schemas derived from a shared base object.

- [ ] **Step 2: Run full verification**

Run from repo root:
- `cd packages/ts && bunx vitest run`
- `cd packages/ts && bunx tsc --noEmit`
- `cd packages/cli && bunx tsup && bunx vitest run`
- `cd packages/cli && bunx tsc --noEmit`
- `bun run build`

Expected: all pass.

- [ ] **Step 3: Manual CLI check**

Run `node packages/cli/dist/index.js types /tmp/todo.yeti --zod` (or create a temp schema with the same shape) and inspect that:
- `Users`/`Todos`/`TodoTags` row schemas still look right.
- Insert schemas omit `id`, `created_at`, `updated_at`; make nullable/defaulted columns optional.
- Update schemas are `.partial().strict()` with PKs and lifecycle fields omitted.

- [ ] **Step 4: Commit**

```bash
git add docs/typescript.md packages/ts/README.md
git commit -m "docs: document zod mutation schema generation"
```
