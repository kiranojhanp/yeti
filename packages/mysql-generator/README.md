# @yeti/mysql-generator

MySQL SQL generator for Yeti schemas.

```ts
import { YetiParser } from "@yeti/parse";
import { MySQLGenerator } from "@yeti/mysql-generator";

const { ast } = new YetiParser(source).parse();
const sql = new MySQLGenerator().generateSQL(ast);
```

MySQL specifics:

- Backtick-quoted identifiers
- `serial` → `INT AUTO_INCREMENT`
- Enums are emitted inline as `ENUM(...)`
- `boolean` → `TINYINT(1)` with `1`/`0` defaults
- Field and table notes become `COMMENT` clauses
- Arrays are rejected
