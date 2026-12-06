# @yeti/cli

Command-line interface for Yeti schemas.

```bash
# PostgreSQL DDL to stdout
yeti generate schema.yeti

# SQLite DDL to a file
yeti generate schema.yeti --dialect sqlite -o schema.sql

# Validate and print diagnostics
yeti validate schema.yeti

# Print the parsed AST
yeti parse schema.yeti
```

Exit codes: `0` success, `1` internal error, `2` usage error, `3` schema
findings (parse/validation errors).
