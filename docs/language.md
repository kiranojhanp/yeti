# Language

A Yeti schema is a text file with a `.yeti` extension. It describes namespaces,
entities, fields, enums, and the constraints between them. Yeti reads the file
and produces an AST; generators turn that AST into SQL.

## Contents

- [File structure](#file-structure)
- [Comments](#comments)
- [Namespaces](#namespaces)
- [Entities](#entities)
- [Partials](#partials)
- [Fields](#fields)
- [Types](#types)
- [Type arguments](#type-arguments)
- [Native types](#native-types)
- [Type aliases](#type-aliases)
- [Composite types](#composite-types)
- [Views](#views)
- [Arrays](#arrays)
- [Nullability](#nullability)
- [Defaults](#defaults)
- [Lifecycle attributes](#lifecycle-attributes)
- [Field attributes](#field-attributes)
- [Entity attributes](#entity-attributes)
- [Constraint and index options](#constraint-and-index-options)
- [Validation attributes](#validation-attributes)
- [Physical names](#physical-names)
- [Relationships](#relationships)
- [Top-level refs](#top-level-refs)
- [Relation fields](#relation-fields)
- [Many-to-many relations](#many-to-many-relations)
- [Enums](#enums)
- [Imports](#imports)
- [Quoted identifiers and strings](#quoted-identifiers-and-strings)
- [Validation rules](#validation-rules)
- [Full example](#full-example)

## File structure

A file contains one or more namespaces. Each namespace contains entities and
enums.

```yeti
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique

  enum role:
    member
    admin
```

Yeti is whitespace-insensitive. Indentation and line breaks do not change the
parse. The formatter applies two spaces per level because that is easier to
read:

```bash
yeti format schema.yeti --write
```

## Comments

Normal comments start with `#` and run to the end of the line.

```yeti
# Application tables
namespace app:
  entity users:
    id: serial @pk  # stable identifier
```

The formatter preserves full-line comments and inline comments on namespaces,
entities, enums, enum values, fields, refs, and import lines.

### Doc comments

A line starting with `///` is a doc comment for the next declaration. Doc
comments are available on namespaces, entities, enums, enum members, fields,
views, partials, type declarations, and refs.

```yeti
/// Application users.
entity users:
  /// Login email.
  email: varchar(255)!
```

Doc comments flow into LSP hover and generated TypeScript/Zod JSDoc. Consecutive
`///` lines join with newlines. A blank line starts a new doc block.

### Multiline notes

Use a triple-quoted string for a note that spans lines:

```yeti
email: varchar(255)! @note('''
  Shown on the profile page.
  Used for sign-in.
''')
```

The parser removes the outer delimiters and common indentation. The formatter
preserves the multiline form.

## Namespaces

A namespace groups related entities. Generators use it as a database schema
where the database supports one.

```yeti
namespace app:
  entity users:
    id: serial @pk
```

PostgreSQL, MySQL, and SQL Server emit the namespace as a schema. SQLite has no
schemas, so the generator flattens namespaces and emits the name as a comment.

## Entities

An entity becomes a table. The body contains fields one per line, though line
breaks are optional.

```yeti
entity users:
  id: serial @pk
  email: varchar(255)! @unique
```

Entity-level attributes go between the entity name and the colon:

```yeti
entity post_tags @primary_key(post_id, tag_id):
  post_id: integer!
  tag_id: integer!
```

## Partials

A partial is a reusable bundle of fields. Include it with `~name` inside an
entity. Partials expand before generation, so the resulting table has the fields
in the position where `~name` appears.

```yeti
partial timestamps:
  created_at: timestamp! @default(now())
  updated_at: timestamp! @updated_at

entity users:
  id: serial @pk
  email: varchar(255)! @unique
  ~timestamps
```

Partials can include other partials:

```yeti
partial audited:
  ~timestamps
  created_by: integer
```

The formatter keeps `~name` lines. Validation rejects unknown partials, include
cycles, duplicate partial names, and duplicate fields after expansion. Included
fields are indistinguishable from written fields for SQL, diff, and
introspection.

## Fields

A field has a name, a colon, a type, and optional modifiers:

```yeti
field_name: type
field_name: type!
field_name: type @attribute(...)
```

The order is fixed: type, type arguments, arrays, nullability marker, then
attributes.

```yeti
scores: numeric(10, 2)[]!
```

## Types

Yeti passes type names through to the generator. The dialect decides the final
SQL type and diagnostics warn about names it does not recognize.

| Group    | Type names                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------- |
| Integers | `serial`, `bigserial`, `smallserial`, `integer`, `int`, `bigint`, `smallint`, `int2`, `int4`, `int8` |
| Text     | `varchar`, `string`, `text`, `char`, `bpchar`, `uuid`, `xml`, `inet`, `cidr`, `macaddr`, `tsvector`  |
| Time     | `timestamp`, `datetime`, `timestamptz`, `date`, `time`, `interval`                                   |
| Boolean  | `boolean`, `bool`                                                                                    |
| Numbers  | `float`, `float4`, `float8`, `real`, `double`, `decimal`, `numeric`, `money`                         |
| JSON     | `json`, `jsonb`                                                                                      |
| Binary   | `bytea`, `blob`                                                                                      |
| Other    | `point`, plus any native type your database accepts                                                  |

Unknown types are warnings, not errors, so database-specific types still pass:

```yeti
entity places:
  id: serial @pk
  location: geography
```

Type names are case-insensitive. Generators uppercase unknown names as a
fallback; check the output for your dialect.

## Type arguments

Add arguments in parentheses:

```yeti
name: varchar(255)
total: numeric(12, 2)
```

Arguments may be numbers or identifiers. The generator replaces its default
argument list with the ones you provide.

## Native types

Use a dotted `@db.*` attribute to choose the database's exact type:

```yeti
name: text @db.VarChar(255)
created_at: timestamp @db.Timestamptz(3)
price: decimal(10, 2) @db.Decimal(12, 4)
```

The native type overrides the logical type for the selected dialect. Other
dialects fall back to the logical type. TypeScript and Zod keep using the
logical type.

- Native type attributes are field-only. On an entity they are ignored with a
  warning.
- `@db.*` on a `serial` field overrides the serial identity. Use `bigserial` or
  `smallserial` when you want identity plus a wider integer.
- A native type the dialect does not know is ignored and the logical type is
  used. Check the generated SQL.

Examples by target:

| Dialect    | Examples                                                                                            |
| ---------- | --------------------------------------------------------------------------------------------------- |
| PostgreSQL | `@db.VarChar(255)`, `@db.Text`, `@db.Uuid`, `@db.Timestamptz(3)`, `@db.Decimal(12, 4)`, `@db.JsonB` |
| MySQL      | `@db.VarChar(255)`, `@db.UnsignedInt`, `@db.LongText`, `@db.Json`                                   |
| SQLite     | Native types are ignored; SQLite uses its affinity types                                            |
| SQL Server | `@db.NVarChar(255)`, `@db.NChar(10)`, `@db.DateTime2`, `@db.UniqueIdentifier`                       |

## Type aliases

A `type name = ...` declaration names a field type. Aliases resolve before SQL
generation, so they are inlined into columns and constraints.

```yeti
type email = varchar(255)
type email_list = email[]

entity users:
  id: serial @pk
  email: email!
  backups: email_list
```

TypeScript and Zod keep the alias as a named type:

```ts
export type Email = string;
export type EmailList = Email[];

export interface Users {
  email: Email;
  backups: EmailList | null;
}
```

Aliases can target other aliases, enums, and composite types. Alias cycles are
validation errors. Aliases are case-insensitive.

## Composite types

A `type name:` block declares a composite type. PostgreSQL emits it with
`CREATE TYPE ... AS (...)`; the other dialects report a generation error because
they do not have composite types.

```yeti
type address:
  street: text!
  city: text!
  postal_code: varchar(16)

entity users:
  id: serial @pk
  home: address
```

```sql
CREATE TYPE "app"."address" AS (
  "street" TEXT,
  "city" TEXT,
  "postal_code" VARCHAR(16)
);
```

Composite fields cannot have field attributes (`@pk`, `@default`, `@fk`, and so
on). TypeScript emits an interface and Zod emits an object:

```ts
export interface Address {
  street: string;
  city: string;
  postal_code: string | null;
}
```

Composite types round-trip through PostgreSQL introspection. Other dialects do
not support them.

## Views

A `view` declares a read-only query. Give it a raw `sql('...')` body and the
generator emits `CREATE VIEW`. The body is the user's responsibility; every
dialect supports views but not every `SELECT` is portable.

```yeti
view active_users:
  sql('''
    SELECT id, email FROM app.users WHERE active
  ''')
```

Add fields to describe the view's columns for TypeScript and Zod:

```yeti
view active_users:
  sql('SELECT id, email FROM app.users WHERE active')
  id: integer!
  email: text!
```

The generated types are read-only: TypeScript properties use `readonly` and Zod
objects use `.readonly()`.

A view without a body represents an existing database view. Use `@map` to name
it, or introspect it with `yeti pull`:

```yeti
view active_users @map('active_users_v'):
  id: integer!
  email: text!
```

A view needs a `sql` body or `@map`; an empty `sql('')` is rejected. Views emit
after tables so they can reference them. `@map` overrides the physical view name.

## Arrays

Add `[]` after the type:

```yeti
tags: text[]
scores: numeric(10, 2)[]
```

Arrays are supported by PostgreSQL only. MySQL, SQLite, and SQL Server
generators stop with an error instead of emitting invalid SQL.

## Nullability

Fields are nullable by default. Mark a required field with `!`:

```yeti
email: varchar(255)!
```

Or use the attributes:

```yeti
email: varchar @not_null
nickname: text @null
```

`?` is also accepted for an explicit nullable field:

```yeti
nickname: text?
```

Primary-key fields are treated as non-null in generated SQL and generated
TypeScript even when you omit `!`. Adding both `!` and `@null` is a validation
error (`VALIDATE.CONFLICTING_NULLABILITY`).

## Defaults

Use `@default(...)` with a literal or expression:

```yeti
role: role! @default('member')
active: boolean! @default(true)
attempts: integer! @default(0)
uuid: uuid! @default(uuid())
created_at: timestamp! @default(now())
deleted_at: timestamp @default(null)
```

The parameter kind is preserved in the AST, so quoted and unquoted values stay
different:

| You write          | SQL default                                                                 |
| ------------------ | --------------------------------------------------------------------------- |
| `@default('42')`   | `DEFAULT '42'`                                                              |
| `@default(42)`     | `DEFAULT 42`                                                                |
| `@default('true')` | `DEFAULT 'true'`                                                            |
| `@default(true)`   | `DEFAULT 1` (MySQL, SQLite, SQL Server) or `DEFAULT true` (PostgreSQL)      |
| `@default(null)`   | `DEFAULT NULL`                                                              |
| `@default(now())`  | `DEFAULT CURRENT_TIMESTAMP`, `DEFAULT GETDATE()`, or the dialect equivalent |

`now()` and `uuid()` are translated per dialect. Other function calls are
passed through.

Generated defaults have special handling:

| Default                                  | Behavior                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| `@default(autoincrement())`              | Uses the dialect's serial/identity type on an integer field               |
| `@default(dbgenerated('expr'))`          | Emits `DEFAULT expr` with the expression as raw SQL                       |
| `@default(cuid())`, `nanoid()`, `ulid()` | Application-generated; no SQL default is emitted, and the validator warns |
| `@default(env('NAME'))`                  | Rejected; `env()` is for datasource configuration, not column defaults    |

## Lifecycle attributes

Lifecycle attributes describe values your application writes. They do not change
the generated DDL.

```yeti
entity users:
  id: integer! @pk @default(autoincrement())
  created_at: timestamp! @default(now())
  updated_at: timestamp! @updated_at
  token: uuid! @on_create(uuid())
  seen_at: timestamp @on_update(now())
```

- `@updated_at` requires a `timestamp`, `datetime`, `timestamptz`, `date`, or
  `time` field. Use it at most once per entity.
- `@on_create(expr)` and `@on_update(expr)` require one expression and cannot be
  used on list fields.
- Generated TypeScript and Zod emit a JSDoc note describing the behavior.
- PostgreSQL, MySQL, SQLite, and SQL Server do not get update triggers
  automatically. Treat `@updated_at` and `@on_update` as application-managed.
- Prisma-style aliases `@updatedAt`, `@onCreate`, and `@onUpdate` are accepted.

## Field attributes

| Attribute              | Meaning                      | Example                                |
| ---------------------- | ---------------------------- | -------------------------------------- |
| `@pk`                  | Primary key                  | `id: serial @pk`                       |
| `@unique`              | Unique constraint            | `email: varchar @unique`               |
| `@index`               | Create an index              | `email: varchar @index`                |
| `@default(...)`        | Default value                | `@default(now())`                      |
| `@fk(...)`             | Foreign key                  | `@fk(> users.id, onDelete: cascade)`   |
| `@map('...')`          | Physical column name         | `@map('email_address')`                |
| `@note('...')`         | Documentation note           | `@note('Login email')`                 |
| `@not_null`            | Required field               | `@not_null`                            |
| `@null`                | Explicitly nullable          | `@null`                                |
| `@updated_at`          | App-managed update timestamp | `updated_at: timestamp @updated_at`    |
| `@on_create(expr)`     | App-managed create value     | `token: uuid @on_create(uuid())`       |
| `@on_update(expr)`     | App-managed update value     | `seen_at: timestamp @on_update(now())` |
| `@renamed_from('...')` | Rename hint for diffs        | `@renamed_from('old_email')`           |

## Entity attributes

| Attribute              | Meaning                     | Example                         |
| ---------------------- | --------------------------- | ------------------------------- |
| `@primary_key(cols)`   | Composite primary key       | `@primary_key(post_id, tag_id)` |
| `@unique(cols)`        | Composite unique constraint | `@unique(country, number)`      |
| `@index(cols)`         | Composite index             | `@index(user_id, created_at)`   |
| `@check('...')`        | Check constraint            | `@check('total >= 0')`          |
| `@map('...')`          | Physical table name         | `@map('users_tbl')`             |
| `@note('...')`         | Documentation note          | `@note('Customer invoices')`    |
| `@renamed_from('...')` | Rename hint for diffs       | `@renamed_from('people')`       |

Entity attributes cannot be used on fields, and field attributes cannot be used
on entities. The validator reports `VALIDATE.ENTITY_ATTRIBUTE_ON_FIELD` and
`VALIDATE.FIELD_ATTRIBUTE_ON_ENTITY`.

## Constraint and index options

`@pk`, `@unique`, `@index`, and `@check` accept named options:

```yeti
entity users @primary_key(id, region, name: 'users_pkey') @unique(email, name: 'users_email_key') @index(created_at, name: 'users_created_idx', sort: desc) @check('total >= 0', name: 'users_total_positive'):
  id: integer
  region: varchar
  email: varchar @unique(name: 'users_email_key')
  country: varchar @index(name: 'users_country_idx', type: hash)
  created_at: timestamp
  total: numeric
```

| Option         | Applies to                       | Meaning                                                             |
| -------------- | -------------------------------- | ------------------------------------------------------------------- |
| `name` / `map` | `pk`, `unique`, `index`, `check` | Physical constraint or index name. Use one, not both.               |
| `type`         | `index`                          | Access method: `btree`, `hash`, `gin`, `gist`, `spgist`, or `brin`. |
| `sort`         | `index`                          | Default sort for every column: `asc` or `desc`.                     |
| `length`       | `index`                          | Prefix length for MySQL indexes.                                    |
| `clustered`    | `index`                          | `true` or `false` for SQL Server.                                   |
| `where`        | `index`                          | Partial-index predicate for PostgreSQL, SQLite, or SQL Server.      |
| `fulltext`     | `index`                          | `true` to build a full-text index (PostgreSQL and MySQL).           |
| `language`     | `index`                          | PostgreSQL text-search configuration. Defaults to `english`.        |
| `expression`   | `index`                          | Raw expression index; equivalent to a positional expression.        |

Give a column its own sort with `column: asc` or `column: desc`. A per-column
sort overrides the index-level `sort`:

```yeti
entity articles @index(author_id: desc, published_at: desc, name: 'articles_author_time_idx'):
  id: serial @pk
  author_id: integer
  published_at: timestamp
```

Index a SQL expression by passing a function call, a quoted string, or the
`expression` option. Add `where:` for a partial index and `fulltext: true` for
text search:

```yeti
entity articles @index(lower(title), name: 'articles_title_lower_idx') @index(status, where: 'status is not null', name: 'articles_active_idx') @index(body, fulltext: true, language: 'english', name: 'articles_body_fts_idx'):
  id: serial @pk
  title: varchar(200)
  body: text
  status: varchar(20)
```

PostgreSQL emits `USING GIN (to_tsvector('english', "body"::text))` for a full-text
index. MySQL emits `CREATE FULLTEXT INDEX` and ignores `where:` because it has no
partial indexes. SQLite supports expression and partial indexes but rejects
full-text indexes. SQL Server supports filtered indexes but rejects expression
and full-text indexes.

Inside a single-quoted option value, escape a literal quote with a backslash:

```yeti
entity articles @index(status, where: 'status = \'published\'', name: 'articles_published_idx'):
  id: serial @pk
  status: varchar(20)
```

Expressions and `where:` predicates are emitted verbatim. Use physical column
names inside them when a field has `@map`.

Field-level `@pk`, `@unique`, and `@index` accept the same options, but no
columns. `@check` is an entity attribute today.

## Validation attributes

Validation attributes add Zod constraints and, where the dialect can express them,
database `CHECK` constraints. Transformations such as `@trim` remain
application-only because a `CHECK` cannot change a stored value.

```yeti
entity users:
  email: varchar(255)! @email
  password: varchar(100)! @length(8, 100)
  age: integer @gte(0) @lte(120)
  handle: varchar(32)! @regex('^[a-z0-9_]+$') @lower
  tags: text[] @length(1, 5)
```

| Attribute                                              | Applies to     | Zod output                                    | Database check                              |
| ------------------------------------------------------ | -------------- | --------------------------------------------- | ------------------------------------------- |
| `@length(min, max?)`                                   | String or list | `.min(min)` / `.max(max)`                     | `CHAR_LENGTH`, `LENGTH`, or `CARDINALITY`   |
| `@email`, `@url`, `@uuid`                              | String         | `.email()`, `.url()`, `.uuid()`               | Regex on PostgreSQL/MySQL                   |
| `@date`, `@time`, `@datetime`                          | String         | `.date()`, `.time()`, `.datetime()`           | Column type only                            |
| `@phone`                                               | String         | E.164 regex                                   | Regex on PostgreSQL/MySQL                   |
| `@regex('pattern')`                                    | String         | `.regex(new RegExp(...))`                     | `~` on PostgreSQL, `REGEXP` on MySQL        |
| `@startsWith('x')`, `@endsWith('x')`, `@contains('x')` | String         | `.startsWith`, `.endsWith`, `.includes`       | `POSITION`, `INSTR`, or `CHARINDEX`         |
| `@gt(n)`, `@gte(n)`, `@lt(n)`, `@lte(n)`               | Number         | `.gt`, `.gte`, `.lt`, `.lte`                  | Comparison operator                         |
| `@trim`, `@lower`, `@upper`                            | String         | `.trim()`, `.toLowerCase()`, `.toUpperCase()` | None; transformations stay application-only |

Additional checks:

| Attribute group | Attributes                                                                                                      | SQL check                                      |
| --------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Numeric limits  | `@min`, `@max`, `@between`, `@positive`, `@negative`, `@nonnegative`, `@nonpositive`, `@int`, `@multipleOf`     | Comparison, `BETWEEN`, `FLOOR`, `MOD`          |
| Membership      | `@in(...)`, `@notIn(...)`                                                                                       | `IN (...)`, `NOT IN (...)`                     |
| String form     | `@notBlank`, `@noWhitespace`, `@equals`, `@lowercase`, `@uppercase`                                             | Length/trim, regex, equality, `LOWER`/`UPPER`  |
| String formats  | `@slug`, `@hostname`, `@ipv4`, `@ipv6`, `@base64`, `@hex`, `@semver`, `@json`                                   | Regex on PostgreSQL/MySQL; `@json` is Zod-only |
| Array size      | `@minItems`, `@maxItems`, `@nonEmpty`                                                                           | PostgreSQL `CARDINALITY`; Zod elsewhere        |
| Dates           | `@past`, `@future`, `@pastOrPresent`, `@futureOrPresent`, `@beforeDate`, `@afterDate`                           | Date comparisons                               |
| Cross-field     | `@equalsField`, `@compareField`, `@afterField`, `@beforeField`, `@requiredIf`, `@exactlyOneOf`, `@atLeastOneOf` | Multi-column `CHECK` expressions               |

Field-level checks are also supported:

```yeti
price: decimal(10, 2) @check('price >= 0')
status: text @check("status IN ('draft', 'published')", name: 'users_status_check')
```

`@check` is raw SQL and does not affect Zod.

Each validator accepts an optional message as the last quoted parameter:

```yeti
email: text! @email('Enter a valid email')
```

`@starts_with` and `@ends_with` are aliases. Checks are named
`<table>_<column>_<validator>_check` and appear inside `CREATE TABLE`. SQLite and
SQL Server do not have a native regex operator, so `@email`, `@url`, `@uuid`,
`@phone`, and `@regex` remain Zod-only there. Nullable columns pass their checks
when the value is `NULL`.

## Physical names

Use `@map` to keep a readable schema name while storing a different database
name:

```yeti
entity users @map('users_tbl'):
  id: serial @pk
  email: varchar(255)! @map('email_address')
```

Generators use `users_tbl` and `email_address`; TypeScript output uses `users`
and `email`. Introspection recovers physical names when the database exposes
them.

If you change an `@map` value, the differ treats it as a physical rename. Add
`@renamed_from('<old physical name>')` so it emits a rename instead of a drop
and create. See [Diffing](diffing.md#renames).

## Relationships

> **Deprecated:** prefer a top-level `ref`. Inline `@fk` remains supported for
> compatibility and for schemas that have not migrated yet.

A foreign key points at a table and column:

```yeti
author_id: integer! @fk(> users.id)
```

Use a namespace when the target is in another namespace:

```yeti
author_id: integer! @fk(> auth.users.id)
```

Add referential actions as key/value options:

```yeti
author_id: integer! @fk(> users.id, onDelete: cascade, onUpdate: restrict)
```

Supported actions are `cascade`, `restrict`, `set null`, `set default`, and
`no action` (underscores are accepted too: `set_null`).

If you omit `onDelete`, generators emit `ON DELETE SET NULL`. Write the action
you want explicitly.

## Top-level refs

A `ref` declares a relationship and generates both the database constraint and
the TypeScript/Zod relationship properties. The name is optional:

```yeti
ref posts.author_id > users.id
```

For that declaration Yeti infers `Post.author: Users` and `Users.posts: Posts[]`.

Both short and named forms are supported:

```yeti
ref PostAuthor: posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']

ref UserProfile {
  users.id - profiles.user_id
}
```

| Operator | Meaning      | FK side                         |
| -------- | ------------ | ------------------------------- |
| `>`      | many-to-one  | left                            |
| `<`      | one-to-many  | right                           |
| `-`      | one-to-one   | right, plus a unique constraint |
| `<>`     | many-to-many | generates a join table          |

Composite endpoints use parentheses:

```yeti
ref order_items.(order_id, region) > orders.(id, region)
```

Namespace-qualified endpoints work too:

```yeti
ref PostAuthor: posts.author_id > auth.users.id
```

Settings are written in brackets:

```yeti
ref posts.author_id > users.id [as: author, inverse: authored_posts, onDelete: cascade]
```

- `as:` names the property on the foreign-key-owning entity. Without it, a
  single-column ref strips `_id` (`author_id` becomes `author`) and a composite
  ref uses the singular target entity name (`orders` becomes `order`).
- `inverse:` names the property on the referenced entity. Without it, Yeti uses
  the source entity name (`posts`), singular for one-to-one refs. A
  self-reference needs `inverse:` to emit a back-relation.
- Property names that collide with an existing field or relationship are an
  error. Add `as:` or `inverse:`; Yeti never appends a numeric suffix.
- Relationship properties are always optional, whether or not the foreign key is
  nullable.
- `map:` names the FK constraint and `name:` is an alias for it. `onDelete:` and
  `onUpdate:` set referential actions. These settings do not affect property
  names.
- A `<>` ref uses `map:` for the join-table name. Without it, the join table is
  named after the two entities, e.g. `posts_tags`.
- `through:` names an existing join entity for a `<>` ref. The entity must exist
  and define foreign keys to both sides; Yeti does not create a join table.

When two refs point at the same entity, give them distinct inverse names:

```yeti
ref posts.author_id > users.id [inverse: authored_posts]
ref posts.editor_id > users.id [inverse: edited_posts]
```

Refs can be grouped under `refs:`:

```yeti
refs:
  posts.author_id > users.id
  comments.post_id > posts.id
```

Each grouped line uses the same syntax without the `ref` keyword. The formatter
preserves grouping.

Settings can also be written as an indented block:

```yeti
ref posts.author_id > users.id:
  onDelete: cascade
  map: 'posts_author_fk'
```

Both forms are equivalent; the formatter preserves whichever you wrote.

Self-references also benefit from explicit names:

```yeti
ref employees.manager_id > employees.id [as: manager, inverse: reports]
```

Top-level refs generate DDL, diff changes, and TypeScript/Zod relationship
properties. They are the recommended relationship syntax. `yeti validate`
warns when a schema still uses inline `@fk`, composite body `@fk`, `@relation`,
or entity-typed relation fields.

### Logical refs

Use a logical ref when the relationship has no database foreign key. The left
endpoint is `entity.property`; the right endpoint is an entity. The inverse is
emitted only when `inverse:` is set.

```yeti
ref posts.author ~> users [inverse: posts]
ref users.posts ~< posts
ref users.account ~- profiles [inverse: user]
```

| Operator | Meaning     | Property shape             |
| -------- | ----------- | -------------------------- |
| `~>`     | many-to-one | forward scalar             |
| `~<`     | one-to-many | forward array              |
| `~-`     | one-to-one  | forward and inverse scalar |

Logical refs generate TypeScript/Zod properties but no SQL constraints or join
tables. Use `yeti migrate refs` to convert entity-typed relation fields that have
no backing foreign key.

Run `yeti migrate refs <file>` to convert inline `@fk`, composite body `@fk`, and
entity-typed relation fields in an existing schema. The command reports
declarations it cannot migrate without guessing, such as unsupported or
conflicting `through:` shapes, malformed targets, and property-name collisions.

## Relation fields

> **Deprecated:** prefer a top-level `ref`. Entity-typed relation fields remain
> supported for compatibility, but they duplicate relationship information and
> cannot declare the constraint themselves.

A field whose type is an entity is a relation field. It is not a column; the
scalar foreign key stays in the schema and is still the source of truth for DDL.

```yeti
entity users:
  id: serial @pk
  posts: posts[]

entity posts:
  id: serial @pk
  author_id: integer! @fk(> users.id, onDelete: cascade)
  author: users
```

That is all you need. Yeti infers:

- `author: users` is a many-to-one relation.
- `posts: posts[]` is the one-to-many back-relation.
- Two entity arrays that point at each other are many-to-many.

`@relation` is optional. Use it when you need metadata or disambiguation:

> **Deprecated:** prefer a top-level `ref` with `as:`/`inverse:`. `@relation`
> remains supported for compatibility. A `through:` relation also has a ref
> equivalent: `[through: post_tags]` on a `<>` ref.

```yeti
author: users @relation('PostAuthor', >, from: author_id, references: id, map: 'posts_author_fk', onDelete: restrict)
posts: posts[] @relation('PostAuthor', <)
```

- The `<`, `>`, and `<>` operators mirror DBML cardinality: `<` is
  one-to-many, `>` is many-to-one, and `<>` is many-to-many. They are optional
  when the field shape is unambiguous.
- `from` names the foreign-key field on the current entity.
- `references` names the target field.
- `map:` sets the physical foreign-key constraint name.
- `onDelete:` and `onUpdate:` on a relation override the scalar `@fk` actions.
- `@relation('Name')` pairs both sides. A named relation without a matching
  back-relation is a warning.
- Relation fields are skipped by SQL generators, diffing, and index/column
  checks. TypeScript emits them as optional properties (`author?: Users`); Zod
  emits lazy optional properties only when `relations: true` is passed to
  `generateZod`.

A relation field cannot also use column attributes such as `@pk`, `@unique`,
`@default`, `@fk`, or validation attributes. The scalar FK remains separate.

### Composite foreign keys

> **Deprecated:** prefer `ref order_items.(order_id, region) > orders.(id, region)`.
> A composite body `@fk` remains supported for compatibility.

Write a composite `@fk` on its own line inside the entity:

```yeti
entity orders:
  id: integer!
  region: varchar!
  @primary_key(id, region)

entity order_items:
  order_id: integer!
  region: varchar!
  @primary_key(order_id, region)
  @fk((order_id, region), > orders.(id, region), onDelete: cascade)
```

The first tuple names the local columns. The reference after `>` names the target
table and its columns. You can qualify the target namespace:
`> auth.orders.(id, region)`. If the local tuple is omitted, the target column
names are used:

```yeti
@fk(> orders.(id, region))
```

`name:` or `map:` sets the physical constraint name. The validator checks that
both tuples have the same length, that every column exists, and that the paired
columns have compatible types. SQLite cannot add foreign keys with `ALTER TABLE`,
so composite FK DDL is skipped there.

## Many-to-many relations

> **Deprecated:** prefer `ref posts.id <> tags.id`. Entity-array pairs remain
> supported for compatibility.

Two entity arrays that point at each other are a many-to-many relation:

```yeti
entity posts:
  id: serial @pk
  tags: tags[]

entity tags:
  id: serial @pk
  posts: posts[]
```

Yeti generates one join table named `posts_tags` with `posts_id` and `tags_id`
columns, a composite primary key, cascade foreign keys, and an index on the
second key. No attribute is required.

Use the `<>` operator to force many-to-many when only one side is declared or
to disambiguate multiple relations:

```yeti
tags: tags[] @relation('PostTags', <>)
```

Use `map:` to rename the join table:

```yeti
tags: tags[] @relation(map: 'post_tag_links')
```

Use `through:` when the join table needs extra columns. The entity is generated
normally and must exist:

```yeti
entity posts:
  tags: tags[] @relation(through: post_tags)

entity post_tags:
  post_id: integer! @fk(> posts.id)
  tag_id: integer! @fk(> tags.id)
  @primary_key(post_id, tag_id)
```

A top-level ref can name the same join entity instead:

```yeti
ref posts.id <> tags.id [through: post_tags]
```

The join entity must exist and define foreign keys to both sides; Yeti does not
create a join table for a `through:` ref. `yeti migrate refs` converts supported
`@relation(through: ...)` many-to-many relations to this form.

Self relations use `source_id` and `target_id` columns. Implicit many-to-many
needs a single-column primary key on both entities. Relation fields are still
skipped by DDL, and TypeScript/Zod expose them as array properties.

## Enums

An enum lists values. Reference it by name from a field:

```yeti
namespace app:
  entity users:
    id: serial @pk
    role: role! @default('member')

  enum role:
    member
    editor
    admin
```

Generators map enums to the closest native form:

- PostgreSQL: `CREATE TYPE ... AS ENUM`
- MySQL: inline `ENUM(...)`
- SQLite: `TEXT` plus a `CHECK (column IN (...))`
- SQL Server: `NVARCHAR(255)` plus a `CHECK (column IN (...))`

Enum values must be unique. An empty enum is a validation error.

Map a member to a different physical value in the database, and add a note:

```yeti
enum role:
  member
  admin @map('ADMIN') @note('Full access')
```

Generators use the mapped value in DDL:

- PostgreSQL: `CREATE TYPE ... AS ENUM ('member', 'ADMIN')`
- MySQL: inline `ENUM('member', 'ADMIN')`
- SQLite and SQL Server: `CHECK (... IN ('member', 'ADMIN'))`

TypeScript and Zod use the logical name (`admin`). `@map` and `@note` require
quoted strings, and two members cannot map to the same physical value. `@note`
is preserved in the schema and formatter; it is not emitted as a database
comment because the supported engines do not provide comments on individual
enum values.

## Imports

Split a schema across files with `use * from`:

```yeti
# schema/main.yeti
use * from './base'

namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
```

`import './base'` is also accepted. Paths are relative to the importing file and
may omit the `.yeti` extension. Imported namespaces are merged. An unqualified
foreign key refers to the local namespace first, then to a unique entity in any
imported namespace; if the name exists in more than one other namespace, qualify
it as `> namespace.table.column`. Missing files and cycles produce
`PROJECT.IMPORT_NOT_FOUND` and `PROJECT.IMPORT_CYCLE` diagnostics. All CLI
commands accept the entry file.

## Quoted identifiers and strings

Use double quotes when a name collides with a keyword or contains spaces:

```yeti
namespace app:
  entity "user accounts":
    id: serial @pk
    "order": integer
```

Escape an embedded double quote by doubling it: `"say ""hi"""`.

String literals use single quotes. These escapes are supported:

```yeti
@note('line one\nline two')
@note('tab\there')
@note('apostrophe: it\'s fine')
@note('unicode: \u2728')
```

## Validation rules

`yeti validate` runs the parser and the semantic checks. Common codes:

| Code                                      | Meaning                                         |
| ----------------------------------------- | ----------------------------------------------- |
| `VALIDATE.DUPLICATE_ENTITY`               | Two entities share a name in a namespace        |
| `VALIDATE.DUPLICATE_FIELD`                | Two fields share a name in an entity            |
| `VALIDATE.DUPLICATE_ENUM`                 | Two enums share a name                          |
| `VALIDATE.DUPLICATE_ENUM_VALUE`           | An enum repeats a value                         |
| `VALIDATE.UNKNOWN_TYPE`                   | Warning: type is not in the known list          |
| `VALIDATE.UNKNOWN_ATTRIBUTE`              | Attribute name is not recognized                |
| `VALIDATE.MISSING_FK_REFERENCE`           | `@fk` has no `> table.column` target            |
| `VALIDATE.UNKNOWN_FK_TARGET`              | Foreign-key target does not exist               |
| `VALIDATE.UNKNOWN_FK_COLUMN`              | Foreign-key column does not exist               |
| `VALIDATE.INVALID_REFERENTIAL_ACTION`     | `onDelete`/`onUpdate` value is not valid        |
| `VALIDATE.EMPTY_ENUM`                     | Enum has no values                              |
| `VALIDATE.MULTIPLE_PRIMARY_KEYS`          | More than one primary key on an entity          |
| `VALIDATE.UNKNOWN_COLUMN`                 | A composite constraint names a missing field    |
| `VALIDATE.RELATION_COLUMN`                | A constraint/index names a relation field       |
| `VALIDATE.RELATION_PROPERTY_COLLISION`    | Two relationships would use the same property   |
| `VALIDATE.RELATION_NAME_REQUIRED`         | A relationship property name cannot be inferred |
| `VALIDATE.INVALID_RELATION_PROPERTY_NAME` | `as:`/`inverse:` is not a valid identifier      |
| `VALIDATE.SELF_REF_INVERSE_MISSING`       | Warning: a self-ref has no `inverse:`           |

Unknown types are warnings so native database types can pass. Everything else
in the table is an error and makes the CLI exit with code `3`.

## Full example

```yeti
# Blog schema
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique @note('Login email')
    role: role! @default('member')
    created_at: timestamp! @default(now())

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    title: varchar(200)!
    body: text
    published_at: timestamp

  entity tags:
    id: serial @pk
    name: varchar(64)! @unique

  entity post_tags @primary_key(post_id, tag_id):
    post_id: integer! @fk(> posts.id, onDelete: cascade)
    tag_id: integer! @fk(> tags.id, onDelete: cascade)

  enum role:
    member
    editor
    admin
```

See [Dialects](dialects.md) for what each database does with this schema, and
[TypeScript and Zod](typescript.md) for the generated type shapes.
