<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/cli.png" alt="@yeti-org/cli" width="100%" />

Command-line interface for Yeti schemas.

```bash
# PostgreSQL DDL to stdout
yeti generate schema.yeti

# SQLite, MySQL, or SQL Server DDL to a file
yeti generate schema.yeti --dialect sqlite -o schema.sql
yeti generate schema.yeti --dialect mysql -o schema.sql
yeti generate schema.yeti --dialect mssql -o schema.sql

# Validate and print diagnostics
yeti validate schema.yeti

# Introspect an existing database into a .yeti schema
yeti pull --dialect postgres --url postgres://user:pass@localhost/app
yeti pull --dialect sqlite --path app.sqlite
yeti pull --dialect mysql --url mysql://user:pass@localhost:3306/app
yeti pull --dialect mssql --url 'sqlserver://user:pass@localhost:1433/app?encrypt=false'

# Print the parsed AST
yeti parse schema.yeti

# Format, and generate TypeScript types
yeti format schema.yeti --check
yeti types schema.yeti -o types.ts
yeti types schema.yeti --zod -o schemas.ts

# Generate migration SQL, and rewrite legacy relations as top-level refs
yeti diff old.yeti new.yeti --transaction -o 002_change.sql
yeti migrate refs schema.yeti --write

# Schema diffing is PostgreSQL and SQLite only; introspection covers all four dialects.
# Start the language server on stdio
yeti lsp
```

See the [CLI reference](../../docs/cli.md) for every command, option, exit code, and JSON output shape.

Exit codes: `0` success, `1` internal error, `2` usage error, `3` schema
findings (parse/validation errors).

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
