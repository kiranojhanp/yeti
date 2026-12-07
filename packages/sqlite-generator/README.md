<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/sqlite-generator.png" alt="@yeti-org/sqlite-generator" width="100%" />

SQLite SQL generator for Yeti schemas.

```ts
import { YetiParser } from "@yeti-org/parse";
import { SQLiteGenerator } from "@yeti-org/sqlite-generator";

const { ast } = new YetiParser(source).parse();
const sql = new SQLiteGenerator().generateSQL(ast);
```

SQLite notes:

- Namespaces are flattened (emitted as comments) because SQLite has no schemas.
- Enums become `TEXT` columns with a `CHECK (... IN (...))` constraint.
- Foreign keys are emitted inline in `CREATE TABLE`.
- `serial` primary keys become `INTEGER PRIMARY KEY AUTOINCREMENT`.
- Output starts with `PRAGMA foreign_keys = ON;`.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
