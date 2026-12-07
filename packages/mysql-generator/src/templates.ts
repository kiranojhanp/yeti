import type {
  TemplateProvider,
  FKParams,
  CompositeFKParams,
  IndexColumn,
  IndexOptions,
} from "@yeti-org/generator";

const INDEX_TYPES = new Set(["btree", "hash"]);

export class MySQLTemplates implements TemplateProvider {
  schema(namespace: string): string {
    return `CREATE SCHEMA IF NOT EXISTS ${namespace};`;
  }

  enum(_namespace: string, _name: string, _values: string): string {
    // MySQL enums are emitted inline by MySQLGenerator.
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
    if (options.fulltext && columns.some((column) => column.expression)) {
      throw new Error(
        "Full-text indexes over expressions are not supported by MySQL"
      );
    }

    const suffix = options.fulltext ? "fts_idx" : "idx";
    const name = options.name
      ? `\`${options.name.replace(/`/g, "``")}\``
      : this.indexName(tableName, columns, suffix);
    const type = options.type?.toLowerCase();
    const using =
      !options.fulltext && type && INDEX_TYPES.has(type)
        ? ` USING ${type.toUpperCase()}`
        : "";
    const columnList = options.fulltext
      ? columns.map((column) => column.sql).join(", ")
      : columns
          .map((column) => {
            const sort = column.sort ?? options.sort;
            const sortSql = sort ? ` ${sort.toUpperCase()}` : "";
            if (column.expression) {
              return `(${column.sql})${sortSql}`;
            }
            const prefix = options.length ? `(${options.length})` : "";
            return `${column.sql}${prefix}${sortSql}`;
          })
          .join(", ");

    // MySQL has no partial indexes; the predicate is intentionally ignored.
    return `CREATE ${options.fulltext ? "FULLTEXT " : ""}INDEX ${name}${using} ON ${namespace}.${tableName} (${columnList});`;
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
        .replace(/`/g, "")
        .replace(/[^A-Za-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "");
    return `\`${base}_${suffix}\``;
  }
}

function ensureSemicolon(sql: string): string {
  return sql.trimEnd().endsWith(";") ? sql.trimEnd() : `${sql.trimEnd()};`;
}
