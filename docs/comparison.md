# Yeti compared to Prisma, DBML, and ZenStack

This page compares the **schema language**, not the products around it. It is
based on the source checkouts under `~/dev-2026/open-source/db`:

- `dbml` — the new `@dbml/parse` compiler and interpreter tests.
- `orm` — Prisma's PSL parser, contract interpreter, and target packages. Some
  features below are Prisma 8 work in this checkout, not necessarily shipped.
- `zenstack` — the ZModel Langium grammar and standard library.

The short version: Yeti covers the core DDL surface. It is behind on relational
modeling, reusable schema abstractions, database-specific fidelity, and
application/documentation semantics. See [Roadmap](roadmap.md) for the plan to
close the gaps.

## At a glance

| Capability                                                       |         Yeti          |     Prisma (repo)     |         DBML         |           ZenStack            |
| ---------------------------------------------------------------- | :-------------------: | :-------------------: | :------------------: | :---------------------------: |
| Back-relations / relation fields                                 |    Yes (inferred)     |          Yes          |         Yes          |              Yes              |
| Implicit many-to-many                                            | Yes (`@relation(<>)`) |          Yes          |         Yes          |              Yes              |
| Composite foreign keys                                           |      Yes (`@fk`)      |          Yes          |         Yes          |              Yes              |
| Relation names / FK map                                          |   Yes (`@relation`)   |          Yes          |         Yes          |              Yes              |
| Top-level ref declarations                                       |      Yes (`ref`)      |          No           |     Yes (`Ref`)      |              No               |
| Reusable field bundles                                           |    Yes (`partial`)    |     Yes (`mixin`)     | Yes (`TablePartial`) |         Yes (`with`)          |
| Type aliases / composite types                                   |     Yes (`type`)      | Yes (`types`, `type`) |          No          |         Yes (`type`)          |
| Inheritance / polymorphism                                       |          No           |    Yes (`@@base`)     |          No          | Yes (`extends`, `@@delegate`) |
| Views                                                            |      Yes (`sql`)      |          Yes          |          No          |              Yes              |
| Native types (`@db.*`)                                           |        Partial        |          Yes          |       Partial        |              Yes              |
| Index tuning                                                     |        Partial        |          Yes          |       Partial        |              Yes              |
| Expression / partial / full-text indexes                         |          No           |          Yes          |       Partial        |            Partial            |
| Named constraints and checks                                     |        Partial        |          Yes          |         Yes          |              Yes              |
| Field-level checks                                               |          No           |        Partial        |         Yes          |              No               |
| Enum member values / mapping / notes                             |        Partial        |          Yes          |         Yes          |              Yes              |
| Doc comments / multiline notes                                   |          Yes          |          Yes          |         Yes          |              Yes              |
| Project / groups / metadata / dependencies / records             |          No           |          No           |         Yes          |            Partial            |
| Lifecycle defaults (`@updatedAt`, `@onCreate`, `@onUpdate`, IDs) |        Partial        |          Yes          |          No          |              Yes              |
| Validation attributes                                            |     Zod + checks      |          No           |     Checks only      |              Yes              |
| Access policies / RLS / auth                                     |          No           |      Yes (repo)       |          No          |              Yes              |
| Computed fields / procedures / custom attributes                 |          No           |        Partial        |          No          |              Yes              |
| `@ignore` / `@omit` / `@sensitive`                               |          No           |          Yes          |          No          |              Yes              |
| Multi-file imports                                               |          Yes          |        Partial        |       Partial        |              Yes              |
| Multi-dialect DDL + introspection + diff                         |          Yes          |          Yes          |       Partial        |          Via Prisma           |

## Relational modeling

### Yeti

A relationship is a column constraint:

```yeti
entity posts:
  id: serial @pk
  author_id: integer! @fk(> users.id, onDelete: cascade)
```

This is enough to generate a foreign key. It is not a relation model. Yeti cannot
express the other side of the relationship, a relation name, a composite target,
or an implicit join table. Many-to-many works only through an explicit join
entity:

```yeti
entity post_tags @primary_key(post_id, tag_id):
  post_id: integer! @fk(> posts.id)
  tag_id: integer! @fk(> tags.id)
```

That is valid DDL, but it is lower-level than the other languages.

### Prisma and ZenStack

Relations are fields with a scalar side and a relation side:

```prisma
model Post {
  id       Int    @id
  authorId Int
  author   User   @relation(fields: [authorId], references: [id])
}

model User {
  id    Int    @id
  posts Post[]
}
```

They support relation names, self-relations, implicit many-to-many, and composite
foreign keys. Prisma 8 in this checkout also has `@@base` and `@@discriminator`
for polymorphism.

### DBML

Relationships are first-class `Ref` declarations:

```dbml
Ref: posts.author_id > users.id [delete: cascade]
Ref: products.("id", "name") < order_items.("product_id", "product_name")
```

DBML supports composite refs, many-to-many refs, named refs, colors, and notes.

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
emit PostgreSQL `CREATE TYPE` and round-trip through introspection.

Views carry a raw SQL body, so generated views do not need another DSL:

```yeti
view active_users:
  sql('SELECT id, email FROM app.users WHERE active')
  id: integer!
  email: text!
```

The fields produce read-only TypeScript/Zod types. Views without SQL represent
existing views and use `@map`.

- **DBML** has `TablePartial` and `~partial` injection.
- **Prisma 8** has `model mixin`, `type mixin`, and `enum mixin`.
- **ZenStack** has `type ... with`, `model ... with`, and `extends`.

## Database fidelity

Yeti has basic types, type arguments, field/entity indexes, unique constraints,
primary keys, foreign keys, and entity-level checks. The others go further:

| Feature                     | Yeti           | Prisma                           | DBML                    | ZenStack                            |
| --------------------------- | -------------- | -------------------------------- | ----------------------- | ----------------------------------- |
| Named indexes / unique / PK | `name` / `map` | `map`, `name`                    | `[name]`                | `map`, `name`                       |
| Index type                  | Partial        | `Hash`, `Gin`, `Gist`, `Brin`, … | `[type: hash]`          | Prisma options                      |
| Sort / length / clustered   | Partial        | Yes                              | Partial                 | Yes                                 |
| Operator classes            | No             | Yes                              | No                      | Yes (`raw()`)                       |
| Partial indexes             | No             | `where: sql\`...\``              | No                      | No                                  |
| Expression indexes          | No             | `expression: sql\`...\``         | Yes (backticks)         | No                                  |
| Full-text indexes           | No             | `@@fulltext`                     | No                      | `@@fulltext`, `@fullText`, `@fuzzy` |
| Named checks                | Partial        | `@@check(name:, map:)`           | `checks { ... [name] }` | `@@validate` (app-level)            |
| SQL expressions in checks   | No             | `sql\`...\``                     | Backticks               | Policy expressions                  |
| Native column types         | Partial        | `@db.*`                          | Raw type strings        | `@db.*`                             |
| Views                       | Yes            | Yes                              | No                      | Yes                                 |
| Composite types             | PostgreSQL     | Yes                              | No                      | Yes                                 |
| Type aliases                | Yes            | `types { Email = String }`       | No                      | `type Email with String`            |
| Enum member mapping         | `@map`, notes  | `@map`, values                   | `[note]`                | Enum attributes                     |

Yeti's `@check('total >= 0')` is a plain string. Prisma 8 supports
`@@check(expression: sql\`total > 0\`, name: "total_positive")` with a SQL tagged
literal. DBML supports column checks, table checks, named checks, and multiple
checks. ZenStack's checks are application validation instead of DDL checks.

## Lifecycle and generated values

Yeti has `serial` and function passthrough (`@default(now())`). It lacks:

- `@updatedAt`
- `@onCreate(...)` / `@onUpdate(...)`
- `cuid()`, `nanoid()`, `ulid()`, `uuid()` as language-level generators
- `dbgenerated(...)`
- `env(...)`
- `@default(value, map: ...)`

Prisma and ZenStack provide these. For a DDL-only tool, `@updatedAt` needs a
trigger strategy per dialect, and `@onCreate`/`@onUpdate` are application-level.
They are still useful metadata for generated TypeScript and Zod.

## Validation and application semantics

ZenStack adds a complete application layer:

- `@@allow`, `@@deny`, `@@validate`, `@@auth`, `auth()`
- `@length`, `@email`, `@regex`, `@url`, `@phone`, `@gt`, `@gte`, `@lt`, `@lte`,
  `@trim`, `@lower`, `@upper`, `@startsWith`, `@endsWith`, `@contains`
- `@computed` fields
- `@json` typed JSON
- `function` and `procedure` declarations
- custom `attribute` declarations
- `@@delegate`, `@@delegateMap`
- `@omit`, `@meta`

Prisma 8 in this checkout also has `policy_*` blocks, `role` blocks, `@@rls`,
`@onCreate`, `@onUpdate`, `@@check`, `@@base`, and `@@discriminator`.

Yeti now covers validation attributes, relation fields, composite foreign keys,
views, type aliases, and partials. The remaining gaps are access policies,
procedures and functions, delegation, typed JSON, custom attributes, and
metadata/omit controls. Access policies and procedures are a larger step toward
being an application framework.

## Documentation and metadata

Yeti has `#` comments and `@note('...')`. It lacks:

- `///` doc comments attached to declarations.
- Multi-line/triple-quoted notes.
- Notes on enum values, indexes, refs, and checks.
- DBML `Project`, `TableGroup`, `TablePartial`, `Metadata`, `Dep`, `Records`,
  `DiagramView`, colors, sticky notes, and table aliases.

DBML is far ahead on documentation and diagram metadata. Some of it is outside a
DDL tool's scope, but `TablePartial`, `Records`, and richer notes are language
features, not just visuals.

## What Yeti already does well

- One schema generates DDL for PostgreSQL, MySQL, SQLite, and SQL Server.
- `yeti pull` introspects all four targets; `yeti diff` handles PostgreSQL and
  SQLite, including SQLite rebuild diagnostics.
- Built-in formatter, LSP, Monaco tokens, and a browser playground.
- Typed attribute params keep `'42'`, `42`, `true`, `null`, and `now()` distinct.
- `@renamed_from` makes renames explicit in diffs.
- A plugin API can transform the AST, add diagnostics, and extend SQL.
- Multi-file imports via `use * from './base'`.

## Intentional scope differences

- Prisma and ZenStack are ORM/application frameworks. Datasource/generator/plugin
  blocks, access policies, computed fields, procedures, and `@ignore`/`@omit`
  are not required for pure DDL.
- DBML's colors, table groups, diagram views, and project notes are diagram
  features. Yeti is not a diagram tool today.
- Yeti should still adopt the parts that improve the schema language itself:
  relations, reuse, native types, index options, checks, enum metadata,
  validation, and doc comments.

## Evidence

- DBML: `packages/dbml-parse/__tests__/snapshots/interpreter/input/` and the
  `Records` tests under `__tests__/examples/interpreter/record/`.
- Prisma: `packages/1-framework/2-authoring/psl-parser/test/`,
  `packages/2-sql-family/2-authoring/contract-psl/test/`, and
  `packages/3-targets/postgres/1-target/src/core/psl-infer/`.
- ZenStack: `packages/language/src/zmodel.langium`,
  `packages/language/res/stdlib.zmodel`,
  `packages/plugins/policy/plugin.zmodel`, and
  `samples/taskforge/zenstack/schema.zmodel`.

See [Roadmap](roadmap.md) for the phased implementation plan.
