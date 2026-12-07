<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/mssql-generator.png" alt="@yeti-org/mssql-generator" width="100%" />

SQL Server (MSSQL) SQL generator for Yeti schemas.

```ts
import { YetiParser } from "@yeti-org/parse";
import { MSSQLGenerator } from "@yeti-org/mssql-generator";

const { ast } = new YetiParser(source).parse();
const sql = new MSSQLGenerator().generateSQL(ast);
```

SQL Server specifics:

- Bracket-quoted identifiers
- `serial` → `INT IDENTITY(1,1)`
- Enums are emitted as `NVARCHAR(255)` with a `CHECK (... IN (...))`
- `boolean` → `BIT` with `1`/`0` defaults
- `now()` → `GETDATE()` and `uuid()` → `NEWID()`
- Notes become `sp_addextendedproperty` calls
- Arrays are rejected

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
