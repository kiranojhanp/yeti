import type { TemplateProvider, FKParams } from "@yeti/generator";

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
      .replace(/[\[\]]/g, "")
      .replace(/[^A-Za-z0-9_]/g, "_");
    return `[${base}_${suffix}]`;
  }
}
