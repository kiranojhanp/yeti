# Language roadmap

This is the plan for closing the gaps in [Yeti compared to Prisma, DBML, and
ZenStack](comparison.md). It is ordered so each phase leaves the schema language
usable and testable.

The roadmap is intentionally ambitious. A phase is done only when the feature
works through the whole pipeline:

1. Parser and AST
2. Validator
3. Formatter
4. Every applicable generator
5. TypeScript and Zod output
6. Introspection and diff, where the database can represent it
7. LSP and Monaco completions
8. Docs and a CLI example
9. Tests, including a cross-dialect conformance fixture

## Principles

- Keep existing schemas working. Prefer additive syntax.
- Prefer attributes over new block types unless the feature needs a body.
- DDL first. Application-only metadata should not emit invalid SQL.
- When a dialect cannot represent a feature, emit a diagnostic instead of
  silently dropping it.
- Do not add a feature to the parser without adding it to the formatter and
  validator in the same change.
- Every new keyword or attribute needs a completion entry.

## Phase 0 — Foundations

- [x] Document the comparison and this roadmap.
- [ ] Add a `docs/conformance/` fixture set with one schema per feature.
- [ ] Add a shared `feature-support` matrix used by docs and diagnostics.
- [ ] Decide the deprecation policy for syntax changes before 1.0.

## Phase 1 — Database fidelity

These features are additive and do not require changing the entity/field model.

### 1.1 Enum member mapping and notes (done)

Status: implemented for `@map` and `@note`. Physical values are used by all four
generators, the formatter round-trips member attributes, TypeScript/Zod keep the
logical name, and the diff compares physical values. Database comments on
individual enum values are not emitted because the supported engines do not
provide them.

```yeti
enum role:
  member
  admin @map('ADMIN') @note('Full access')
  editor @map('EDT')
```

- AST: add `Enum.members` with `name`, `map`, `note`, attributes, and location.
  Keep `values` as the logical-name array for compatibility.
- Formatter: render `@map` and `@note` on enum members and preserve comments.
- Generators: use `map ?? name` for PostgreSQL, MySQL, SQLite `CHECK`, and SQL
  Server `CHECK`. Notes stay schema documentation; no supported engine has
  comments on individual enum values.
- TypeScript/Zod: use logical names.
- Diff: compare physical enum values, not logical names.
- Introspection: enum labels come back as logical names; no map is inferred.
- Validation: duplicate logical names, duplicate physical values, and attributes
  not allowed on enum members.

### 1.2 Named constraints and index options (partial)

Status: `name`/`map`, `type`, `sort`, `length`, `clustered`, `where`,
`fulltext`, `language`, per-column sorts, and expression indexes work through
the parser, validator, formatter, all four generators, and PostgreSQL/SQLite
diff. Remaining index work: operator classes, PostgreSQL index reloptions,
full-text A–D weight groups, content-hash `name` semantics, and automatic
foreign-key backing indexes (`@relation(index: ...)`). Introspection names and
dialect-specific diagnostics are still pending.

```yeti
entity posts @index(author_id, created_at, name: 'posts_author_created_idx', type: hash):
  id: serial @pk
  email: varchar(255)! @unique(name: 'users_email_key')
  total: numeric(12, 2)! @check('total >= 0', name: 'total_positive')
```

Start with `name` and `map`. Then add:

- `type`: PostgreSQL `hash`, `gin`, `gist`, `brin`, `spgist`; MySQL index type
  where supported.
- `sort`: `asc`, `desc`, with per-column overrides such as `created_at: desc`.
- `length`: prefix length for MySQL and SQL Server.
- `clustered`: SQL Server.
- `where`: partial index SQL.
- `expression`: expression index SQL.
- `fulltext` / `language`: full-text indexes on PostgreSQL and MySQL.

Each option must be validated per dialect and reported when unsupported. Diff
must use the physical names when dropping or renaming constraints/indexes.

### 1.3 Native type attributes (partial)

Status: dotted `@db.*` names parse, validate, format, and override the generated
type for PostgreSQL, MySQL, and SQL Server. SQLite ignores native types.
Unsupported native types fall back to the logical type. Native type introspection
is still pending.

```yeti
price: decimal(10, 2) @db.Decimal(10, 2)
name: text @db.VarChar(255)
created_at: timestamp @db.Timestamptz(3)
```

- Parser: allow dotted attribute names such as `@db.VarChar`. (done)
- Validator: reject native types on entities and warn when a native type
  overrides `serial` identity. (done)
- Generators: use the native type as the column type. Preserve the logical type
  for TypeScript/Zod and for other dialects. (done)
- Formatter: round-trip dotted attribute names. (done)
- Introspection: optionally emit native types for PostgreSQL and SQL Server.
  (remaining)

### 1.4 Doc comments and multiline notes (done)

Status: `///` doc comments attach to namespaces, entities, enums, enum members,
fields, views, partials, type declarations, and refs. Triple-quoted strings
work for multiline notes. Doc comments feed
LSP hover, TypeScript/Zod JSDoc, and SQL comments on PostgreSQL, MySQL, and SQL
Server. Doc comments on entity attributes remain out of scope.

```yeti
/// Application users.
entity users:
  /// Login email.
  email: varchar(255)! @note('''Shown on the profile page.''')
```

- Parser: support `///` doc comments on namespaces, entities, enums, enum
  members, fields, views, partials, type declarations, and refs. (done)
- AST: add `docComment` to declarations. Keep `#` comments as non-doc comments.
  (done)
- Generators: doc comments become notes/comments where the dialect supports
  them. They never change SQL semantics. (done)
- Formatter: preserve doc comments and triple-quoted notes. (done)
- TypeScript/Zod: emit JSDoc from doc comments and `@note`. (done)
- LSP: hover shows doc comments. (done)

### 1.5 Lifecycle and generated defaults (partial)

Status: `@updated_at`, `@on_create`, and `@on_update` (and camelCase aliases)
parse, validate, and emit JSDoc in TypeScript/Zod. `autoincrement()`,
`dbgenerated()`, `cuid()`, `nanoid()`, `ulid()`, and `uuid()` are recognized;
application-generated values emit no SQL default. Remaining: automatic
`@updated_at` triggers, argumentized generators (`uuid(7, ...)`, `cuid(2)`,
`nanoid(length)`), `env()` defaults, `@default(value, map: ...)`, temporal
aliases, and separate create/update input types.

```yeti
entity users:
  id: uuid! @pk @on_create(uuid())
  created_at: timestamp! @default(now())
  updated_at: timestamp! @updated_at
```

- Add `@on_create`, `@on_update`, `@updated_at`, `cuid()`, `nanoid()`, `ulid()`,
  `uuid()`, `dbgenerated()`, and `env()` as known attributes/functions. (done)
- DDL: `@default(now())` stays a database default. `@on_create`/`@on_update` are
  application metadata; emit them in generated TypeScript or a comment, not in
  DDL. `@updated_at` needs a per-dialect trigger strategy, or a diagnostic saying
  it is application-managed. (metadata done; triggers remaining)
- Validation: reject `@on_create` on list fields, duplicate `@on_update`, and
  generated values on unsupported types. (done)
- Introspection: never invents `@on_create`/`@on_update`; only DB defaults
  survive. (done)

### 1.6 Validation attributes (done)

Status: all listed validators parse, validate target types and parameters, and
chain into Zod before `.nullable()`. Completion covers every validator. Optional
messages are supported. SQL generators emit `CHECK` constraints for validators
the dialect can express. Hover text and branded TypeScript types remain.

```yeti
entity users:
  email: varchar(255)! @email
  password: varchar(100)! @length(8, 100)
  age: integer @gte(0) @lte(120)
  handle: varchar(32)! @regex('^[a-z0-9_]+$')
```

- Add `@length`, `@email`, `@url`, `@uuid`, `@regex`, `@startsWith`, `@endsWith`,
  `@contains`, `@gt`, `@gte`, `@lt`, `@lte`, `@trim`, `@lower`, `@upper`,
  `@date`, `@time`, `@datetime`, and `@phone`. (done)
- Validator: enforce target types (string, number, list) and required params.
  (done)
- Zod: append the matching Zod methods before `.nullable()`. (done)
- TypeScript: no type change, but emit JSDoc and optional branded types later.
  (remaining)
- DDL: emit `CHECK` constraints for length, comparisons, and string-position
  validators on every dialect; emit regex checks on PostgreSQL and MySQL. Keep
  transformations (`@trim`, `@lower`, `@upper`) application-only. (done)
- Extended checks: `@min`/`@max`/`@between`, numeric sign/`@int`/`@multipleOf`,
  `@in`/`@notIn`, string-form and format checks, array size checks, date
  comparisons, cross-field checks, and field-level `@check`. (done)
- LSP/Monaco: completion and hover. (completion done; hover remaining)

## Phase 2 — Reuse and views (done)

Status: partials, type aliases, composite types, and views are implemented across
the parser, formatter, generators, TypeScript/Zod output, validation, LSP, and
introspection. Remaining follow-ups are noted in each section.

### 2.1 Partials and mixins (done)

Status: `partial` declarations and `~name` inclusion parse, expand before
generation, round-trip through the formatter, and report unknown/cyclic/duplicate
partials. Partials can include other partials and fields expand in source order.

```yeti
partial timestamps:
  created_at: timestamp! @default(now())
  updated_at: timestamp! @updatedAt

entity users:
  id: serial @pk
  email: varchar(255)! @unique
  ~timestamps
```

- Parser: a `partial` declaration and `~name` inclusion in entities. (done)
- Validation: no recursive partials, no duplicate fields after expansion, and no
  partials inside partials that cause cycles. (done)
- Generators: expand before generation. The AST can keep both the inclusion and
  the expanded fields, or the project loader can expand. (done via
  `expandPartials`)
- Formatter: preserve `~name` lines. (done)
- Diff/introspection: expanded fields are indistinguishable from written fields.
  (done)

### 2.2 Type aliases and composite types (done)

Status: `type name = ...` aliases resolve into columns before SQL generation and
round-trip through the formatter. `type name:` composite blocks emit PostgreSQL
`CREATE TYPE`, become TypeScript interfaces and Zod objects, and are read back
by PostgreSQL introspection. Other dialects report a generation error for
composites. Alias cycles, duplicate names, and attributes on composite fields
are validation errors.

```yeti
type email = varchar(255)
type address:
  street: text
  city: text
  postal_code: varchar(16)
```

- Type aliases resolve during validation and generation. (done)
- Composite types map to PostgreSQL `CREATE TYPE`; other dialects emit a
  diagnostic. (done)
- TypeScript/Zod: aliases become named types; composite types become objects.
  (done)
- Introspection: PostgreSQL composite types map back; other dialects do not.
  (done for PostgreSQL)

### 2.3 Views (done)

Status: `view` declarations emit `CREATE VIEW` from a raw `sql('...')` body on
all four dialects, render fields for read-only TypeScript/Zod types, and
round-trip through the formatter. Views without SQL represent existing views,
require `@map`, are skipped by `generate`, and are emitted by PostgreSQL
introspection with `@map` plus columns.

```yeti
view active_users:
  sql('''
    SELECT * FROM app.users WHERE active
  ''')
```

- A view is DDL, so it needs a body or a reference to an existing view. (done)
- Prefer explicit `sql('...')` for generated views and a `view name @map('...')`
  form for introspecting existing views. (done)
- Add a dialect capability flag: PostgreSQL, MySQL, SQLite, and SQL Server all
  support views, but the body syntax is the user's responsibility. (done)
- TypeScript/Zod: treat views as read-only entities. (done)

## Phase 3 — Relational model

This is the biggest structural change. It should land after partials and
metadata, because relations need reusable field bundles and doc comments.

### 3.1 Relation fields and back-relations (done)

Status: entity-typed fields are inferred as relations, validated, and rendered as
TypeScript optional properties. Scalar FKs remain the DDL source of truth.
Generators, diff, keys, and validation skip relation fields. Zod emits lazy
relations when requested. Introspection adds array back-relations from foreign
keys. `@relation` is optional and used for metadata or disambiguation.

```yeti
entity posts:
  id: serial @pk
  author_id: integer! @fk(> users.id, onDelete: cascade)
  author: users

entity users:
  id: serial @pk
  posts: posts[]
```

- A field whose type is an entity is a relation field and is not a column.
  Generators skip it; `@relation` is only needed for metadata or
  disambiguation. (done)
- The scalar FK remains the source of truth for DDL. (done)
- Validation: relation names pair both sides, targets exist, and `from` matches a
  field on the current entity. (done)
- TypeScript: relation fields become optional properties. (done)
- Zod: relation fields need `z.lazy()` for cycles; add them only when requested.
  (done via `relations: true`)
- Diff: ignore relation fields. (done)
- Introspection: add back-relations from foreign keys. (done)

### 3.2 Composite foreign keys (done)

Status: entity-level `@fk((local, cols), > table.(target, cols))` parses,
validates column counts/types, and emits composite FKs on PostgreSQL, MySQL, and
SQL Server. SQLite skips the ALTER because it cannot add foreign keys. Diff
compares and recreates composite signatures. PostgreSQL, MySQL, MSSQL, and
SQLite introspection emit composite FK attributes.

```yeti
entity order_items:
  order_id: integer!
  region: varchar!
  @primary_key(order_id, region)
  @fk((order_id, region), > orders.(id, region), onDelete: cascade)
```

- Parser: allow tuple targets after `>`. (done)
- Validation: column count and types must match. (done)
- Generators: emit composite foreign keys. (done)
- Diff: compare composite FK signatures. (done)
- Introspection: PostgreSQL, MySQL, and SQL Server already expose composite FKs.
  (done; SQLite too)

### 3.3 Implicit many-to-many (done)

Status: matching entity arrays synthesize a join entity for SQL and diff. No
attribute is required; `<>` can force the relation when only one side is
declared. The join table has two FK columns, a composite primary key, cascade
actions, and an index on the second key. `map:` renames the table, `through:`
uses an explicit join entity, and self relations use `source_id`/`target_id`.

```yeti
entity posts:
  tags: tags[]

entity tags:
  posts: posts[]
```

- Generate a join table named `posts_tags` unless `@map` or `through` overrides
  it. (done)
- Allow an explicit `through` entity when the join table needs extra columns.
  (done)
- Validation: both sides agree on the relation name and target. (done)
- Diff: create/drop the join table and its indexes. (done)

### 3.4 Relation metadata (done)

Status: relation `map:` names the foreign-key constraint, relation referential
actions override the scalar `@fk` options, named self-relations pair like any
other relation, and TypeScript/Zod expose relation fields.

- Relation `map` for the foreign-key constraint name. (done)
- Referential actions on both sides. (done on the FK side)
- Self-relations with names. (done)
- `@relation` fields in TypeScript/Zod. (done)

### 3.5 Top-level refs (done)

Status: `ref` declarations support short and block forms, optional names,
`as`/`inverse` property overrides, `<`, `>`, `-`, `<>`, logical `~>`/`~<`/`~-`,
composite and namespace-qualified endpoints, bracket and multiline settings,
grouped `refs:` blocks, and `through:` join entities. Refs expand into the same FK
attributes and join entities as field-level declarations for SQL and diffing, and
`resolveRelationships` now drives TypeScript/Zod properties. They are the
recommended relationship syntax; inline `@fk`, `@relation`, and entity-typed
relation fields are deprecated but still supported.

```yeti
ref posts.author_id > users.id
ref posts.editor_id > users.id [as: editor, inverse: edited_posts]
ref UserProfile { users.id - profiles.user_id }
ref PostTags: posts.id <> tags.id
```

- Short and block syntax. (done)
- Optional ref names and `as`/`inverse` inference. (done)
- TypeScript/Zod relationship properties from refs. (done)
- Introspection emits refs instead of back-relation fields. (done)
- One-to-one `-` adds a unique constraint. (done)
- Composite and namespaced endpoints. (done)
- Settings: `map`, `name`, `onDelete`, `onUpdate`. (done)
- Formatter, validation, diff, and generation. (done)
- Grouped `refs:` blocks and multiline ref settings. (done)
- Consumer migration to the relationship resolver: validation, diagrams, and
  the `expandRefs` DDL projection. (done)
- `yeti migrate refs` command for legacy relationship syntax. (done)
- `through:` refs for existing join entities. (done)
- Logical refs (`~>`, `~<`, `~-`) for relations with no foreign key. (done)
- Deprecation warnings for legacy relationship syntax. (done)
- Remove legacy relationship syntax in a major release. (pending)
- Join-table comments for implicit M:N now read `Many-to-many join for …`,
  matching ref-created join tables. (behavior note)

## Phase 4 — Application semantics

These features move Yeti closer to ZenStack and Prisma's PostgreSQL DDL surface.
They are optional for a pure DDL tool, but useful if `yeti types` is meant to
feed an application.

- [ ] Access policies: `@@allow`, `@@deny`, `@@auth`, `auth()`.
- [ ] PostgreSQL RLS: `@@rls`, `policy_select`/`policy_insert`/`policy_update`/
      `policy_delete`/`policy_all`, `role` blocks, and `extension` blocks.
- [ ] General `@@validate` expressions and validation functions, with message
      and error-path support.
- [ ] Computed fields: `@computed`, including parameterized computed fields.
- [ ] Typed JSON: `type` + `@json` + `@@strict`.
- [ ] Procedures and functions: `function`, `procedure`, mutation procedures.
- [ ] Custom attributes: `attribute` declarations with typed params.
- [ ] `@ignore`, `@omit`, `@meta`, and generic key/value metadata.
- [ ] Soft-delete metadata (`@deletedAt`-style plugins).

Each feature needs a clear answer to: does it generate DDL, TypeScript/Zod, or
only metadata? A feature that generates nothing must say so in docs.

## Phase 4.5 — DDL ownership and database fidelity

These are database semantics rather than application features and should land
before another diff/migration pass.

- [ ] `@@control(managed|tolerated|external|observed)` per table, respected by
      diff and introspection.
- [ ] Automatic foreign-key backing indexes with
      `@relation(index: true|false|"name")`.
- [ ] Native enum blocks and enum type mapping (`@@map` on the enum type).
- [ ] Typed/numeric enum member values and storage codecs.
- [ ] Nullable list element shapes (`T?[]` in addition to `T[]?`).
- [ ] Tagged-literal defaults (``sql`...` ``, ``json`...` ``) and JSON/list
      defaults.
- [ ] Index `options` / reloptions.
- [ ] Raw type escape (``Raw(sql`...`)`` or `Unsupported("...")`).
- [ ] Derived enforcement checks (enum membership, list element-not-null,
      value-object shape).
- [ ] Full-text A–D weight groups and per-index language/predicate vocabulary.
- [ ] Cross-space relation targets and per-declaration schema overrides.

## Phase 5 — Documentation and visual metadata

DBML is ahead here. Adopt the parts that improve the schema file:

- [ ] Project block with note, database type, and arbitrary metadata.
- [ ] Table groups with notes, colors, and custom properties.
- [ ] Rich metadata blocks and `@@meta`/`@meta` key/value pairs.
- [ ] Custom property blocks (`Metadata`) with typed values and precedence.
- [ ] Dependency declarations (`dep`) for data pipelines, including inline forms.
- [ ] Example records / fixtures (`Records`) that can emit seed `INSERT`s.
- [ ] Sticky notes, colors, and diagram views.
- [ ] Table and enum aliases.
- [ ] Index notes and ref notes.
- [ ] Enum-qualified defaults (`default: status.active`).

These should not change generated DDL. They feed docs, diagrams, and the
playground.

## Phase 6 — Tooling and conformance

- [ ] Extend the formatter for every new construct.
- [ ] Extend LSP completion, hover, symbols, and formatting.
- [ ] Extend Monaco tokens and completions.
- [ ] Extend the playground with the new examples.
- [ ] Add cross-dialect conformance fixtures under `docs/conformance/`.
- [ ] Add a “what this dialect can represent” diagnostic for every feature.
- [ ] Publish a migration guide for schema authors.
- [ ] Keep the comparison table current.

## Source-audit backlog (2026-12)

Captured from the DBML, Prisma ORM, and ZenStack checkouts. See
[Comparison](comparison.md) for evidence and per-feature status. This is the
input to the next implementation plan; each item still needs the full
parser → AST → validator → formatter → generators → TypeScript/Zod →
introspection/diff → LSP → docs → tests treatment.

### High value

- [ ] **Foreign-key backing indexes.** Create an index for every FK by default,
      with `@relation(index: true|false|"name")` control. Prisma derives one
      automatically; Yeti currently emits only the constraint.
- [ ] **Storage control.** `@@control(managed|tolerated|external|observed)` and
      diff/introspection behavior for externally owned tables.
- [ ] **PostgreSQL RLS and policy DDL.** `@@rls`, `policy_*` blocks, `role`
      blocks in `namespace unbound`, and `extension` blocks.
- [ ] **Typed JSON.** `type` + `@json` + `@@strict`, with nested Zod output.
- [ ] **Named constrained scalar types.** A type-level form such as
      `type Email with String { this String @email }`, carrying validators,
      defaults, and lifecycle metadata.
- [ ] **Full partial/mixin composition.** Let reusable bundles carry indexes,
      checks, and model attributes, with DBML/Prisma-style override semantics.
- [ ] **Advanced module system.** Selective imports, import aliases, `reuse`
      re-export, import-by-kind, and a documented cycle policy.

### Medium value

- [ ] Polymorphism and delegation: `@@base`, `@@discriminator`, `extends`,
      `@@delegate`, `@@delegateMap`.
- [ ] Full-text A–D weight groups and richer per-index language options.
- [ ] Enum type-level mapping, typed/numeric enum values, and storage codecs.
- [ ] Nullable list element shapes: `T?[]`, `T[]?`, `T?[]?`.
- [ ] General `@@validate` expressions and validation functions with message
      and error-path support.
- [ ] `@omit`, `@ignore`, `@meta`, and generic key/value metadata.
- [ ] Tagged-literal defaults (``sql`...` ``, ``json`...` ``) and JSON/list
      defaults.
- [ ] Derived enforcement checks: enum membership, list element-not-null, and
      value-object shape.
- [ ] Index reloptions (`options: { ... }`) and operator classes.
- [ ] Raw type escape (``Raw(sql`...`)`` or `Unsupported("...")`).
- [ ] Cross-space relation targets, per-declaration `@@schema`, and the
      `namespace unbound` sentinel.
- [ ] DBML data/documentation constructs: `Records`, `Metadata`/custom
      properties, optional ref cardinality `?`, table/enum aliases,
      enum-qualified defaults, and index/ref notes.

### Low value or intentional scope

- [ ] Visual/diagram metadata: colors, sticky notes, table groups, diagram views,
      project notes, front matter, and architecture markup.
- [ ] Application-framework features: access policies/auth, computed fields,
      procedures/functions, soft delete, and `@default(auth())`.
- [ ] Declarative `datasource` / `generator` / `plugin` blocks.
- [ ] Oracle export and Snowflake/BigQuery import.
- [ ] Prisma content-hash naming semantics for `name:`.
- [ ] Block comments (`/* ... */`), array dimensions (`int[3][3]`), and an
      implicit `public` schema.

### Suggested next slice (audit-driven)

1. Foreign-key backing indexes and `@relation(index: ...)`.
2. `@@control` plus PostgreSQL RLS/policy/role/extension DDL.
3. Named constrained scalar types and typed JSON.
4. Full partial composition and selective imports.
5. Polymorphism and full-text weights in a later release.

## Suggested first release slice

If the work is split into releases, start with:

1. Enum member mapping and notes. (done)
2. Named constraints and index `name`/`map`.
3. Validation attributes in Zod.
4. Doc comments and multiline notes.
5. Partials.

That gives authors immediate wins without changing the relational model. Then
land relation fields, composite FKs, and implicit many-to-many as the next
release.
