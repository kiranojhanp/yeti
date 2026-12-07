<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/diff.png" alt="@yeti-org/diff" width="100%" />

Schema diffing for Yeti. Produces PostgreSQL and SQLite `ALTER` statements
suitable for a DbUp-style migration runner.

```ts
import { YetiParser } from "@yeti-org/parse";
import { diffPostgres, diffSQLite } from "@yeti-org/diff";

const oldAst = new YetiParser(oldSource).parse().ast;
const newAst = new YetiParser(newSource).parse().ast;

const { statements, diagnostics } = diffPostgres(oldAst, newAst);
// or: diffSQLite(oldAst, newAst)

const sql = statements.map((statement) => statement.sql).join("\n\n");
```

Statements carry a `destructive` flag. Renames are explicit via
`@renamed_from('old_name')` on an entity or field; the differ never guesses.

PostgreSQL supports in-place changes for types, nullability, defaults, keys,
indexes, enums, comments, and foreign keys. SQLite supports table/column
renames, added/dropped columns, added/dropped tables, and index changes.
Changes SQLite cannot alter in place (types, nullability, defaults, keys) are
reported as `DIFF.SQLITE_REBUILD_REQUIRED` error diagnostics so a table rebuild
can be written deliberately.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
