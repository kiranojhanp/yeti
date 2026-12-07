import type {
  TemplateProvider,
  FKParams,
  CompositeFKParams,
  IndexColumn,
  IndexOptions,
} from "@yeti-org/generator";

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
    columns: IndexColumn[],
    options: IndexOptions = {}
  ): string {
    const suffix = options.fulltext ? "fts_idx" : "idx";
    const name = options.name
      ? `"${options.name.replace(/"/g, '""')}"`
      : `"${this.indexName(tableName, columns, suffix)}"`;
    const type = options.type?.toLowerCase();
    const accessMethod = options.fulltext
      ? type === "gin" || type === "gist"
        ? type
        : "gin"
      : type;
    const using =
      accessMethod && INDEX_TYPES.has(accessMethod)
        ? ` USING ${accessMethod.toUpperCase()}`
        : "";
    const columnList = options.fulltext
      ? fullTextExpression(columns, options.language)
      : columns
          .map((column) => {
            const sort = column.sort ?? options.sort;
            return `${column.sql}${sort ? ` ${sort.toUpperCase()}` : ""}`;
          })
          .join(", ");
    const where = options.where ? ` WHERE ${options.where}` : "";

    return `CREATE INDEX ${name} ON ${namespace}.${tableName}${using} (${columnList})${where};`;
  }

  indexName(tableName: string, columns: IndexColumn[], suffix = "idx"): string {
    const base =
      `${tableName}_${columns.map((column) => column.name).join("_")}`
        .replace(/"/g, "")
        .replace(/[^A-Za-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "");
    return `${base}_${suffix}`;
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

function fullTextExpression(columns: IndexColumn[], language?: string): string {
  const config = `'${(language ?? "english").replace(/'/g, "''")}'`;

  if (columns.length === 1) {
    return `to_tsvector(${config}, ${columns[0].sql}::text)`;
  }

  const document = columns
    .map((column) => `COALESCE(${column.sql}::text, '')`)
    .join(" || ' ' || ");
  return `to_tsvector(${config}, ${document})`;
}

function ensureSemicolon(sql: string): string {
  return sql.trimEnd().endsWith(";") ? sql.trimEnd() : `${sql.trimEnd()};`;
}
