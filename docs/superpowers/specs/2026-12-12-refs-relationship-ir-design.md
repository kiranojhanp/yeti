# Refs as the Relationship Source — Design

**Date:** 2026-12-12
**Status:** Approved for M1 implementation

## Intent

Make top-level `ref` declarations the recommended way to declare a relationship,
and make one resolved relationship model the source of truth for database
constraints and generated TypeScript/Zod relationship properties.

Today `ref` is DDL-only: `expandRefs` rewrites it into `@fk` attributes, while
`generateTypes`/`generateZod` read `analyzeRelations`, which only understands
entity-typed fields. A `ref` therefore produces a constraint but no `author` /
`posts` properties.

The long-term goal is one public relationship syntax, one canonical
representation, and multiple consumers. M1 starts that migration without
removing or rewriting legacy syntax.

## Goals (M1)

- Parse unnamed refs: `ref posts.author_id > users.id`.
- Support `as:` and `inverse:` bracket settings.
- Infer forward and inverse relationship properties.
- Preserve existing TypeScript and Zod output for schemas without refs.
- Emit top-level refs from introspection instead of back-relation fields.
- Deprecate legacy relationship syntax through documentation and LSP hints only.
- Keep SQL generation on `expandRefs` for now.
- Do not mutate the AST or introduce synthetic relationship fields.

## Non-goals (M1)

- Removing legacy syntax.
- Validator deprecation warnings.
- Grouped `refs:` blocks and multiline settings.
- `yeti migrate refs`.
- Migrating validation, diffing, SQL generators, or diagrams onto the resolver.
- Formatting that rewrites legacy syntax.
- Logical-only relations with no database foreign key.

## Approaches Considered

**A. Materialize refs into synthetic entity-typed fields.** Smallest change,
reuses `analyzeRelations`, but mutates/synthesizes the AST, needs hidden fields
for formatter round-trip, and keeps the model we want to leave. Rejected.

**B. One relationship resolver consumed by TS/Zod now.** Add
`resolveRelationships(ast)` in `packages/parse`, merge ref-origin edges with
`analyzeRelations` field-origin edges, and have TS/Zod append ref properties
while leaving the legacy loop untouched. No AST mutation, parity first, and the
resolver becomes the canonical IR as consumers migrate. **Chosen.**

**C. Full IR refactor now.** Lower everything into `Relationship[]` and move all
consumers at once. Cleanest end state, largest blast radius, delays parity.
Rejected for M1.

## Public Syntax

```yeti
ref posts.author_id > users.id
ref PostAuthor: posts.author_id > users.id
ref posts.author_id > users.id [as: author, inverse: authored_posts]
ref posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']
```

- The `ref` name is optional; it remains a diagnostic label only.
- `as:` names the property on the foreign-key-owning entity.
- `inverse:` names the property on the referenced entity.
- `onDelete:`, `onUpdate:`, `map:`, and `name:` keep their current meaning.
- Operators, composite endpoints, and namespace-qualified endpoints are
  unchanged.
- Unnamed brace blocks (`ref { ... }`) remain legal; the formatter already
  renders them as the short form.

## Canonical Model

New file `packages/parse/src/relationships.ts`:

```ts
type RelationshipOrigin = "ref" | "relation-field";

interface RelationshipEndpoint {
  namespace: string;
  entity: string;
  columns: string[];
}

interface RelationshipProperty {
  namespace: string;
  entity: string;
  name: string;
  targetNamespace: string;
  targetEntity: string;
  array: boolean;
  origin: RelationshipOrigin;
}

interface Relationship {
  source: RelationshipEndpoint; // foreign-key side
  target: RelationshipEndpoint; // referenced side
  properties: RelationshipProperty[];
  origin: RelationshipOrigin;
  name?: string;
  onDelete?: string;
  onUpdate?: string;
  map?: string;
  loc?: Location;
}

function resolveRelationships(ast: Namespace[]): {
  relationships: Relationship[];
  errors: YetiError[];
};
```

- Ref-origin edges carry forward and inverse properties.
- Field-origin edges wrap `analyzeRelations` with one property each, preserving
  today's names, optionality, and cardinality.
- The resolver never clones or mutates the AST.
- `properties.array` is the only cardinality signal in M1. Property optionality
  is always true in generated code and is deliberately not stored: a nullable or
  non-null foreign key does not change it.

## Resolution Rules

The foreign-key side is the left endpoint for `>`, the right endpoint for `<`
and `-`, and absent for `<>` (join table).

**Forward name (FK-owning entity)**

1. `as:` when present.
2. One column: strip a trailing `_id` (`author_id` → `author`); if nothing
   remains, use the singular target entity name.
3. Composite columns: singular target entity name (`orders` → `order`).

**Inverse name (referenced entity)**

1. `inverse:` when present.
2. One-to-one (`-`): singular source entity name (`profiles` → `profile`).
3. Otherwise: source entity name as written (`posts` stays `posts`). No
   pluralization is attempted.
4. Self-reference: no inverse is inferred; `inverse:` is required to emit one.
   Without it the resolver emits only the forward property and a warning.

**Many-to-many (`<>`)**

- Forward property on the left: `as:` or the right entity name, array.
- Inverse property on the right: `inverse:` or the left entity name, array.

**Ambiguity**

- No numeric suffixes for property names.
- A derived name that collides with a scalar field, a field-origin relation
  property, or another ref property is an error. The diagnostic names the ref
  and asks for `as:` or `inverse:`.
- A missing self-ref inverse is a warning, not an error.
- Invalid property names (not identifiers) are errors.

**Examples**

| Declaration | Forward | Inverse |
| --- | --- | --- |
| `posts.author_id > users.id` | `Post.author: Users` | `Users.posts: Posts[]` |
| `posts.author_id > users.id [as: writer]` | `Post.writer` | `Users.posts` |
| `posts.editor_id > users.id [inverse: edited_posts]` | `Post.editor` | `Users.edited_posts` |
| `users.id - profiles.user_id` | `Profile.user` | `Users.profile` |
| `posts.id <> tags.id` | `Post.tags: Tags[]` | `Tag.posts: Posts[]` |
| `employees.manager_id > employees.id [as: manager, inverse: reports]` | `Employees.manager` | `Employees.reports` |
| `order_items.(order_id, region) > orders.(id, region)` | `OrderItems.order: Orders` | `Orders.order_items: OrderItems[]` |

Interface names follow existing `buildTypeNames` behavior; the resolver returns
logical namespace/entity keys, not generated type names.

## Diagnostics

Reuse the existing `VALIDATE.UNKNOWN_REF_*`, `VALIDATE.REF_COLUMN_COUNT_MISMATCH`,
and `VALIDATE.REF_TYPE_MISMATCH` codes by sharing endpoint resolution with
`expandRefs`.

New codes:

- `VALIDATE.RELATION_PROPERTY_COLLISION` — derived property name already used.
- `VALIDATE.RELATION_NAME_REQUIRED` — no name can be derived.
- `VALIDATE.INVALID_RELATION_PROPERTY_NAME` — `as:`/`inverse:` is not an identifier.
- `VALIDATE.SELF_REF_INVERSE_MISSING` — warning; self-ref has no `inverse:`.

## Parsing

`ref` currently consumes the first identifier as an optional name, so
`ref posts.author_id > users.id` fails. Gate the optional name on the second
token:

- `ref <Ident> .` → unnamed endpoint.
- `ref <Ident> :` or `ref <Ident> {` → named ref.
- `ref {` → unnamed block.

`as:`/`inverse:` already parse as generic bracket parameters; the resolver reads
them with `splitAttributeParams`.

## TypeScript and Zod

- Keep the existing field-relation loop exactly as is.
- Append ref-origin properties per entity in ref declaration order.
- TypeScript: `author?: Users`, `posts?: Posts[]`.
- Zod: only with `relations: true`, as
  `author: z.lazy(() => Users).optional()` and
  `posts: z.lazy(() => z.array(Posts)).optional()`.
- `yeti types` reports resolver naming errors; endpoint errors stay with
  validation.

## Introspection

- Emit one unnamed `ref` per introspected foreign key instead of inline `@fk`
  attributes and synthesized back-relation fields.
- `renderSchema` renders refs after entities/views.
- Same-namespace refs omit the namespace on the target; cross-namespace refs
  include it when the target schema is part of the introspection.
- Emit `map:` only when the database constraint name differs from Yeti's
  default.
- Cover single-column and composite foreign keys; keep the existing `@fk`
  fallback for any target the introspection cannot resolve.

## Deprecation

- Documentation marks inline `@fk`, composite body `@fk`, `@relation`, and
  entity-typed relation fields as deprecated in favor of refs.
- LSP marks the `fk` completion deprecated.
- `@relation` stays out of the LSP deprecation list until `through:` has a ref
  equivalent.
- The formatter does not rewrite legacy syntax.

## Parity Gaps Before Removal

1. `@relation(through:)` explicit join entities have no ref equivalent.
2. Logical-only relation fields with no scalar foreign key have no ref equivalent.
3. Ref doc comments are not parsed/rendered, so relation-field JSDoc would be lost.
4. `yeti migrate refs` does not exist yet.
5. Composite-key introspection round-trip needs coverage across all dialects.

These gate removal, not M1.

## Milestones

1. **M1 (this plan):** unnamed refs, resolver, TS/Zod properties, introspection
   refs, docs/LSP deprecation, tests.
2. **M1b:** grouped `refs:` blocks with a round-trip marker; `yeti migrate refs`.
3. **M2:** migrate validation, diff, SQL generators, and diagrams onto the
   resolver; rebuild `expandRefs` as a projection.
4. **M3:** deprecation warnings, then remove legacy syntax after parity,
   introspection round-trip, and migration tooling.

## Explicit Calls

- Grouped refs and the migration command are M1b, not M1.
- `@relation` is documented as legacy but not tagged deprecated in LSP until
  `through:` parity.
- A ref and a legacy relation field that produce the same property are an error
  pointing at `yeti migrate refs`; there is no silent winner.
