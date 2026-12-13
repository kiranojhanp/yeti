import type { Entity, Field, Namespace } from "@yeti-org/parse";
import { getEnumPhysicalValues } from "@yeti-org/parse";
import { BaseSQLGenerator } from "@yeti-org/generator";
import { SQLiteDialect } from "./dialect";
import { SQLiteTemplates } from "./templates";

export class SQLiteGenerator extends BaseSQLGenerator {
  constructor() {
    super(new SQLiteDialect(), new SQLiteTemplates());
  }

  public generateSQL(ast: Namespace[]): string {
    return `PRAGMA foreign_keys = ON;\n\n${super.generateSQL(ast)}`;
  }

  protected supportsEnums(): boolean {
    // SQLite has no enum type; enums become TEXT + CHECK constraints.
    return false;
  }

  protected supportsExpressionIndexes(): boolean {
    return true;
  }

  protected generateColumnDefinition(field: Field): string {
    const definition = super.generateColumnDefinition(field);
    const enumDef = this.enums.get(field.type.toLowerCase());

    if (!enumDef) return definition;
    if (enumDef.values.length === 0) {
      throw new Error(`Enum "${enumDef.name}" must define at least one value`);
    }

    const values = getEnumPhysicalValues(enumDef)
      .map((value) => `'${value.replace(/'/g, "''")}'`)
      .join(", ");

    return `${definition} CHECK (${this.dialect.quoteIdentifier(this.physicalFieldName(field))} IN (${values}))`;
  }

  protected createTable(entity: Entity): string {
    const columns = entity.fields.map((field) =>
      this.generateColumnDefinition(field)
    );

    // SQLite requires foreign keys to be declared inside CREATE TABLE.
    for (const field of entity.fields) {
      const fkAttr = field.attributes.find(
        (attr) => attr.name === "fk" && attr.params && attr.params.length > 0
      );
      if (!fkAttr) continue;

      // The filter above requires params to exist, so the fallback is defensive.
      /* v8 ignore start */
      const params = fkAttr.params ?? [];
      /* v8 ignore stop */
      const reference = params.find((param) => param.trim().startsWith(">"));
      if (!reference) {
        throw new Error(
          `Foreign key on "${entity.name}.${field.name}" is missing a reference (expected @fk(> table.column))`
        );
      }

      const { targetNamespace, targetTable, targetColumn } =
        this.parseForeignKeyReference(
          reference,
          `${entity.name}.${field.name}`
        );
      const target = this.resolvePhysicalReference(
        targetNamespace,
        targetTable,
        targetColumn
      );
      const options = this.parseAttributeOptions(params);
      const onDelete =
        this.normalizeReferentialAction(options.get("ondelete"), "onDelete") ??
        "SET NULL";
      const onUpdate = this.normalizeReferentialAction(
        options.get("onupdate"),
        "onUpdate"
      );

      columns.push(
        `FOREIGN KEY (${this.dialect.quoteIdentifier(this.physicalFieldName(field))}) ` +
          `REFERENCES ${this.dialect.quoteIdentifier(target.table)} ` +
          `(${this.dialect.quoteIdentifier(target.column)}) ` +
          `ON DELETE ${onDelete}` +
          (onUpdate ? ` ON UPDATE ${onUpdate}` : "")
      );
    }

    columns.push(...this.entityConstraintStatements(entity));

    return this.templates.table(
      this.dialect.quoteIdentifier(this.namespace),
      this.dialect.quoteIdentifier(this.physicalTableName(entity)),
      columns.join(",\n  ")
    );
  }

  protected generateNamespaceForeignKeySQL(_namespace: Namespace): string[] {
    // Foreign keys are inline in CREATE TABLE for SQLite.
    return [];
  }
}

export { SQLiteDialect, SQLiteTemplates };
