# @yeti/sqlite-generator

SQLite SQL generator for Yeti schemas.

```ts
import { YetiParser } from "@yeti/parse";
import { SQLiteGenerator } from "@yeti/sqlite-generator";

const { ast } = new YetiParser(source).parse();
const sql = new SQLiteGenerator().generateSQL(ast);
```

SQLite notes:

- Namespaces are flattened (emitted as comments) because SQLite has no schemas.
- Enums become `TEXT` columns with a `CHECK (... IN (...))` constraint.
- Foreign keys are emitted inline in `CREATE TABLE`.
- `serial` primary keys become `INTEGER PRIMARY KEY AUTOINCREMENT`.
- Output starts with `PRAGMA foreign_keys = ON;`.
