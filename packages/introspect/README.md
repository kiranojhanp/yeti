# @yeti/introspect

Introspect PostgreSQL and SQLite databases into Yeti schemas.

```ts
import { introspectPostgres, renderSchema } from "@yeti/introspect";

const ast = await introspectPostgres(client, { schemas: ["app"] });
const source = renderSchema(ast);
```

The package is driver-agnostic: `introspectPostgres` accepts any object with a
`query()` method (the `pg` client and PGlite both work), and
`introspectSQLite` accepts any object with `prepare().all()` (better-sqlite3).

PostgreSQL introspection covers schemas, enums, tables, columns, defaults,
primary keys, unique constraints, indexes, foreign keys with referential
actions, arrays, and table/column comments. SQLite introspection covers tables,
columns, defaults, primary keys, unique constraints, indexes, and foreign keys.
