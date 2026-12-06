# @yeti/diff

Schema diffing for Yeti. Produces PostgreSQL `ALTER` statements suitable for a
DbUp-style migration runner.

```ts
import { YetiParser } from "@yeti/parse";
import { diffPostgres } from "@yeti/diff";

const oldAst = new YetiParser(oldSource).parse().ast;
const newAst = new YetiParser(newSource).parse().ast;

const { statements, diagnostics } = diffPostgres(oldAst, newAst);
const sql = statements.map((statement) => statement.sql).join("\n\n");
```

Statements carry a `destructive` flag. Renames are explicit via
`@renamed_from('old_name')` on an entity or field; the differ never guesses.

Unsupported changes (for example, altering an existing composite check
constraint) produce error diagnostics instead of being silently ignored.
