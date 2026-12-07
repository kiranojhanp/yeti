import type {
  TemplateProvider,
  FKParams,
  CompositeFKParams,
  IndexColumn,
  IndexOptions,
} from "@yeti-org/generator";

export class MSSQLTemplates implements TemplateProvider {
  schema(namespace: string): string {
    const name = namespace
      .replace(/^\[/, "")
      .replace(/\]$/, "")
      .replace(/\]\]/g, "]");
    const escaped = name.replace(/'/g, "''");

    return `IF SCHEMA_ID(N'${escaped}') IS NULL EXEC(N'CREATE SCHEMA ${namespace}');`;
  }

  enum(_namespace: string, _name: string, _values: string): string {
    // SQL Server has no enum type; MSSQLGenerator emits a CHECK constraint.
    return "";
  }

  view(namespace: string, name: string, sql: string): string {
    return `CREATE VIEW ${namespace}.${name} AS ${ensureSemicolon(sql)}`;
  }

  table(namespace: string, name: string, columns: string): string {
    return `CREATE TABLE ${namespace}.${name} (\n  ${columns}\n);`;
  }

  index(
    namespace: string,
    tableName: string,
    columns: IndexColumn[],
    options: IndexOptions = {}
  ): string {
    const name = options.name
      ? `[${options.name.replace(/]/g, "]]")}]`
      : this.indexName(tableName, columns);
    const kind =
      options.clustered === true
        ? "CLUSTERED "
        : options.clustered === false
          ? "NONCLUSTERED "
          : "";
    const columnList = columns
      .map((column) => {
        const sort = column.sort ?? options.sort;
        return `${column.sql}${sort ? ` ${sort.toUpperCase()}` : ""}`;
      })
      .join(", ");
    const where = options.where ? ` WHERE ${options.where}` : "";

    return `CREATE ${kind}INDEX ${name} ON ${namespace}.${tableName} (${columnList})${where};`;
  }

  uniqueIndex(
    _namespace: string,
    tableName: string,
    fieldName: string
  ): string {
    return `CREATE UNIQUE INDEX ${this.indexName(tableName, [{ name: fieldName, sql: fieldName }], "unique")} ON ${tableName} (${fieldName});`;
  }

  foreignKey(params: FKParams): string {
    const onDelete = params.onDelete ?? "SET NULL";
    const onUpdate = params.onUpdate ? ` ON UPDATE ${params.onUpdate}` : "";

    return (
      `ALTER TABLE ${params.namespace}.${params.tableName} ` +
      `ADD CONSTRAINT ${params.constraintName ?? params.fieldName} ` +
      `FOREIGN KEY (${params.fieldName}) ` +
      `REFERENCES ${params.targetNamespace}.${params.targetTable} (${params.targetColumn}) ` +
      `ON DELETE ${onDelete}${onUpdate};`
    );
  }

  compositeForeignKey(params: CompositeFKParams): string {
    const onDelete = params.onDelete ?? "SET NULL";
    const onUpdate = params.onUpdate ? ` ON UPDATE ${params.onUpdate}` : "";

    return (
      `ALTER TABLE ${params.namespace}.${params.tableName} ` +
      `ADD CONSTRAINT ${params.constraintName} ` +
      `FOREIGN KEY (${params.columns.join(", ")}) ` +
      `REFERENCES ${params.targetNamespace}.${params.targetTable} ` +
      `(${params.targetColumns.join(", ")}) ` +
      `ON DELETE ${onDelete}${onUpdate};`
    );
  }

  private indexName(
    tableName: string,
    columns: IndexColumn[],
    suffix = "idx"
  ): string {
    const base =
      `${tableName}_${columns.map((column) => column.name).join("_")}`
        .replace(/[\[\]]/g, "")
        .replace(/[^A-Za-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "");
    return `[${base}_${suffix}]`;
  }
}

function ensureSemicolon(sql: string): string {
  return sql.trimEnd().endsWith(";") ? sql.trimEnd() : `${sql.trimEnd()};`;
}
