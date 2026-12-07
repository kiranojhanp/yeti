import type { Attribute, Entity, Field } from "@yeti-org/parse";
import { getEnumPhysicalValues } from "@yeti-org/parse";
import { BaseSQLGenerator } from "@yeti-org/generator";
import { MySQLDialect } from "./dialect";
import { MySQLTemplates } from "./templates";

export class MySQLGenerator extends BaseSQLGenerator {
  constructor() {
    super(new MySQLDialect(), new MySQLTemplates());
  }

  protected supportsEnums(): boolean {
    // MySQL enums are inline; no CREATE TYPE is emitted.
    return false;
  }

  protected supportsExpressionIndexes(): boolean {
    return true;
  }

  protected supportsFullTextIndexes(): boolean {
    return true;
  }

  protected generateColumnDefinition(field: Field): string {
    const enumDef = this.enums.get(field.type.toLowerCase());
    let definition: string;

    if (enumDef) {
      if (enumDef.values.length === 0) {
        throw new Error(
          `Enum "${enumDef.name}" must define at least one value`
        );
      }

      const parts = [
        this.dialect.quoteIdentifier(this.physicalFieldName(field)),
        `ENUM(${getEnumPhysicalValues(enumDef)
          .map((value) => quoteString(value))
          .join(", ")})`,
      ];

      for (const attr of field.attributes) {
        const constraint = this.dialect.generateConstraint(attr, field.type);
        if (constraint) parts.push(constraint);
      }

      if (field.nullability === "not_null") {
        parts.push("NOT NULL");
      }

      definition = parts.join(" ");
    } else {
      definition = super.generateColumnDefinition(field);
    }

    const note =
      getAttributeParam(field.attributes, "note") ?? field.docComment;
    if (note) {
      definition += ` COMMENT ${quoteString(note)}`;
    }

    return definition;
  }

  protected createTable(entity: Entity): string {
    const sql = super.createTable(entity);
    const note =
      getAttributeParam(entity.attributes, "note") ?? entity.docComment;

    return note
      ? sql.replace(/;\s*$/, ` COMMENT = ${quoteString(note)};`)
      : sql;
  }
}

export { MySQLDialect, MySQLTemplates };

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
