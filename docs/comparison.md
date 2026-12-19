# Yeti compared to Prisma, DBML, and ZenStack

This page compares the **schema language**, not the products around it. It is
based on the source checkouts under `~/dev-2026/open-source/db`:

- `dbml` — `@dbml/parse` 13.1.0, the interpreter tests, exporters, and docs.
- `orm` — Prisma ORM `8.0.0-rc.28`. Prisma 8 PSL is narrower than the legacy
  Prisma 7 schema reader in the same checkout; this page calls out both.
- `zenstack` — the ZModel Langium grammar, standard library, plugin schemas,
  runtime schema, and Zod/OpenAPI consumers.

The short version: Yeti covers the core DDL surface and now outpaces Prisma 8 on
several schema constructs. It is behind on foreign-key indexes, storage control,
PostgreSQL RLS, reusable/constrained types, full partial/mixin composition,
module composition, polymorphism, and application/documentation metadata. See
[Roadmap](roadmap.md) for the audit backlog and phasing.

## At a glance

| Capability                                                       |                 Yeti                  |                             Prisma 8 PSL                              |               DBML               |                   ZenStack                    |
| ---------------------------------------------------------------- | :-----------------------------------: | :-------------------------------------------------------------------: | :------------------------------: | :-------------------------------------------: |
| Back-relations / relation fields                                 |            Yes (inferred)             |                                  Yes                                  |               Yes                |                      Yes                      |
| Implicit many-to-many                                            |      Yes (`ref <>`, `@relation`)      |                      No (explicit junction only)                      |               Yes                |                      Yes                      |
| Composite foreign keys                                           |          Yes (`ref`, `@fk`)           |                                  Yes                                  |               Yes                |                      Yes                      |
| Relation names / FK map                                          |       Yes (`ref`, `@relation`)        |                                  Yes                                  |               Yes                |                      Yes                      |
| Top-level ref declarations                                       |              Yes (`ref`)              |                                  No                                   |           Yes (`Ref`)            |                      No                       |
| Reusable field bundles                                           |         Partial (fields only)         |                      Yes (`model`/`type` mixins)                      |    Yes (`TablePartial`, full)    |                 Yes (`with`)                  |
| Type aliases / composite types                                   |             Yes (`type`)              |                   Yes (aliases; composites as JSON)                   |                No                |  Yes (aliases, primitive types, composites)   |
| Inheritance / polymorphism                                       |                  No                   |                   Yes (`@@base`/`@@discriminator`)                    |                No                |         Yes (`extends`, `@@delegate`)         |
| Views                                                            |             Yes (raw SQL)             |                       No (Prisma 7 reader only)                       |                No                |               Yes (schema-only)               |
| Native types (`@db.*`)                                           |                  Yes                  |                    No (type constructors instead)                     |         Raw type strings         |                      Yes                      |
| Index tuning (type/sort/length/clustered)                        |                  Yes                  | Partial (type, `where`, options; no per-column sort/length/clustered) |             Partial              |                      Yes                      |
| Expression / partial / full-text indexes                         |                  Yes                  |                                  Yes                                  |    Partial (expression only)     |           Partial (full-text only)            |
| Named constraints and checks                                     |                  Yes                  |                     Yes (`name` is a hash prefix)                     |               Yes                |                      Yes                      |
| Field-level checks                                               |                  Yes                  |                                  No                                   |               Yes                |          No (app-level `@@validate`)          |
| Enum member values / mapping / notes                             |                  Yes                  |               Partial (inline values; no member attrs)                |       Partial (notes only)       |   Partial (values, `@map`, attrs; no notes)   |
| Doc comments / multiline notes                                   |                  Yes                  |                                  Yes                                  |               Yes                |                      Yes                      |
| Project / groups / metadata / dependencies / records             |                  No                   |                                  No                                   |               Yes                |          Partial (`@meta`, `@omit`)           |
| Lifecycle defaults (`@updatedAt`, `@onCreate`, `@onUpdate`, IDs) |        Yes (triggers pending)         |            Yes (`@onCreate`/`@onUpdate`; no `@updatedAt`)             |                No                |          Partial (`@updatedAt` only)          |
| Validation attributes                                            |           Yes (Zod + CHECK)           |                                  No                                   |           Checks only            |                      Yes                      |
| Access policies / RLS / auth                                     |                  No                   |                   Partial (PG RLS, policies, roles)                   |                No                |            Yes (application layer)            |
| Computed fields / procedures / custom attributes                 |                  No                   |                 Partial (contributed attributes only)                 |                No                |                      Yes                      |
| `@ignore` / `@omit` / `@sensitive`                               |                  No                   |            Partial (Prisma 8: none; legacy `@ignore` only)            |                No                | Partial (`@ignore`, `@omit`; no `@sensitive`) |
| Multi-file imports                                               | Partial (whole file; cycles rejected) |               Partial (directory discovery, no imports)               |     Yes (full module system)     |             Yes (cycles allowed)              |
| Multi-dialect DDL + introspection + diff                         |   Yes (4 dialects; diff PG/SQLite)    |                                  Yes                                  | Partial (export/import; no diff) |                  Via Prisma                   |

## Additional gaps found in the source audit

These capabilities are not in the original comparison table but are worth
tracking for a schema-language roadmap.

| Capability                                     |               Yeti                |        Prisma 8         |            DBML            |        ZenStack         |
| ---------------------------------------------- | :-------------------------------: | :---------------------: | :------------------------: | :---------------------: |
| FK backing indexes / `@relation(index: ...)`   |                No                 |  Yes (auto + control)   |             No             |           No            |
| Storage control `@@control(...)`               |                No                 |           Yes           |             No             |           No            |
| PostgreSQL RLS policies / roles / extensions   |                No                 |           Yes           |             No             | No (app policies only)  |
| Typed JSON (`@json`, `@@strict`)               |                No                 |           No            |             No             |           Yes           |
| Named constrained scalar types                 | Partial (aliases, no constraints) |   Partial (defaults)    |             No             |           Yes           |
| Full partial/mixin composition                 |       Partial (fields only)       |           Yes           |            Yes             |           Yes           |
| Selective imports / aliases / `reuse`          |       No (whole-file only)        |           No            |            Yes             |   No (simple imports)   |
| Enum type mapping / typed member values        |      Partial (member `@map`)      | Partial (inline values) |    Partial (notes only)    |           Yes           |
| Nullable list elements (`T?[]`)                |       Partial (`T[]?` only)       |           Yes           |             No             |           Yes           |
| Tagged-literal defaults (`sql`, `json`)        |      Partial (`dbgenerated`)      |           Yes           |            Yes             |         Partial         |
| Index reloptions (`options: { ... }`)          |                No                 |           Yes           |             No             |           No            |
| Raw type escape (`Raw`, `Unsupported`)         |      Partial (unknown type)       |       Yes (`Raw`)       |   Yes (raw type string)    | Partial (`Unsupported`) |
| Cross-space relations / per-declaration schema |     Partial (namespaces only)     |           Yes           | Partial (schema-qualified) |  Partial (`@@schema`)   |

## Relational modeling

Yeti is no longer limited to a scalar foreign key. Entity-typed fields are
inferred as relation fields, matching arrays produce implicit join entities, and
`@relation` carries names, back-relations, `through` entities, and referential
actions:

```yeti
entity posts:
  id: serial @pk
  author_id: integer! @fk(> users.id, onDelete: cascade)
  author: users
  tags: tags[]

entity users:
  id: serial @pk
  posts: posts[]

entity tags:
  id: serial @pk
  posts: posts[]
```

Top-level `ref` declarations cover DBML-style relationships, including composite
and namespace-qualified endpoints.

```yeti
ref PostAuthor: posts.author_id > users.id [onDelete: cascade]
ref ProductVariant: order_items.(product_id, sku) > products.(id, sku)
```

Remaining relational gaps:

- Polymorphism / single-table inheritance (`@@base`, `@@discriminator`, delegates).
- Cross-space relation targets such as `space:namespace.Model`.
- Optional relationship cardinality syntax (`>?`, `?>`, `?<>`) — expressible today
  through field nullability, but not at the `ref` level.
- Foreign-key backing indexes: Prisma creates one per FK by default and exposes
  `@relation(index: false | "indexName")`. Yeti emits only the constraint.

## Reuse and abstraction

Yeti can split a schema across files with `use * from './base'` and reuse field
bundles with a `partial` plus `~name`:

```yeti
partial timestamps:
  created_at: timestamp! @default(now())
  updated_at: timestamp! @updated_at

entity users:
  id: serial @pk
  ~timestamps
```

Partials expand before generation, so audit columns (`created_at`, `updated_at`,
`org_id`) are written once. Nested partials are supported; cycles and duplicate
fields are rejected.

`type` declarations cover both aliases and composite types:

```yeti
type email = varchar(255)

type address:
  street: text!
  city: text!
```

Aliases are inlined in SQL and become named TypeScript/Zod types. Composites
emit PostgreSQL `CREATE TYPE` and round-trip through introspection. Aliases do
not yet carry validators, defaults, or lifecycle metadata; ZenStack's
`type Email with String { this String @email }` is the closest reference.

Views carry a raw SQL body, so generated views do not need another DSL:

```yeti
view active_users:
  sql('SELECT id, email FROM app.users WHERE active')
  id: integer!
  email: text!
```

The fields produce read-only TypeScript/Zod types. Views without SQL represent
existing views and use `@map`.

Remaining reuse gaps:

- **Full partial composition.** DBML `TablePartial` can carry indexes, checks,
  table settings, and notes, with local-over-last-partial override semantics.
  Prisma and ZenStack mixins can carry model attributes. Yeti partials are field
  bundles only.
- **Advanced module system.** DBML supports selective imports, import aliases,
  `reuse` re-export, import-by-kind, and circular imports. Yeti only matches
  whole-file `use *` / `import` and reports cycles.
- **Named constrained scalar types.** Reusable validation/defaults at the type
  level rather than repeating attributes on fields.

## Database fidelity

| Feature                     | Yeti           | Prisma 8 PSL                          | DBML                    | ZenStack                            |
| --------------------------- | -------------- | ------------------------------------- | ----------------------- | ----------------------------------- |
| Named indexes / unique / PK | `name` / `map` | `map`, hash-prefixed `name`           | `[name]`                | `map`, `name`                       |
| Index type                  | Yes            | `Hash`, `Gin`, `Gist`, `Brin`, …      | `[type: hash]`          | Prisma options                      |
| Sort / length / clustered   | Yes            | No                                    | Partial                 | Yes                                 |
| Operator classes            | No             | No (SQL Prisma 8)                     | No                      | Yes (`raw()`)                       |
| Partial indexes             | Yes            | ``where: sql`...` ``                  | No                      | No                                  |
| Expression indexes          | Yes            | ``expression: sql`...` ``             | Yes (backticks)         | No                                  |
| Full-text indexes           | Yes            | `@@fullTextIndex` (weights, language) | No                      | `@@fulltext`, `@fullText`, `@fuzzy` |
| Full-text weight groups     | No             | Yes (A–D)                             | No                      | No                                  |
| Index reloptions            | No             | `options: { ... }`                    | No                      | No                                  |
| Named checks                | Yes            | `@@check(expression:, name:, map:)`   | `checks { ... [name] }` | `@@validate` (app-level)            |
| SQL tagged-literal checks   | No             | Yes (``sql`...` ``)                   | Backticks               | Policy expressions                  |
| Native column types         | Yes            | No (`@db.*` removed)                  | Raw type strings        | `@db.*`                             |
| Raw type escape             | Partial        | ``Raw(sql`...`)``                     | Raw type strings        | `Unsupported("...")`                |
| Views                       | Yes            | No (Prisma 7 reader only)             | No                      | Yes (schema-only)                   |
| Composite types             | PostgreSQL     | Value objects in JSON/JSONB           | No                      | Yes                                 |
| Type aliases                | Yes            | `types { Email = String }`            | No                      | `type Email with String`            |
| Constrained scalar types    | No             | Partial (defaults/lifecycle)          | No                      | Yes                                 |
| Enum type mapping           | No             | Partial                               | No                      | Yes (`@@map`)                       |
| Enum member mapping         | `@map`, notes  | Inline values only                    | Notes only              | `@map`, attributes                  |
| FK backing indexes          | No             | Yes (auto + `@relation(index:)`)      | No                      | No                                  |
| Storage control             | No             | `@@control(...)`                      | No                      | No                                  |

Yeti's `@check('total >= 0')` is a plain string, but it supports entity- and
field-level checks and named constraints. Prisma 8 supports
``@@check(expression: sql`total > 0`, name: "total_positive")``; `name:` is a
content-hash prefix, while `map:` is the exact database name. DBML supports
column checks, table checks, named checks, and multiple checks. ZenStack's
checks are application validation instead of DDL checks.

Other database-fidelity gaps:

- **`@@control(managed|tolerated|external|observed)`.** Tells tooling whether a
  table's storage is owned by the schema tool or external. Directly relevant to
  Yeti diff/introspection safety.
- **PostgreSQL RLS, policies, roles, extensions.** `@@rls`,
  `policy_select`/`policy_insert`/`policy_update`/`policy_delete`/`policy_all`,
  `role` blocks (inside `namespace unbound`), and `extension` blocks.
- **Derived enforcement checks.** Prisma emits enum membership, list
  element-not-null, and value-object shape checks on managed tables. Yeti emits
  explicit validation checks only.
- **Nullable list elements.** Prisma supports `T[]`, `T?[]`, `T[]?`, `T?[]?`.
  Yeti supports `T[]` and `T[]?`; element nullability is not expressible.
- **Native enum blocks and enum storage codecs.** Yeti enums become native enum
  types on PostgreSQL, but cannot map the enum type name or use numeric/typed
  member values.
- **Contributed type constructors.** Prisma 8 uses namespaced constructors such
  as `VarChar(32)`, `Numeric(65, 30)`, `pg.enum(Ref)`, and ``Raw(sql`...`)``.
  Yeti has type arguments and `@db.*` but no contributor/type-choice system.
- **Tagged-literal defaults.** ``@default(sql`...`)`` and
  ``@default(json`...`)``, plus list/JSON defaults. Yeti has literals, function
  passthrough, and `dbgenerated(...)`.

## Lifecycle and generated values

Yeti now has `serial`, `autoincrement()`, `@updated_at`, `@on_create(...)`,
`@on_update(...)`, `dbgenerated(...)`, and application generator functions
(`cuid()`, `nanoid()`, `ulid()`, `uuid()`). Remaining gaps:

- Per-dialect triggers for `@updated_at`.
- Argumentized generators (`uuid(7, ...)`, `cuid(2)`, `nanoid(length)`).
- `env(...)` defaults (note: Prisma 8 removed `env` from PSL entirely).
- `@default(value, map: ...)` constraint naming.
- Temporal aliases such as Prisma's `temporal.CreatedAt` / `temporal.UpdatedAt`.

Prisma 8's `@updatedAt` is removed in favor of `@onCreate(now()) @onUpdate(now())`
or a temporal alias. ZenStack in this checkout has `@updatedAt` but no
`@onCreate`/`@onUpdate`; Yeti is ahead there.

## Validation and application semantics

Yeti covers validation attributes, cross-field checks, field/entity `@check`,
Zod generation, and SQL `CHECK` generation.

ZenStack adds a complete application layer beyond that:

- `@@allow`, `@@deny`, `@@validate`, `@@auth`, `auth()`
- `@length`, `@email`, `@regex`, `@url`, `@phone`, `@gt`, `@gte`, `@lt`, `@lte`,
  `@trim`, `@lower`, `@upper`, `@startsWith`, `@endsWith`, `@contains`
- `@computed` fields, including parameterized computed fields
- `@json` typed JSON with `@@strict`
- `function` and `procedure` declarations
- custom `attribute` declarations with typed parameters
- `@@delegate`, `@@delegateMap`, `extends`
- `@omit`, `@meta`, `@ignore`

Prisma 8 in this checkout adds PostgreSQL DDL semantics rather than application
auth: `@@rls`, `policy_*` blocks, `role`, `extension`, `@@control`, `@@base`,
`@@discriminator`, and `@@fullTextIndex` weight groups.

The remaining Yeti gaps split into:

- **Schema quality:** typed JSON, constrained scalar types, general `@@validate`
  expressions with message/path/`this`, validation functions.
- **Codegen metadata:** `@omit`, `@ignore`, generic `@meta` key/value pairs.
- **Application framework:** access policies, computed fields, procedures,
  functions, soft delete. These are optional for a DDL tool.

## Documentation and metadata

Yeti has `#` comments, `///` doc comments, `@note('...')`, and triple-quoted
multiline notes. It still lacks:

- Notes on indexes and table groups. Refs have `///` doc comments, but no
  `@note`.
- Generic key/value metadata (`@meta`, DBML `Metadata` blocks, custom properties).
- DBML `Project`, `TableGroup`, `TablePartial`, `Dep`, `Records`,
  `DiagramView`, colors, sticky notes, and table aliases.
- Example records / fixtures that can generate seed `INSERT`s.

DBML is far ahead on documentation and diagram metadata. Some of it is outside a
DDL tool's scope, but `Records`, `Metadata`, full `TablePartial`, and table/enum
aliases are language features, not just visuals.

## Corrections to earlier comparison assumptions

The first version of this page mixed Prisma 8 PSL with the legacy Prisma 7 schema
reader. The audit corrected these points:

- **Yeti:** expression, partial, and full-text indexes; field-level checks; doc
  comments; multiline notes; and lifecycle attributes are now implemented, so
  earlier “No”/“Partial” rows were stale.
- **Prisma 8:** no views, no implicit many-to-many, no `@db.*`, no per-column
  index sort/length/operator-class/clustered, no field-level `@check`, no
  `@ignore`, no `relationMode`, no `@updatedAt`, and no `dbgenerated`/`env`.
  Those are legacy Prisma 7 (or Prisma 6 Mongo) features.
- **Prisma 8:** `name:` on indexes/checks is a prefix plus content hash; `map:`
  is the exact database name. Enum members have inline values but no member
  attributes.
- **ZenStack:** this checkout has no `@sensitive` attribute and no
  `@onCreate`/`@onUpdate`; it has `@updatedAt`, `@ignore`, and `@omit`.
- **DBML:** checks have no `note` setting. DBML does have enum-member notes.
- **DBML:** multi-file support is a full module system (selective imports,
  aliases, `reuse`, import kinds, circular imports), not merely “Partial”.

## What Yeti already does well

- One schema generates DDL for PostgreSQL, MySQL, SQLite, and SQL Server.
- `yeti pull` introspects all four targets; `yeti diff` handles PostgreSQL and
  SQLite, including SQLite rebuild diagnostics.
- Inferred relation fields, back-relations, implicit many-to-many, composite
  foreign keys, top-level refs, and referential actions.
- Partial/expression/full-text indexes with per-column sort, length, clustered,
  language, and predicates.
- Built-in formatter, LSP, Monaco tokens, and a browser playground.
- Typed attribute params keep `'42'`, `42`, `true`, `null`, and `now()` distinct.
- `@renamed_from` makes renames explicit in diffs.
- A plugin API can transform the AST, add diagnostics, and extend SQL.
- Multi-file imports via `use * from './base'`.

## Intentional scope differences

- Prisma and ZenStack are ORM/application frameworks. Datasource/generator/plugin
  blocks, access policies, computed fields, procedures, and `@ignore`/`@omit`
  are not required for pure DDL.
- Prisma's storage control, RLS, roles, and policies are database DDL, so they
  are closer to Yeti's scope than application auth.
- DBML's colors, table groups, diagram views, and project notes are diagram
  features. Yeti has a diagram preview and SVG export (VS Code preview and
  `@yeti-org/diagram`), but it is not a standalone diagramming tool.
- Yeti should still adopt the parts that improve the schema language itself:
  reusable/constrained types, full partial composition, module composition,
  foreign-key indexes, storage control, native type escapes, richer defaults,
  and doc/metadata controls.

## Evidence

- DBML:
  - `dbml-homepage/docs/docs.md` (tables, indexes, refs, enums, records).
  - `dbml-homepage/docs/syntax/module-system.md` (selective imports, aliases,
    `reuse`, circular imports).
  - `dbml-homepage/docs/syntax/enrichment-visualization.md` (metadata, groups,
    notes, diagram views, custom properties).
  - `dbml-homepage/docs/syntax/data-lineage.md` (deps).
  - `packages/dbml-parse/src/core/global_modules/` (table partials, records,
    metadata, deps, groups).
- Prisma:
  - `packages/1-framework/2-authoring/psl-parser/src/parse.ts`
  - `packages/2-sql-family/2-authoring/contract-psl/src/sql-attribute-specs.ts`
  - `packages/2-sql-family/1-core/contract/src/ir/storage-entry-schemas.ts`
  - `packages/3-targets/postgres/1-target/src/core/authoring.ts`
  - `packages/3-targets/postgres/1-target/src/core/full-text-index-definition.ts`
  - `packages/3-targets/postgres/1-target/test/migrations/full-text-index-planning.test.ts`
- ZenStack:
  - `packages/language/src/zmodel.langium`
  - `packages/language/res/stdlib.zmodel`
  - `packages/language/src/validators/`
  - `packages/plugins/policy/plugin.zmodel`
  - `packages/schema/src/schema.ts`
  - `packages/zod/src/factory.ts`

See [Roadmap](roadmap.md) for the prioritized audit backlog and phased plan.
