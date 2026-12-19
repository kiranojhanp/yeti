<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/generator.png" alt="@yeti-org/generator" width="100%" />

The base class behind every SQL dialect. It walks the AST and leaves the
database-specific syntax to a `SQLDialect` and a `TemplateProvider`.

Part of the [Yeti](../../README.md) ecosystem. Most users want a concrete
generator such as [`@yeti-org/pg-generator`](../pg-generator) instead.

## Usage

```ts
import { BaseSQLGenerator } from "@yeti-org/generator";
import type {
  SQLDialect,
  TemplateProvider,
  FKParams,
  IndexColumn,
} from "@yeti-org/generator";

class MyDialect implements SQLDialect {
  readonly name = "My Database";
  readonly serialType = "INTEGER";
  readonly supportsArrays = false;
  readonly typeMap = new Map([
    ["integer", "INT"],
    ["varchar", "VARCHAR"],
    ["text", "TEXT"],
    ["boolean", "BOOLEAN"],
  ]);
  readonly nativeTypeMap = new Map<string, string>();

  quoteIdentifier(id: string): string {
    return `"${id.replace(/"/g, '""')}"`;
  }

  generateConstraint(attr, fieldType) {
    switch (attr.name) {
      case "pk":
        return "PRIMARY KEY";
      case "unique":
        return "UNIQUE";
      case "default":
        return attr.params?.[0] ? `DEFAULT ${attr.params[0]}` : null;
      default:
        return null;
    }
  }
}

class MyTemplates implements TemplateProvider {
  schema(namespace: string) {
    return `CREATE SCHEMA ${namespace};`;
  }
  enum(_namespace: string, _name: string, _values: string) {
    return "";
  }
  table(namespace: string, name: string, columns: string) {
    return `CREATE TABLE ${namespace}.${name} (\n  ${columns}\n);`;
  }
  index(namespace: string, table: string, columns: IndexColumn[]) {
    return `CREATE INDEX ON ${namespace}.${table} (${columns.map((column) => column.sql).join(", ")});`;
  }
  uniqueIndex(_namespace: string, table: string, field: string) {
    return `CREATE UNIQUE INDEX ON ${table} (${field});`;
  }
  foreignKey(params: FKParams) {
    return `ALTER TABLE ${params.namespace}.${params.tableName} ADD FOREIGN KEY (${params.fieldName}) REFERENCES ${params.targetNamespace}.${params.targetTable} (${params.targetColumn});`;
  }
}

class MyGenerator extends BaseSQLGenerator {
  constructor() {
    super(new MyDialect(), new MyTemplates());
  }
}

const sql = new MyGenerator().generateSQL(ast);
```

See [`@yeti-org/pg-generator`](../pg-generator) for a complete implementation with
enums, arrays, comments, and defaults.

## What the base class handles

- Walking namespaces, entities, enums, fields, and attributes
- Creating schemas, tables, indexes, comments, and foreign keys in a safe order
- Resolving physical names from `@map`
- Resolving enum types
- Quoting identifiers through the dialect
- Applying type arguments and arrays
- Passing field and entity constraints to the dialect

## What the dialect handles

| Member               | Purpose                               |
| -------------------- | ------------------------------------- |
| `typeMap`            | Yeti type name to SQL type            |
| `nativeTypeMap`      | `@db.*` native type name to SQL type  |
| `serialType`         | SQL for a single `serial` primary key |
| `supportsArrays`     | Whether `text[]` is valid             |
| `quoteIdentifier`    | Dialect-specific identifier quoting   |
| `generateConstraint` | Inline field constraints and defaults |

## What the templates handle

| Method                | Output                                                |
| --------------------- | ----------------------------------------------------- |
| `schema`              | `CREATE SCHEMA` or an equivalent                      |
| `enum`                | Native enum type, or an empty string                  |
| `compositeType`       | `CREATE TYPE ... AS (...)` (optional)                 |
| `view`                | `CREATE VIEW` (optional)                              |
| `table`               | `CREATE TABLE`                                        |
| `index`               | `CREATE INDEX` over `IndexColumn[]`                   |
| `uniqueIndex`         | `CREATE UNIQUE INDEX`                                 |
| `foreignKey`          | `ALTER TABLE ... ADD CONSTRAINT` or an inline form    |
| `compositeForeignKey` | Composite `ADD CONSTRAINT ... FOREIGN KEY` (optional) |

## Related packages

- [`@yeti-org/pg-generator`](../pg-generator)
- [`@yeti-org/mysql-generator`](../mysql-generator)
- [`@yeti-org/sqlite-generator`](../sqlite-generator)
- [`@yeti-org/mssql-generator`](../mssql-generator)
- [Architecture: generation](../../docs/architecture.md#generation)
- [Documentation index](../../docs/README.md)
