<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/introspect.png" alt="@yeti-org/introspect" width="100%" />

Introspect PostgreSQL, SQLite, MySQL, and SQL Server databases into Yeti
schemas.

```ts
import { introspectPostgres, renderSchema } from "@yeti-org/introspect";

const ast = await introspectPostgres(client, { schemas: ["app"] });
const source = renderSchema(ast);
```

The package is driver-agnostic: `introspectPostgres` accepts any object with a
`query()` method returning `{ rows }` (the `pg` client and PGlite both work),
`introspectSQLite` accepts any object with `prepare().all()`
(better-sqlite3), `introspectMySQL` accepts any object with a `query()` method
returning `[rows, fields]` (mysql2), and `introspectMSSQL` accepts any object
with a `query()` method returning `{ recordset }` (mssql).

PostgreSQL introspection covers schemas, enums, tables, columns, defaults,
primary keys, unique constraints, indexes, foreign keys with referential
actions, arrays, and table/column comments. SQLite introspection covers tables,
columns, defaults, primary keys, unique constraints, indexes, and foreign keys.
MySQL introspection covers schemas, inline enums, auto-increment columns,
defaults, primary keys, unique constraints, indexes, foreign keys with
referential actions, and table/column comments. SQL Server introspection covers
schemas, identity columns, defaults, primary keys, unique constraints, indexes,
foreign keys with referential actions, and extended-property notes.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
