# Refs as the Relationship Source (M1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship M1 of the refs-as-relationships design: optional ref names, `as:`/`inverse:`, a canonical relationship resolver, ref-derived TypeScript/Zod properties, introspection emitting refs, and documentation/LSP deprecation.

**Architecture:** A new `resolveRelationships(ast)` in `@yeti-org/parse` merges ref-origin edges with the existing `analyzeRelations` field-origin edges, infers property names, and reports ambiguity. TypeScript and Zod generation keep their current legacy loop and append ref-origin properties. SQL generation stays on `expandRefs`. Introspection emits unnamed refs instead of inline `@fk` attributes and synthesized back-relation fields.

**Tech Stack:** TypeScript, Chevrotain parser, Vitest, Bun workspace, Turbo.

**Spec:** `docs/superpowers/specs/2026-12-12-refs-relationship-ir-design.md`

## Global Constraints

- Do not mutate the AST or introduce synthetic relationship fields.
- TypeScript and Zod output for schemas with no refs must be byte-identical to today.
- SQL generation keeps using `expandRefs`; do not change generator or diff behavior.
- No numeric suffixes for inferred relationship property names; ambiguity is an error.
- `as:`/`inverse:` are logical property names. `name:`/`map:` remain constraint or join-table names.
- Relationship properties are always optional; foreign-key nullability does not affect them.
- Build `packages/parse` before running tests in packages that import `@yeti-org/parse`.
- Do not touch the untracked diagram plan/spec files or unrelated web changes.
- Grouped `refs:` blocks, multiline settings, `yeti migrate refs`, and consumer migration are out of scope for this plan.
- Commit after every task.

## Review Focus

- A ref whose inferred name collides with a scalar field must produce an error, not a duplicate property.
- A self-reference without `inverse:` must not emit a bogus inverse property.
- Cross-namespace refs must resolve and use the existing namespace-prefixed type names.
- Composite refs must produce a singular forward name and an array inverse.
- Legacy-only schemas must produce byte-identical TypeScript and Zod output.

---

### Task 1: Share ref endpoint resolution

**Files:**
- Create: `packages/parse/src/ref-endpoints.ts`
- Modify: `packages/parse/src/refs.ts`

**Interfaces:**
- Produces: `buildRefIndex(ast: Namespace[]): RefIndex`
- Produces: `resolveRefEndpoint(endpoint: RefEndpoint, current: Namespace, index: RefIndex, errors: YetiError[]): ResolvedRefEndpoint | undefined`
- Produces: `interface RefIndex { namespaces: Map<string, Namespace>; entities: Map<string, Map<string, Entity>>; fields: WeakMap<Entity, Map<string, Field>>; relations: Map<string, Map<Field, unknown>> }`
- Produces: `interface ResolvedRefEndpoint { namespace: Namespace; entity: Entity; columns: Field[]; raw: RefEndpoint }`

- [ ] **Step 1: Move the endpoint index and resolver into the new module**

Copy the index construction from `expandRefs` (`packages/parse/src/refs.ts:43-58`) and `resolveEndpoint`/`fieldMapFor` into `ref-endpoints.ts`. Keep the same error codes and messages: `VALIDATE.UNKNOWN_REF_NAMESPACE`, `VALIDATE.UNKNOWN_REF_TABLE`, `VALIDATE.UNKNOWN_REF_COLUMN`. Exclude relation fields from endpoint columns exactly as today.

- [ ] **Step 2: Point `expandRefs` at the shared module**

In `refs.ts`, import `buildRefIndex` and `resolveRefEndpoint`, delete the local `ResolvedEndpoint`, `resolveEndpoint`, `fieldMapFor`, and duplicated index maps, and call the shared functions. No behavior change.

- [ ] **Step 3: Verify the existing ref behavior**

Run:

```bash
cd packages/parse && bun run build && bunx vitest run src/__tests__/refs.test.ts
cd packages/pg-generator && bunx vitest run src/__tests__/refs.test.ts
cd packages/validate && bunx vitest run src/__tests__/validate.test.ts
```

Expected: all pass, no changed assertions.

- [ ] **Step 4: Commit**

```bash
git add packages/parse/src/ref-endpoints.ts packages/parse/src/refs.ts
git commit -m "refactor(parse): share ref endpoint resolution"
```

---

### Task 2: Parse unnamed refs

**Files:**
- Modify: `packages/parse/src/parse.ts:354-380`
- Modify: `packages/format/src/format.ts:279-299`
- Test: `packages/parse/src/__tests__/refs.test.ts`
- Test: `packages/format/src/__tests__/format.test.ts`

**Interfaces:**
- Produces: `Ref.name` may be `undefined` for the short form `ref <table>.<column> <op> <table>.<column>`.
- Consumes: nothing new.

- [ ] **Step 1: Write the failing parser test**

Add to `packages/parse/src/__tests__/refs.test.ts`:

```ts
test("parses unnamed refs", () => {
  const { ast, errors } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id
`).parse();

  expect(errors).toEqual([]);
  expect(ast[0].refs![0]).toMatchObject({
    name: undefined,
    operator: ">",
    left: { table: "posts", columns: ["author_id"] },
    right: { table: "users", columns: ["id"] },
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd packages/parse && bunx vitest run src/__tests__/refs.test.ts`
Expected: FAIL with a parse error at the `.` after `posts`.

- [ ] **Step 3: Gate the optional name**

In `parsedRef`, replace the unguarded `OPTION` with:

```ts
this.OPTION(
  {
    GATE: () =>
      this.LA(2).tokenType === Colon || this.LA(2).tokenType === LBrace,
  },
  () => {
    this.CONSUME(Identifier);
  }
);
```

Add a third alternative to the following `OR` that parses an unnamed endpoint line:

```ts
{ ALT: () => this.SUBRULE3(this.parsedRefLine) }
```

Keep the brace, colon, and named forms working. If Chevrotain reports an ambiguous-alternative grammar error because the optional name and the endpoint both start with `Identifier`, replace the optional name with two `OR` alternatives and a `BACKTRACK`-guarded named-ref subrule: one alternative consumes `Identifier` then `:`/`{`, the other parses the endpoint line. Do not weaken the ambiguity check.

- [ ] **Step 4: Fix the formatter for unnamed refs**

`renderRef` currently always emits `ref:`; change the head so an unnamed ref renders as `ref posts.author_id > users.id`, while a named ref still renders as `ref PostAuthor: ...`.

- [ ] **Step 5: Add a formatter round-trip test**

In `packages/format/src/__tests__/format.test.ts`, add an unnamed ref with settings and assert the formatted output contains:

```ts
"ref posts.author_id > users.id [onDelete: cascade]"
```

- [ ] **Step 6: Run the tests**

Run:

```bash
cd packages/parse && bun run build && bunx vitest run src/__tests__/refs.test.ts
cd packages/format && bunx vitest run src/__tests__/format.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/parse/src/parse.ts packages/parse/src/__tests__/refs.test.ts packages/format/src/format.ts packages/format/src/__tests__/format.test.ts
git commit -m "feat(parse): allow unnamed top-level refs"
```

---

### Task 3: Add the relationship resolver

**Files:**
- Create: `packages/parse/src/relationships.ts`
- Modify: `packages/parse/src/index.ts`
- Test: `packages/parse/src/__tests__/relationships.test.ts`

**Interfaces:**
- Consumes: Task 1's `buildRefIndex`, `resolveRefEndpoint`.
- Produces: `resolveRelationships(ast: Namespace[]): { relationships: Relationship[]; errors: YetiError[] }`
- Produces: `Relationship`, `RelationshipEndpoint`, `RelationshipProperty`, `RelationshipOrigin` types exactly as specified in the design doc.

- [ ] **Step 1: Write the failing tests**

Create `packages/parse/src/__tests__/relationships.test.ts` with a helper:

```ts
function resolve(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return resolveRelationships(ast);
}
```

Cover these assertions:

- `ref posts.author_id > users.id` produces `Post.author` and `Users.posts`, both with `origin: "ref"`.
- `[as: writer, inverse: written_posts]` overrides both names.
- `ref users.id - profiles.user_id` produces `Profile.user` and `Users.profile`, both `array: false`.
- `ref posts.id <> tags.id` produces `Post.tags` and `Tag.posts`, both `array: true`.
- `ref order_items.(order_id, region) > orders.(id, region)` produces `OrderItems.order` and `Orders.order_items`.
- Cross-namespace `ref posts.author_id > auth.users.id` sets `targetNamespace: "auth"` and the inverse property on `auth.users`.
- Self-reference `[as: manager, inverse: reports]` produces both properties on the same entity.
- Self-reference with only `[as: manager]` produces one property and a warning with code `VALIDATE.SELF_REF_INVERSE_MISSING`.
- A scalar `author: text` plus `ref posts.author_id > users.id` produces `VALIDATE.RELATION_PROPERTY_COLLISION` and no `author` ref property.
- Two refs to the same target without distinct inverses produce `VALIDATE.RELATION_PROPERTY_COLLISION`; no name gets a numeric suffix.
- A legacy entity field `author: users` produces a relationship with `origin: "relation-field"` and property `author`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd packages/parse && bunx vitest run src/__tests__/relationships.test.ts`
Expected: FAIL because `../relationships` does not exist.

- [ ] **Step 3: Implement the resolver**

In `relationships.ts`:

- Build the index once with `buildRefIndex`.
- Add field-origin relationships by iterating entities and `analyzeRelations(namespace)`; one property per relation field, named `field.name`.
- Add ref-origin relationships by iterating `namespace.refs`; resolve both endpoints; read `as`/`inverse`/actions from `splitAttributeParams(ref.attributes?.[0])`.
- Choose the FK side: `>` left, `<` right, `-` right, `<>` none.
- Infer names with the rules in the spec. Use a local `singularize` for one-to-one inverses and composite forward names.
- Build a per-entity `used` map seeded with every scalar field name and every field-origin property. Add ref properties in declaration order. On a collision, push `VALIDATE.RELATION_PROPERTY_COLLISION` and skip the property.
- Emit `VALIDATE.SELF_REF_INVERSE_MISSING` as a warning when a self-ref has no `inverse:`.
- Emit `VALIDATE.INVALID_RELATION_PROPERTY_NAME` for `as`/`inverse` values that do not match `/^[A-Za-z_][A-Za-z0-9_]*$/`.
- Return relationships in namespace/entity/field order followed by namespace/ref order.

- [ ] **Step 4: Export the resolver and types**

Add to `packages/parse/src/index.ts`:

```ts
export { resolveRelationships } from "./relationships";
export type {
  Relationship,
  RelationshipEndpoint,
  RelationshipProperty,
  RelationshipOrigin,
} from "./relationships";
```

- [ ] **Step 5: Run the tests**

Run: `cd packages/parse && bun run build && bunx vitest run src/__tests__/relationships.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/parse/src/relationships.ts packages/parse/src/index.ts packages/parse/src/__tests__/relationships.test.ts
git commit -m "feat(parse): resolve canonical relationships from refs"
```

---

### Task 4: Generate TypeScript relationship properties

**Files:**
- Modify: `packages/ts/src/typescript.ts:94-160`
- Test: `packages/ts/src/__tests__/refs.test.ts` (create)

**Interfaces:**
- Consumes: Task 3's `resolveRelationships` and `RelationshipProperty`.
- Produces: no public API change; `generateTypes(ast, options)` output gains ref properties.

- [ ] **Step 1: Write the failing tests**

Create `packages/ts/src/__tests__/refs.test.ts`:

```ts
const schema = `
namespace blog:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!
    editor_id: integer

  ref posts.author_id > users.id [inverse: authored_posts]
  ref posts.editor_id > users.id [inverse: edited_posts]
`;

expect(generateTypes(ast(schema))).toContain("authored_posts?: Posts[];");
expect(generateTypes(ast(schema))).toContain("edited_posts?: Posts[];");
expect(generateTypes(ast(schema))).toContain("author?: Users;");
expect(generateTypes(ast(schema))).toContain("editor?: Users;");
```

Also assert:

- A nullable `editor_id` still yields `editor?: Users`, not `editor?: Users | null`.
- A legacy schema with `author_id` + `author: users` still yields `author?: Users` exactly once.
- `relations: false` omits ref properties.
- A cross-namespace ref uses the prefixed type name.
- Composite and many-to-many refs produce array properties.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd packages/parse && bun run build`, then `cd packages/ts && bunx vitest run src/__tests__/refs.test.ts`
Expected: FAIL because the properties are missing.

- [ ] **Step 3: Append ref properties**

After `ast = expandPartials(ast).ast`, call `resolveRelationships(ast)` and build `Map<string, RelationshipProperty[]>` keyed by `${namespace}\0${entity}` for properties with `origin === "ref"`.

Inside the entity loop, after the existing field-relation loop and only when `includeRelations`, emit each ref property:

```ts
const target =
  names.entities.get(`${property.targetNamespace}.${property.targetEntity}`) ??
  pascalCase(property.targetEntity);
const type = property.array ? `${target}[]` : target;
lines.push(`  ${propertyName(property.name)}?: ${type};`);
```

Do not change the existing field-relation loop.

- [ ] **Step 4: Run the tests**

Run: `cd packages/ts && bunx vitest run`
Expected: all pass, including the existing generation tests.

- [ ] **Step 5: Commit**

```bash
git add packages/ts/src/typescript.ts packages/ts/src/__tests__/refs.test.ts
git commit -m "feat(ts): generate relationship properties from refs"
```

---

### Task 5: Generate Zod relationship properties

**Files:**
- Modify: `packages/ts/src/zod.ts:104-160`
- Test: `packages/ts/src/__tests__/refs.test.ts` (extend)

**Interfaces:**
- Consumes: Task 4's indexed ref properties.
- Produces: no public API change; `generateZod(ast, { relations: true })` gains ref properties.

- [ ] **Step 1: Write the failing tests**

In the same test file:

```ts
expect(generateZod(ast(schema), { relations: true })).toContain(
  "author: z.lazy(() => Users).optional(),"
);
expect(generateZod(ast(schema), { relations: true })).toContain(
  "authored_posts: z.lazy(() => z.array(Posts)).optional(),"
);
expect(generateZod(ast(schema))).not.toContain("authored_posts");
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd packages/ts && bunx vitest run src/__tests__/refs.test.ts`
Expected: FAIL because Zod emits no ref properties.

- [ ] **Step 3: Append ref properties**

Use the same indexing helper. When `includeRelations` is true, emit:

```ts
const lazy = property.array
  ? `z.lazy(() => z.array(${target}))`
  : `z.lazy(() => ${target})`;
lines.push(`  ${propertyName(property.name)}: ${lazy}.optional(),`);
```

Leave the legacy Zod relation loop unchanged.

- [ ] **Step 4: Run the tests**

Run: `cd packages/ts && bunx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add packages/ts/src/zod.ts packages/ts/src/__tests__/refs.test.ts
git commit -m "feat(zod): generate relationship properties from refs"
```

---

### Task 6: Emit single-column refs from introspection

**Files:**
- Modify: `packages/introspect/src/relations.ts`
- Modify: `packages/introspect/src/index.ts`
- Modify: `packages/introspect/src/render.ts`
- Modify: `packages/introspect/src/postgres.ts:580-660,689-732`
- Modify: `packages/introspect/src/sqlite.ts:220-260`
- Modify: `packages/introspect/src/mysql.ts:325-360,470-490`
- Modify: `packages/introspect/src/mssql.ts:290-315,425-445`
- Modify: `packages/introspect/src/build.ts:186-192`
- Test: `packages/introspect/src/__tests__/introspect.test.ts`

**Interfaces:**
- Produces: `buildRef(input: RefInput): Ref` from `relations.ts`, replacing `addBackRelations`.
- Produces: `buildNamespace(name, entities, enums, refs = [])`.
- Consumes: Nothing from earlier tasks.

- [ ] **Step 1: Update the Postgres expectation to make it fail**

In the Postgres reconstruction test, replace:

```ts
expect(source).toContain(
  "user_id: integer! @fk(> users.id, onDelete: cascade)"
);
expect(source).toContain("posts: posts[]");
```

with:

```ts
expect(source).toContain("user_id: integer!");
expect(source).toContain(
  "ref posts.user_id > users.id [onDelete: cascade, map: posts_user_fk]"
);
```

Leave the composite `@fk` expectation alone; Task 7 handles it.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/parse && bun run build && cd packages/introspect && bunx vitest run src/__tests__/introspect.test.ts`
Expected: FAIL on the missing ref and the still-present `@fk`/back-relation.

- [ ] **Step 3: Add the ref builder**

Replace the contents of `relations.ts` with:

```ts
import type { AttributeParamKind, Ref } from "@yeti-org/parse";

export interface RefInput {
  sourceTable: string;
  sourceColumns: string[];
  targetNamespace?: string;
  targetTable: string;
  targetColumns: string[];
  options?: string[];
}

export function buildRef(input: RefInput): Ref {
  const params = input.options ?? [];
  return {
    operator: ">",
    left: { table: input.sourceTable, columns: input.sourceColumns },
    right: {
      namespace: input.targetNamespace,
      table: input.targetTable,
      columns: input.targetColumns,
    },
    attributes:
      params.length > 0
        ? [
            {
              name: "ref",
              params,
              paramKinds: params.map(() => "keyValue" as AttributeParamKind),
            },
          ]
        : undefined,
  };
}
```

Update `packages/introspect/src/index.ts` to export `buildRef` and `RefInput` instead of `addBackRelations` and `ForeignKeyRelation`.

- [ ] **Step 4: Render refs**

In `render.ts`, add `ref` to `KEYWORDS`, import `Ref` and `RefEndpoint`, and render refs after entities/views:

```ts
for (const ref of namespace.refs ?? []) {
  lines.push(renderRef(ref), "");
}
```

`renderRef` emits `ref <left> <op> <right>[settings]` with no colon when the name is absent. Quote `map:`/`name:` values; leave `onDelete:`/`onUpdate:` as written.

- [ ] **Step 5: Emit refs in Postgres**

- Keep the existing `foreignKeysByTable` shape but add `constraintName` to each entry.
- In the per-schema loop, build `refs: Ref[]` from `foreignKeysBySchema`: parse the target with `parseReferenceTarget`, and call `buildRef` with `sourceColumns: [column]`, `targetColumns: [target.column]`, `targetNamespace` only when it differs from `schemaName`, and `options` including `onDelete`/`onUpdate`. Add `map: constraintName` only when `constraintName !== column`.
- Skip refs whose target table is not present in `columnsByTable`.
- Remove the `addBackRelations` call and the `backRelations` loop.
- Push `refs` on the namespace object.

- [ ] **Step 6: Mirror the single-column change in SQLite, MySQL, and SQL Server**

For each dialect:

- Stop adding the inline `@fk` attribute in the single-column branch.
- Build a ref with `buildRef` from the same `column`/`table`/`to`/`reference`/`options` data.
- Skip dangling targets using the dialect's table index.
- Remove the `backRelations` collection and `addBackRelations` call.
- Add `refs` to the namespace (extend `buildNamespace` or the inline object).

- [ ] **Step 7: Run the introspection tests**

Run: `cd packages/introspect && bunx vitest run src/__tests__/introspect.test.ts`
Expected: Postgres and the other single-column expectations pass; composite expectations may still pass because Task 7 has not changed them.

- [ ] **Step 8: Commit**

```bash
git add packages/introspect/src/relations.ts packages/introspect/src/render.ts packages/introspect/src/build.ts packages/introspect/src/postgres.ts packages/introspect/src/sqlite.ts packages/introspect/src/mysql.ts packages/introspect/src/mssql.ts packages/introspect/src/__tests__/introspect.test.ts
git commit -m "feat(introspect): emit single-column refs"
```

---

### Task 7: Emit composite refs from introspection

**Files:**
- Modify: `packages/introspect/src/postgres.ts:454-500`
- Modify: `packages/introspect/src/sqlite.ts:175-215`
- Modify: `packages/introspect/src/mysql.ts:325-365`
- Modify: `packages/introspect/src/mssql.ts:290-325`
- Test: `packages/introspect/src/__tests__/introspect.test.ts`

**Interfaces:**
- Consumes: Task 6's `buildRef` and renderer.
- Produces: composite foreign keys emitted as refs with tuple endpoints.

- [ ] **Step 1: Update the composite expectation**

Replace the composite `@fk` assertion with:

```ts
expect(source).toContain(
  "ref order_items.(order_id, region) > orders.(id, region) [onDelete: cascade, map: order_items_order_fk]"
);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/introspect && bunx vitest run src/__tests__/introspect.test.ts`
Expected: FAIL on the composite ref.

- [ ] **Step 3: Build composite refs instead of body attributes**

In each dialect's composite branch, replace the `Attribute` with a `Ref`. The existing composite option list currently ends with `name: <constraint>`; change that entry to `map: <constraint>` so the ref renders the constraint name:

```ts
buildRef({
  sourceTable: first.table_name,
  sourceColumns: localColumns,
  targetNamespace:
    first.foreign_table_schema === first.table_schema
      ? undefined
      : first.foreign_table_schema,
  targetTable: first.foreign_table_name,
  targetColumns,
  options: [...options, `map: ${first.constraint_name}`],
});
```

For SQLite use its `table`/`to`/primary-key fallback data. Remove the composite `bodyAttributes` path and any composite back-relation entries.

- [ ] **Step 4: Run the introspection tests**

Run: `cd packages/introspect && bunx vitest run src/__tests__/introspect.test.ts`
Expected: all dialect fixtures pass and the parsed source round-trips with no errors.

- [ ] **Step 5: Commit**

```bash
git add packages/introspect/src/postgres.ts packages/introspect/src/sqlite.ts packages/introspect/src/mysql.ts packages/introspect/src/mssql.ts packages/introspect/src/__tests__/introspect.test.ts
git commit -m "feat(introspect): emit composite refs"
```

---

### Task 8: Document refs and add LSP deprecation hints

**Files:**
- Modify: `docs/language.md` (`## Relationships`, `## Top-level refs`, `## Relation fields`, `## Many-to-many relations`)
- Modify: `docs/typescript.md` (`## Relations`)
- Modify: `docs/roadmap.md` (Phase 3.5 status)
- Modify: `packages/lsp/src/completion.ts`
- Test: `packages/lsp/src/__tests__/lsp.test.ts`

**Interfaces:**
- Produces: completion item `fk` carries `CompletionItemTag.Deprecated`.
- Produces: documentation stating refs are the recommended relationship syntax.

- [ ] **Step 1: Update the language docs**

In `docs/language.md`:

- Show the unnamed form first.
- Document `as:` and `inverse:` with the author/editor example.
- Document the inference table and the ambiguity rule: an explicit override is required, no numeric suffixes.
- State that relationship properties are always optional and independent of FK nullability.
- Replace the “DDL-only” sentence with “refs generate TypeScript/Zod relationship properties”.
- Mark inline `@fk`, composite body `@fk`, `@relation`, and entity-typed relation fields as deprecated, with a note that `through:` has no ref equivalent yet.

- [ ] **Step 2: Update the TypeScript docs**

In `docs/typescript.md` `## Relations`, show a ref producing `author?: Users` and `posts?: Posts[]`, keep the legacy field example labeled deprecated, and note the Zod `relations: true` behavior.

- [ ] **Step 3: Update the roadmap**

In `docs/roadmap.md` Phase 3.5, record that refs now drive TypeScript/Zod properties and introspection emits refs, with grouped refs, migration, and consumer migration still pending.

- [ ] **Step 4: Add the LSP deprecation tag**

In `completion.ts`, import `CompletionItemTag`, add a `deprecated` flag to the local `add` helper, and mark the `fk` attribute deprecated. Do not tag `relation` yet (its `through:` form has no replacement).

- [ ] **Step 5: Add the LSP test**

```ts
import { CompletionItemTag } from "vscode-languageserver/node";

it("marks inline @fk completions deprecated", () => {
  const items = getCompletions("@", 0, 1);
  expect(items.find((item) => item.label === "fk")?.tags).toContain(
    CompletionItemTag.Deprecated
  );
});
```

- [ ] **Step 6: Run the LSP tests**

Run: `cd packages/parse && bun run build && cd packages/lsp && bunx vitest run`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add docs/language.md docs/typescript.md docs/roadmap.md packages/lsp/src/completion.ts packages/lsp/src/__tests__/lsp.test.ts
git commit -m "docs: recommend refs and deprecate legacy relationship syntax"
```

---

### Task 9: Report resolver errors from `yeti types`

**Files:**
- Modify: `packages/cli/src/commands/types.ts:1-62`

**Interfaces:**
- Consumes: Task 3's `resolveRelationships`.
- Produces: `yeti types` fails on `VALIDATE.RELATION_*` and `VALIDATE.SELF_REF_INVERSE_MISSING` diagnostics.

- [ ] **Step 1: Add the resolver diagnostics**

Import `resolveRelationships` from `@yeti-org/parse` and, before `collectDiagnostics`, filter resolver errors to the relationship-naming codes:

```ts
const relationDiagnostics = resolveRelationships(applied.ast).errors.filter(
  (error) =>
    error.code?.startsWith("VALIDATE.RELATION_") ||
    error.code === "VALIDATE.SELF_REF_INVERSE_MISSING"
);
```

Pass `[...applied.diagnostics, ...relationDiagnostics]` as the extra diagnostics to `collectDiagnostics`. Do not duplicate endpoint errors that validation already reports.

- [ ] **Step 2: Verify types and tests**

Run:

```bash
cd packages/parse && bun run build
cd packages/cli && bun run check-types
```

Expected: no type errors.

- [ ] **Step 3: Commit**

```bash
git add packages/cli/src/commands/types.ts
git commit -m "feat(cli): report relationship naming errors from types"
```

---

### Task 10: Full verification

- [ ] **Step 1: Build everything**

Run: `bun run build`
Expected: all packages build.

- [ ] **Step 2: Run the full test suite**

Run: `bun run test`
Expected: all tests pass.

- [ ] **Step 3: Check formatting and types**

Run:

```bash
bunx prettier --check "packages/parse/src/**/*.ts" "packages/ts/src/**/*.ts" "packages/introspect/src/**/*.ts" "packages/lsp/src/**/*.ts"
```

Expected: no formatting changes needed. If Prettier reports files, run `bunx prettier --write` on those files only.

- [ ] **Step 4: Verify the end-to-end example**

Create a scratch `.yeti` file outside the repo (use the `mktemp` directory under `/private/var/folders/.../T/opencode`) containing:

```yeti
namespace blog:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id
```

Run `bun packages/cli/dist/index.js types <scratch>` and `bun packages/cli/dist/index.js generate <scratch>`. Confirm the types output has `author?: Users;` and `posts?: Posts[];`, and the SQL still contains the foreign key.

- [ ] **Step 5: Commit any final fixes**

```bash
git add -A
git commit -m "test: verify refs relationship generation"
```

If there are no changes, skip the commit.
