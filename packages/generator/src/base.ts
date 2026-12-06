import type { SQLDialect, TemplateProvider } from "./types";
import type { Entity, Enum, Field, Namespace } from "@yeti/parse";

/**
 * Abstract base class for SQL generators
 * Handles common logic while allowing dialect-specific customization
 */
export abstract class BaseSQLGenerator {
  protected namespace: string = "";
  protected enums: Map<string, Enum> = new Map();

  constructor(
    protected readonly dialect: SQLDialect,
    protected readonly templates: TemplateProvider
  ) {}

  // --- Public API ---
  public generateSQL(ast: Namespace[]): string {
    const sqlParts: string[] = [];

    // First pass: schemas, enums, tables, and indexes.
    for (const namespace of ast) {
      sqlParts.push(...this.generateNamespaceStructureSQL(namespace));
    }

    // Second pass: foreign keys. Doing this globally lets a table reference a
    // table in a namespace that is declared later in the schema.
    for (const namespace of ast) {
      sqlParts.push(...this.generateNamespaceForeignKeySQL(namespace));
    }

    return sqlParts.join("\n");
  }

  // --- Protected Template Methods ---
  protected createSchema(namespace: string): string {
    const qNamespace = this.dialect.quoteIdentifier(namespace);
    return this.templates.schema(qNamespace);
  }

  protected createEnum(enumDef: Enum): string {
    const values = this.formatEnumValues(enumDef.values);
    const qNamespace = this.dialect.quoteIdentifier(this.namespace);
    const qName = this.dialect.quoteIdentifier(enumDef.name);
    return this.templates.enum(qNamespace, qName, values);
  }

  protected createTable(entity: Entity): string {
    const columns = entity.fields
      .map((field) => this.generateColumnDefinition(field))
      .join(",\n  ");

    const qNamespace = this.dialect.quoteIdentifier(this.namespace);
    const qName = this.dialect.quoteIdentifier(entity.name);
    return this.templates.table(qNamespace, qName, columns);
  }

  protected createIndexes(entity: Entity): string[] {
    return entity.fields.flatMap((field) =>
      this.generateFieldIndexes(entity.name, field)
    );
  }

  protected createForeignKeys(entity: Entity): string[] {
    return entity.fields.flatMap((field) =>
      this.generateFieldForeignKeys(entity.name, field)
    );
  }

  // --- Protected Helper Methods ---
  protected generateNamespaceStructureSQL(namespace: Namespace): string[] {
    this.initializeNamespace(namespace);

    return [
      this.createSchema(namespace.name),
      "",
      ...this.generateEnumStatements(namespace.enums),
      ...this.generateTableStatements(namespace.entities),
    ];
  }

  protected generateNamespaceForeignKeySQL(namespace: Namespace): string[] {
    this.initializeNamespace(namespace);
    return this.generateForeignKeyStatements(namespace.entities);
  }

  protected generateColumnDefinition(field: Field): string {
    const parts = [
      this.dialect.quoteIdentifier(field.name),
      this.resolveFieldType(field.type),
    ];

    field.attributes.forEach((attr) => {
      const constraint = this.dialect.generateConstraint(attr, field.type);
      if (constraint) parts.push(constraint);
    });

    return parts.join(" ");
  }

  // --- Abstract Methods for Dialect-Specific Behavior ---
  protected abstract supportsEnums(): boolean;

  // --- Private Helper Methods ---
  private initializeNamespace(namespace: Namespace): void {
    this.namespace = namespace.name;
    this.enums.clear();
    namespace.enums.forEach((enum_) => {
      // Enum type references are case-insensitive in Yeti.
      this.enums.set(enum_.name.toLowerCase(), enum_);
    });
  }

  private generateEnumStatements(enums: Enum[]): string[] {
    if (!this.supportsEnums() || enums.length === 0) return [];

    return enums.flatMap((enum_) => {
      if (enum_.values.length === 0) {
        throw new Error(
          `Enum "${enum_.name}" must define at least one value`
        );
      }
      return [this.createEnum(enum_), ""];
    });
  }

  private generateTableStatements(entities: Entity[]): string[] {
    return entities.flatMap((entity) => [
      this.createTable(entity),
      "",
      ...this.generateTableIndexes(entity),
    ]);
  }

  private generateTableIndexes(entity: Entity): string[] {
    const indexes = this.createIndexes(entity);
    return indexes.length > 0 ? [...indexes, ""] : [];
  }

  private generateForeignKeyStatements(entities: Entity[]): string[] {
    return entities.flatMap((entity) => {
      const foreignKeys = this.createForeignKeys(entity);
      return foreignKeys.length > 0 ? [...foreignKeys, ""] : [];
    });
  }

  private generateFieldIndexes(tableName: string, field: Field): string[] {
    // @unique is handled inline by dialect.generateConstraint().
    // @index emits a standalone CREATE INDEX statement.
    return field.attributes
      .filter((attr) => attr.name === "index")
      .map(() =>
        this.templates.index(
          this.dialect.quoteIdentifier(this.namespace),
          this.dialect.quoteIdentifier(tableName),
          this.dialect.quoteIdentifier(field.name)
        )
      );
  }

  private generateFieldForeignKeys(tableName: string, field: Field): string[] {
    return field.attributes
      .filter(
        (attr) => attr.name === "fk" && attr.params && attr.params.length > 0
      )
      .map((attr) => {
        const params = attr.params ?? [];
        const reference = params.find((param) => param.trim().startsWith(">"));

        if (!reference) {
          throw new Error(
            `Foreign key on "${tableName}.${field.name}" is missing a reference (expected @fk(> table.column))`
          );
        }

        return this.parseForeignKey(tableName, field.name, reference, params);
      });
  }

  private parseForeignKey(
    tableName: string,
    fieldName: string,
    reference: string,
    params: string[] = []
  ): string {
    const { targetNamespace, targetTable, targetColumn } =
      this.parseForeignKeyReference(reference, `${tableName}.${fieldName}`);

    const options = this.parseAttributeOptions(params);

    // Pre-quote all identifiers before passing to the template.
    return this.templates.foreignKey({
      namespace: this.dialect.quoteIdentifier(this.namespace),
      tableName: this.dialect.quoteIdentifier(tableName),
      fieldName: this.dialect.quoteIdentifier(fieldName),
      targetNamespace: this.dialect.quoteIdentifier(targetNamespace),
      targetTable: this.dialect.quoteIdentifier(targetTable),
      targetColumn: this.dialect.quoteIdentifier(targetColumn),
      onDelete: this.normalizeReferentialAction(
        options.get("ondelete"),
        "onDelete"
      ),
      onUpdate: this.normalizeReferentialAction(
        options.get("onupdate"),
        "onUpdate"
      ),
    });
  }

  protected parseForeignKeyReference(
    reference: string,
    context?: string
  ): {
    targetNamespace: string;
    targetTable: string;
    targetColumn: string;
  } {
    const match = reference.match(
      /^>\s*([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){1,2})$/
    );
    if (!match) {
      throw new Error(
        `Invalid foreign key reference "${reference}"${context ? ` on "${context}"` : ""}. ` +
          `Expected "> table.column" or "> schema.table.column".`
      );
    }

    const parts = match[1].split(".");
    return {
      targetNamespace: parts.length === 3 ? parts[0] : this.namespace,
      targetTable: parts.length === 3 ? parts[1] : parts[0],
      targetColumn: parts.length === 3 ? parts[2] : parts[1],
    };
  }

  protected parseAttributeOptions(params: string[]): Map<string, string> {
    const options = new Map<string, string>();

    for (const param of params) {
      const match = param.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/);
      if (match) {
        options.set(match[1].toLowerCase(), match[2].trim());
      }
    }

    return options;
  }

  protected normalizeReferentialAction(
    value: string | undefined,
    optionName: string
  ): string | undefined {
    if (value === undefined) return undefined;

    const normalized = value.toLowerCase().replace(/[\s_]+/g, "");
    const actions: Record<string, string> = {
      cascade: "CASCADE",
      restrict: "RESTRICT",
      setnull: "SET NULL",
      setdefault: "SET DEFAULT",
      noaction: "NO ACTION",
    };

    const action = actions[normalized];
    if (!action) {
      throw new Error(
        `Invalid ${optionName} value "${value}". ` +
          `Expected cascade, restrict, set null, set default, or no action.`
      );
    }

    return action;
  }

  private resolveFieldType(type: string): string {
    const normalized = type.toLowerCase();

    if (normalized === "serial") {
      return this.dialect.serialType;
    }

    const enumDef = this.enums.get(normalized);
    if (enumDef) {
      return this.supportsEnums()
        ? `${this.dialect.quoteIdentifier(this.namespace)}.${this.dialect.quoteIdentifier(enumDef.name)}`
        : this.dialect.typeMap.get("enum") || "VARCHAR(255)";
    }

    return this.dialect.typeMap.get(normalized) || type.toUpperCase();
  }

  private formatEnumValues(values: string[]): string {
    return values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  }
}
