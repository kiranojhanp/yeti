import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { getEnumPhysicalValues } from "@yeti-org/parse";
import { BaseSQLGenerator } from "@yeti-org/generator";
import { MSSQLDialect } from "./dialect";
import { MSSQLTemplates } from "./templates";

export class MSSQLGenerator extends BaseSQLGenerator {
  constructor() {
    super(new MSSQLDialect(), new MSSQLTemplates());
  }

  protected supportsEnums(): boolean {
    // SQL Server has no enum type; enums become NVARCHAR + CHECK.
    return false;
  }

  protected supportsComments(): boolean {
    // Comments are emitted as extended properties below.
    return false;
  }

  protected generateNamespaceStructureSQL(namespace: Namespace): string[] {
    return [
      ...super.generateNamespaceStructureSQL(namespace),
      ...this.extendedPropertyStatements(namespace),
    ];
  }

  protected generateColumnDefinition(field: Field): string {
    const enumDef = this.enums.get(field.type.toLowerCase());

    if (!enumDef) {
      return super.generateColumnDefinition(field);
    }

    if (enumDef.values.length === 0) {
      throw new Error(`Enum "${enumDef.name}" must define at least one value`);
    }

    const name = this.dialect.quoteIdentifier(this.physicalFieldName(field));
    const parts = [name, "NVARCHAR(255)"];

    for (const attr of field.attributes) {
      const constraint = this.dialect.generateConstraint(attr, field.type);
      if (constraint) parts.push(constraint);
    }

    parts.push(
      `CHECK (${name} IN (${getEnumPhysicalValues(enumDef)
        .map((value) => quoteString(value))
        .join(", ")}))`
    );

    if (field.nullability === "not_null") {
      parts.push("NOT NULL");
    }

    return parts.join(" ");
  }

  private extendedPropertyStatements(namespace: Namespace): string[] {
    const statements: string[] = [];
    const schema = namespace.name;

    for (const entity of namespace.entities) {
      const table = this.physicalTableName(entity);
      const tableNote =
        getAttributeParam(entity.attributes, "note") ?? entity.docComment;

      if (tableNote) {
        statements.push(extendedPropertyStatement(tableNote, schema, table));
      }

      for (const field of entity.fields) {
        const note =
          getAttributeParam(field.attributes, "note") ?? field.docComment;
        if (!note) continue;

        statements.push(
          extendedPropertyStatement(
            note,
            schema,
            table,
            this.physicalFieldName(field)
          )
        );
      }
    }

    return statements.length > 0 ? [...statements, ""] : [];
  }
}

export { MSSQLDialect, MSSQLTemplates };

function getAttributeParam(
  attributes: Attribute[] | undefined,
  name: string
): string | undefined {
  return attributes?.find((attribute) => attribute.name.toLowerCase() === name)
    ?.params?.[0];
}

function quoteString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function extendedPropertyStatement(
  value: string,
  schema: string,
  table: string,
  column?: string
): string {
  const escapedValue = value.replace(/'/g, "''");
  const escapedSchema = schema.replace(/'/g, "''");
  const escapedTable = table.replace(/'/g, "''");
  const lines = [
    "EXEC sp_addextendedproperty",
    "  @name = N'MS_Description',",
    `  @value = N'${escapedValue}',`,
    `  @level0type = N'SCHEMA', @level0name = N'${escapedSchema}',`,
    `  @level1type = N'TABLE', @level1name = N'${escapedTable}'${
      column ? "," : ";"
    }`,
  ];

  if (column) {
    lines.push(
      `  @level2type = N'COLUMN', @level2name = N'${column.replace(/'/g, "''")}';`
    );
  }

  return lines.join("\n");
}
