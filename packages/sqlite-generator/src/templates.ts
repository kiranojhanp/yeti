import type {
  TemplateProvider,
  FKParams,
  CompositeFKParams,
  IndexColumn,
  IndexOptions,
} from "@yeti-org/generator";

/**
 * SQLite SQL templates.
 *
 * Namespaces are emitted as comments because SQLite has no schema concept.
 * All identifier parameters are expected to be pre-quoted by the caller.
 */
export class SQLiteTemplates implements TemplateProvider {
  schema(namespace: string): string {
    return `-- schema: ${namespace}`;
  }

  enum(_namespace: string, _name: string, _values: string): string {
    // SQLite has no enum types; SQLiteGenerator emits CHECK constraints.
    return "";
  }

  view(_namespace: string, name: string, sql: string): string {
    return `CREATE VIEW ${name} AS ${ensureSemicolon(sql)}`;
  }

  table(_namespace: string, name: string, columns: string): string {
    return `CREATE TABLE ${name} (\n  ${columns}\n);`;
  }

  index(
    _namespace: string,
    tableName: string,
    columns: IndexColumn[],
    options: IndexOptions = {}
  ): string {
    // SQLite requires an explicit index name, unlike PostgreSQL.
    const name = options.name
      ? `"${options.name.replace(/"/g, '""')}"`
      : `"${this.indexName(tableName, columns)}"`;
    const columnList = columns
      .map((column) => {
        const sort = column.sort ?? options.sort;
        return `${column.sql}${sort ? ` ${sort.toUpperCase()}` : ""}`;
      })
      .join(", ");
    const where = options.where ? ` WHERE ${options.where}` : "";

    return `CREATE INDEX ${name} ON ${tableName} (${columnList})${where};`;
  }

  uniqueIndex(
    _namespace: string,
    tableName: string,
    fieldName: string
  ): string {
    return `CREATE UNIQUE INDEX ${this.indexName(tableName, [{ name: fieldName, sql: fieldName }], "unique")} ON ${tableName} (${fieldName});`;
  }

  indexName(tableName: string, columns: IndexColumn[], suffix = "idx"): string {
    const base =
      `${tableName}_${columns.map((column) => column.name).join("_")}`
        .replace(/"/g, "")
        .replace(/[^A-Za-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "");
    return `${base}_${suffix}`;
  }

  foreignKey(_params: FKParams): string {
    // SQLite foreign keys are declared inside CREATE TABLE.
    return "";
  }

  compositeForeignKey(_params: CompositeFKParams): string {
    // SQLite cannot add foreign keys with ALTER TABLE.
    return "";
  }
}

function ensureSemicolon(sql: string): string {
  return sql.trimEnd().endsWith(";") ? sql.trimEnd() : `${sql.trimEnd()};`;
}
