# Yeti

> [!WARNING]
> This project is under active development and still in its early stages.
>
> - **Expect frequent changes:** The API, features, and structure will shift as the project matures.
> - **Bugs are likely:** You may hit unexpected issues or instability.
> - **Documentation is incomplete:** Some docs are missing or behind the code.
>
> Feedback is welcome as work continues.

---

**Yeti** is a lightweight database markup language for defining schemas and relationships. Write your entities, fields, constraints, and relationships in a concise, readable format — Yeti handles the SQL.

![Yeti code](./packages/vscode-plugin/images/yeti-code.png)

---

## Features

- **Readable syntax** — schemas are plain text that reads like what it describes
- **Built-in constraints** — types, defaults, nullability, and relationships live in the schema
- **Relationship support** — foreign keys with configurable referential actions
- **Index definitions** — field-level and composite indexes
- **Composite constraints** — primary keys, unique constraints, and checks
- **Multi-dialect SQL** — PostgreSQL, SQLite, MySQL, and SQL Server
- **Type arguments and arrays** — `numeric(10, 2)`, `text[]`
- **Physical name mapping** — `@map` for tables and columns
- **Documentation notes** — `@note` emits PostgreSQL comments
- **CLI** — generate, validate, pull, and diff schemas
- **VS Code integration** — language server for syntax highlighting, diagnostics, completion, and rename
- **Playground** — edit schemas and see live SQL for all four dialects in the browser

---

## Example Schema

```yeti
namespace todo_app:

  # Users Table (for managing users)
  entity users:
    id: serial @pk
    username: varchar
    email: varchar @unique
    created_at: timestamp @default(now())

  # Tasks Table (for storing tasks)
  entity tasks:
    id: serial @pk
    user_id: integer @fk(> users.id)  # Relating tasks to users
    title: varchar
    description: text
    status: task_status  # Enum for task status
    created_at: timestamp @default(now())
    due_date: timestamp

  # Enum for task status
  enum task_status:
    pending
    in_progress
    completed
```

## More schema features

```yeti
namespace billing:
  entity invoices @primary_key(id, region) @unique(region, number) @index(customer_id) @check('total >= 0') @map('billing_invoices') @note('Customer invoices'):
    id: serial
    region: varchar(8)!
    customer_id: integer @fk(> app.customers.id, onDelete: cascade)
    number: varchar(32)! @map('invoice_number')
    total: numeric(12, 2)!
    tags: text[]
    created_at: timestamp! @default(now())
```

- `varchar(8)`, `numeric(12, 2)` — type arguments
- `text[]` — arrays (PostgreSQL only; SQLite rejects them)
- `!` / `?` or `@not_null` / `@null` — explicit nullability
- `@primary_key`, `@unique`, `@index`, `@check` on an entity — composite constraints
- `@map` — physical table/column names
- `@note` — emits `COMMENT ON` for PostgreSQL
- Typed defaults — `@default('42')` stays a string, `@default(42)` is numeric,
  and `@default(null)` is SQL `NULL`

## Multi-file schemas

```yeti
# schema/main.yeti
use * from './base'

namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
```

Imports are relative to the importing file and may omit the `.yeti` extension.
`use * from './file'` and `import './file'` are both supported. Namespaces from
imported files are merged; missing files and cycles are reported as
`PROJECT.*` diagnostics. All CLI commands accept the entry file.

## Plugins

```js
// timestamps.mjs
export default {
  name: "timestamps",
  transformAst(ast) {
    for (const namespace of ast) {
      for (const entity of namespace.entities) {
        if (entity.fields.some((field) => field.name === "created_at")) continue;
        entity.fields.push({
          name: "created_at",
          type: "timestamp",
          nullability: "not_null",
          attributes: [
            { name: "default", params: ["now()"], paramKinds: ["expression"] },
          ],
        });
      }
    }
  },
};
```

```bash
yeti generate schema.yeti --plugin ./timestamps.mjs
yeti validate schema.yeti --plugin ./checks.mjs
yeti types schema.yeti --plugin ./timestamps.mjs
```

Plugins can transform the AST, add diagnostics, or replace/append generated SQL.
They compose in order.

## CLI

```bash
# Generate DDL for a target database
yeti generate schema.yeti --dialect postgres -o schema.sql
yeti generate schema.yeti --dialect mysql -o schema.sql
yeti generate schema.yeti --dialect mssql -o schema.sql

# Validate a schema
yeti validate schema.yeti

# Print the parsed AST
yeti parse schema.yeti

# Start the language server on stdio
yeti lsp

# Format a schema
yeti format schema.yeti --write
yeti format schema.yeti --check

# Generate TypeScript types or Zod schemas
yeti types schema.yeti -o types.ts
yeti types schema.yeti --zod -o schemas.ts

# Introspect an existing database into a .yeti schema
yeti pull --dialect sqlite --path app.sqlite -o schema.yeti
yeti pull --dialect postgres --url postgres://user:pass@localhost/app --schema public -o schema.yeti
yeti pull --dialect mysql --url mysql://user:pass@localhost:3306/app -o schema.yeti
yeti pull --dialect mssql --url 'sqlserver://user:pass@localhost:1433/app?encrypt=false' -o schema.yeti

# Produce a migration script between two schemas
yeti diff old.yeti new.yeti -o 002_change.sql
yeti diff old.yeti new.yeti --dialect sqlite -o 002_change.sql
yeti diff old.yeti new.yeti --allow-destructive --transaction
```

`yeti diff` refuses destructive changes unless `--allow-destructive` is passed.
Renames are explicit with `@renamed_from('old_name')` on an entity or field.
The output is plain SQL, ready for a DbUp-style runner.

## Architecture & Workflow

Yeti turns schema files into SQL through two stages: parsing and code generation.

```mermaid
graph TD
    subgraph Input
        Schema[Yeti Schema .yeti]
    end

    subgraph Core Processing
        Parser(YetiParser) -->|Parse| AST{AST Construction}
        AST -->|Transform| Generator[Code Generator]
    end

    subgraph Generation
        Generator -->|Postgres| PG[Postgres SQL]
        Generator -->|MySQL / SQL Server / SQLite| Other[Dialect SQL]
    end

    Schema --> Parser
```

The generated SQL is plain DDL. Apply it with whatever SQL client or deployment tool you already use.

### 1. Parsing (`@yeti/parse`)

`YetiParser` reads a raw Yeti schema string and builds an AST from it.

- Processes input line by line, stripping comments and using indentation to determine scope
- Uses regex patterns to identify namespaces, entities, enums, and attributes
- Produces a tree of `Namespace` objects, each containing `Entity` and `Enum` definitions with their fields and attributes

### 2. Code Generation (`@yeti/generator`)

The generator walks the AST and produces database-specific SQL.

- `BaseSQLGenerator` provides the core traversal logic as an abstract class
- Concrete implementations like `PostgresGenerator` supply a `SQLDialect` and `TemplateProvider` for database-specific syntax — data types, quoting rules, and so on
- Output covers tables, foreign keys, and indexes as DDL strings

### 3. Editor Integration

- `@yeti/lsp` provides diagnostics, completion, hover, definitions, rename, symbols, and formatting over the Language Server Protocol
- `@yeti/monaco` exports dependency-free Monarch tokens and language configuration for Monaco-based editors and playgrounds

---

## Contributing

Issues and pull requests are welcome.

---

## License

MIT
