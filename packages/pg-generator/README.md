<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/pg-generator.png" alt="@yeti-org/pg-generator" width="100%" />

Generate PostgreSQL DDL from a Yeti AST.

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and not
published to npm yet; build from a source checkout.

## Usage

```ts
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "@yeti-org/pg-generator";

const { ast, errors } = new YetiParser(source).parse();
if (errors.length > 0) throw new Error("Fix the schema first");

const sql = new PostgresGenerator().generateSQL(ast);
```

The CLI wraps the same call:

```bash
yeti generate schema.yeti --dialect postgres -o schema.sql
```

## What it emits

- `CREATE SCHEMA IF NOT EXISTS` for each namespace
- Native `CREATE TYPE ... AS ENUM` for enums
- `SERIAL`, `BIGSERIAL`, and `SMALLSERIAL`
- Arrays (`text[]`, `numeric(10, 2)[]`)
- `@default(...)` with typed literals and expressions
- Primary keys, unique constraints, indexes, and foreign keys
- `COMMENT ON TABLE` and `COMMENT ON COLUMN` for `@note`
- Double-quoted identifiers
- `@map` physical table and column names

## Example

```yeti
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique @note('Login email')
    role: role! @default('member')

  enum role:
    member
    admin
```

```sql
CREATE SCHEMA IF NOT EXISTS "app";

CREATE TYPE "app"."role" AS ENUM ('member', 'admin');

CREATE TABLE "app"."users" (
  "id" SERIAL PRIMARY KEY,
  "email" VARCHAR(255) UNIQUE NOT NULL,
  "role" "app"."role" DEFAULT 'member' NOT NULL
);

COMMENT ON COLUMN "app"."users"."email" IS 'Login email';
```

`serial` inside a primary key emits the serial type directly. `@default(now())`
becomes `DEFAULT CURRENT_TIMESTAMP`. Other function calls are emitted as written,
so use a function your database provides (`gen_random_uuid()` on PostgreSQL 13+,
for example).

## Related packages

- [`@yeti-org/generator`](../generator) — base class and dialect interfaces
- [`@yeti-org/introspect`](../introspect) — pull a PostgreSQL schema into Yeti
- [`@yeti-org/diff`](../diff) — generate PostgreSQL migration SQL
- [Dialects](../../docs/dialects.md#postgresql)
- [Documentation index](../../docs/README.md)
