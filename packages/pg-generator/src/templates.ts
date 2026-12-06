import type {
  TemplateProvider,
  FKParams,
  CompositeFKParams,
  IndexOptions,
} from "@yeti/generator";

const INDEX_TYPES = new Set(["btree", "hash", "gin", "gist", "spgist", "brin"]);

/**
 * PostgreSQL SQL templates.
 * All identifier parameters (namespace, name, fieldName, etc.) are
 * expected to be pre-quoted by the caller via dialect.quoteIdentifier().
 */
export class PostgresTemplates implements TemplateProvider {
  schema(namespace: string): string {
    return `CREATE SCHEMA IF NOT EXISTS ${namespace};`;
  }

  enum(namespace: string, name: string, values: string): string {
    return `CREATE TYPE ${namespace}.${name} AS ENUM (${values});`;
  }

  compositeType(namespace: string, name: string, fields: string): string {
    return `CREATE TYPE ${namespace}.${name} AS (\n  ${fields}\n);`;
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
    columns: string[],
    options: IndexOptions = {}
  ): string {
    const name = options.name
      ? `"${options.name.replace(/"/g, '""')}"`
      : `"${this.indexName(tableName, columns)}"`;
    const type = options.type?.toLowerCase();
    const using =
      type && INDEX_TYPES.has(type) ? ` USING ${type.toUpperCase()}` : "";
    const sort = options.sort ? ` ${options.sort.toUpperCase()}` : "";
    const columnList = columns.map((column) => `${column}${sort}`).join(", ");

    return `CREATE INDEX ${name} ON ${namespace}.${tableName}${using} (${columnList});`;
  }

  private indexName(tableName: string, columns: string[]): string {
    const base = `${tableName}_${columns.join("_")}`
      .replace(/"/g, "")
      .replace(/[^A-Za-z0-9_]/g, "_");
    return `${base}_idx`;
  }

  uniqueIndex(namespace: string, tableName: string, fieldName: string): string {
    return (
      `CREATE UNIQUE INDEX ${fieldName} ` +
      `ON ${namespace}.${tableName} (${fieldName});`
    );
  }

  foreignKey(params: FKParams): string {
    const {
      namespace,
      tableName,
      fieldName,
      constraintName,
      targetNamespace,
      targetTable,
      targetColumn,
      onDelete,
      onUpdate,
    } = params;

    const deleteAction = onDelete ?? "SET NULL";
    const updateAction = onUpdate ? ` ON UPDATE ${onUpdate}` : "";

    return (
      `ALTER TABLE ${namespace}.${tableName} ` +
      `ADD CONSTRAINT ${constraintName} ` +
      `FOREIGN KEY (${fieldName}) ` +
      `REFERENCES ${targetNamespace}.${targetTable} (${targetColumn}) ` +
      `ON DELETE ${deleteAction}${updateAction};`
    );
  }

  compositeForeignKey(params: CompositeFKParams): string {
    const deleteAction = params.onDelete ?? "SET NULL";
    const updateAction = params.onUpdate ? ` ON UPDATE ${params.onUpdate}` : "";

    return (
      `ALTER TABLE ${params.namespace}.${params.tableName} ` +
      `ADD CONSTRAINT ${params.constraintName} ` +
      `FOREIGN KEY (${params.columns.join(", ")}) ` +
      `REFERENCES ${params.targetNamespace}.${params.targetTable} ` +
      `(${params.targetColumns.join(", ")}) ` +
      `ON DELETE ${deleteAction}${updateAction};`
    );
  }
}

function ensureSemicolon(sql: string): string {
  return sql.trimEnd().endsWith(";") ? sql.trimEnd() : `${sql.trimEnd()};`;
}
