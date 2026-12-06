import type { TemplateProvider, FKParams } from "@yeti/generator";

export class MySQLTemplates implements TemplateProvider {
  schema(namespace: string): string {
    return `CREATE SCHEMA IF NOT EXISTS ${namespace};`;
  }

  enum(_namespace: string, _name: string, _values: string): string {
    // MySQL enums are emitted inline by MySQLGenerator.
    return "";
  }

  table(namespace: string, name: string, columns: string): string {
    return `CREATE TABLE ${namespace}.${name} (\n  ${columns}\n);`;
  }

  index(namespace: string, tableName: string, columns: string[]): string {
    return (
      `CREATE INDEX ${this.indexName(tableName, columns)} ` +
      `ON ${namespace}.${tableName} (${columns.join(", ")});`
    );
  }

  uniqueIndex(
    _namespace: string,
    tableName: string,
    fieldName: string
  ): string {
    return `CREATE UNIQUE INDEX ${this.indexName(tableName, [fieldName], "unique")} ON ${tableName} (${fieldName});`;
  }

  foreignKey(params: FKParams): string {
    const onDelete = params.onDelete ?? "SET NULL";
    const onUpdate = params.onUpdate ? ` ON UPDATE ${params.onUpdate}` : "";

    return (
      `ALTER TABLE ${params.namespace}.${params.tableName} ` +
      `ADD CONSTRAINT ${params.fieldName} ` +
      `FOREIGN KEY (${params.fieldName}) ` +
      `REFERENCES ${params.targetNamespace}.${params.targetTable} (${params.targetColumn}) ` +
      `ON DELETE ${onDelete}${onUpdate};`
    );
  }

  private indexName(
    tableName: string,
    columns: string[],
    suffix = "idx"
  ): string {
    const base = `${tableName}_${columns.join("_")}`
      .replace(/`/g, "")
      .replace(/[^A-Za-z0-9_]/g, "_");
    return `\`${base}_${suffix}\``;
  }
}
