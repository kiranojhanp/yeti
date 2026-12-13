import type { IndexColumn, SQLDialect, TemplateProvider } from "./types";
import type {
  Attribute,
  CompositeType,
  Entity,
  Enum,
  Field,
  Namespace,
  RelationInfo,
  View,
} from "@yeti-org/parse";
import {
  analyzeRelations,
  collectCompositeTypes,
  expandManyToMany,
  expandPartials,
  expandRefs,
  getCompositeForeignKeys,
  getEntityAttributes,
  getEnumPhysicalValues,
  parseIndexColumns,
  resolveTypeAliases,
  splitAttributeParams,
  type CompositeForeignKey,
} from "@yeti-org/parse";
import { indexOptions, isAutoincrement } from "./constraint";
import { validationChecks } from "./checks";

/**
 * Abstract base class for SQL generators
 * Handles common logic while allowing dialect-specific customization
 */
export abstract class BaseSQLGenerator {
  protected namespace: string = "";
  protected enums: Map<string, Enum> = new Map();
  protected compositeTypes: Map<string, CompositeType> = new Map();
  protected relations: Set<Field> = new Set();
  protected entityIndex: Map<string, Map<string, Entity>> = new Map();
  private relationCache = new WeakMap<Namespace, Map<Field, RelationInfo>>();
  private relationFromCache = new WeakMap<Entity, Map<string, RelationInfo>>();
  private fieldIndexCache = new WeakMap<Entity, Map<string, Field>>();
  private physicalTableCache = new WeakMap<Entity, string>();
  private physicalFieldCache = new WeakMap<Field, string>();
  private currentRelations: Map<Field, RelationInfo> = new Map();

  constructor(
    protected readonly dialect: SQLDialect,
    protected readonly templates: TemplateProvider
  ) {}

  // --- Public API ---
  public generateSQL(ast: Namespace[]): string {
    this.relationCache = new WeakMap();
    this.relationFromCache = new WeakMap();
    this.fieldIndexCache = new WeakMap();
    this.physicalTableCache = new WeakMap();
    this.physicalFieldCache = new WeakMap();

    const expanded = resolveTypeAliases(
      expandManyToMany(expandRefs(expandPartials(ast).ast).ast).ast
    ).ast;

    this.entityIndex = new Map(
      expanded.map((namespace) => [
        namespace.name,
        new Map(namespace.entities.map((entity) => [entity.name, entity])),
      ])
    );

    const sqlParts: string[] = [];

    // First pass: schemas, enums, tables, indexes, and comments.
    for (const namespace of expanded) {
      sqlParts.push(...this.generateNamespaceStructureSQL(namespace));
    }

    // Second pass: foreign keys. Doing this globally lets a table reference a
    // table in a namespace that is declared later in the schema.
    for (const namespace of expanded) {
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
    const values = this.formatEnumValues(getEnumPhysicalValues(enumDef));
    const qNamespace = this.dialect.quoteIdentifier(this.namespace);
    const qName = this.dialect.quoteIdentifier(enumDef.name);
    return this.templates.enum(qNamespace, qName, values);
  }

  protected createCompositeType(composite: CompositeType): string {
    if (!this.supportsCompositeTypes() || !this.templates.compositeType) {
      throw new Error(
        `Composite types are not supported by ${this.dialect.name}`
      );
    }

    if (composite.fields.length === 0) {
      throw new Error(
        `Composite type "${composite.name}" must define at least one field`
      );
    }

    const fields = composite.fields.map(
      (field) =>
        `${this.dialect.quoteIdentifier(this.physicalFieldName(field))} ${this.resolveFieldType(field)}`
    );
    const qNamespace = this.dialect.quoteIdentifier(this.namespace);
    const qName = this.dialect.quoteIdentifier(composite.name);
    return this.templates.compositeType(
      qNamespace,
      qName,
      fields.join(",\n  ")
    );
  }

  protected createView(view: View): string | undefined {
    if (!view.sql || !this.supportsViews() || !this.templates.view) {
      return undefined;
    }

    const qNamespace = this.dialect.quoteIdentifier(this.namespace);
    const physical =
      this.getAttributeParam(view.attributes, "map") ?? view.name;
    const qName = this.dialect.quoteIdentifier(physical);
    return this.templates.view(qNamespace, qName, view.sql.trim());
  }

  protected createTable(entity: Entity): string {
    const columns = entity.fields
      .filter((field) => !this.relations.has(field))
      .map((field) => this.generateColumnDefinition(field));

    columns.push(...this.entityConstraintStatements(entity));

    const qNamespace = this.dialect.quoteIdentifier(this.namespace);
    const qName = this.dialect.quoteIdentifier(this.physicalTableName(entity));
    return this.templates.table(qNamespace, qName, columns.join(",\n  "));
  }

  protected createIndexes(entity: Entity): string[] {
    const fieldIndexes = entity.fields
      .filter((field) => !this.relations.has(field))
      .flatMap((field) => this.generateFieldIndexes(entity, field));

    const entityIndexes = getEntityAttributes(entity)
      .filter((attr) => attr.name.toLowerCase() === "index")
      .flatMap((attr) => {
        const columns = this.buildIndexColumns(entity, attr);
        if (columns.length === 0) return [];
        return this.createIndexStatement(entity, attr, columns);
      });

    return [...fieldIndexes, ...entityIndexes];
  }

  private buildIndexColumns(entity: Entity, attr: Attribute): IndexColumn[] {
    return parseIndexColumns(attr).map((column) => {
      if (column.expression) {
        return {
          name: column.name,
          sql: column.name,
          expression: true,
          sort: column.sort,
        };
      }

      const physical = this.resolvePhysicalFieldName(entity, column.name);
      return {
        name: physical,
        sql: this.dialect.quoteIdentifier(physical),
        sort: column.sort,
      };
    });
  }

  private createIndexStatement(
    entity: Entity,
    attr: Attribute,
    columns: IndexColumn[]
  ): string[] {
    const options = indexOptions(attr);

    if (options.fulltext && !this.supportsFullTextIndexes()) {
      throw new Error(
        `Full-text indexes are not supported by ${this.dialect.name}`
      );
    }

    if (
      columns.some((column) => column.expression) &&
      !this.supportsExpressionIndexes()
    ) {
      throw new Error(
        `Expression indexes are not supported by ${this.dialect.name}`
      );
    }

    return [
      this.templates.index(
        this.dialect.quoteIdentifier(this.namespace),
        this.dialect.quoteIdentifier(this.physicalTableName(entity)),
        columns,
        options
      ),
    ];
  }

  protected createForeignKeys(entity: Entity): string[] {
    const fieldForeignKeys = entity.fields
      .filter((field) => !this.relations.has(field))
      .flatMap((field) => this.generateFieldForeignKeys(entity, field));
    const compositeForeignKeys = getCompositeForeignKeys(entity).map(
      (foreignKey) => this.createCompositeForeignKey(entity, foreignKey)
    );

    return [...fieldForeignKeys, ...compositeForeignKeys];
  }

  private createCompositeForeignKey(
    entity: Entity,
    foreignKey: CompositeForeignKey
  ): string {
    if (!this.templates.compositeForeignKey) {
      throw new Error(
        `Composite foreign keys are not supported by ${this.dialect.name}`
      );
    }

    const targetNamespace = this.resolveReferenceNamespace(
      foreignKey.targetNamespace,
      foreignKey.targetTable
    );
    const targetEntity = this.entityIndex
      .get(targetNamespace)
      ?.get(foreignKey.targetTable);

    const localFields = this.fieldsByName(entity);
    const targetFields = targetEntity
      ? this.fieldsByName(targetEntity)
      : undefined;

    const localColumns = foreignKey.localColumns.map((column) => {
      const field = localFields.get(column);
      return field ? this.physicalFieldName(field) : column;
    });
    const targetColumns = foreignKey.targetColumns.map((column) => {
      const field = targetFields?.get(column);
      return field ? this.physicalFieldName(field) : column;
    });
    const constraintName =
      foreignKey.name ??
      `${this.physicalTableName(entity)}_${localColumns.join("_")}_fkey`;

    return this.templates.compositeForeignKey({
      namespace: this.dialect.quoteIdentifier(this.namespace),
      tableName: this.dialect.quoteIdentifier(this.physicalTableName(entity)),
      constraintName: this.dialect.quoteIdentifier(constraintName),
      columns: localColumns.map((column) =>
        this.dialect.quoteIdentifier(column)
      ),
      targetNamespace: this.dialect.quoteIdentifier(targetNamespace),
      targetTable: this.dialect.quoteIdentifier(
        targetEntity
          ? this.physicalTableName(targetEntity)
          : foreignKey.targetTable
      ),
      targetColumns: targetColumns.map((column) =>
        this.dialect.quoteIdentifier(column)
      ),
      onDelete: this.normalizeReferentialAction(
        foreignKey.onDelete,
        "onDelete"
      ),
      onUpdate: this.normalizeReferentialAction(
        foreignKey.onUpdate,
        "onUpdate"
      ),
    });
  }

  // --- Protected Helper Methods ---
  protected generateNamespaceStructureSQL(namespace: Namespace): string[] {
    this.initializeNamespace(namespace);

    return [
      this.createSchema(namespace.name),
      "",
      ...this.generateCompositeTypeStatements(namespace),
      ...this.generateEnumStatements(namespace.enums),
      ...this.generateTableStatements(namespace.entities),
      ...this.generateViewStatements(namespace.views ?? []),
      ...this.generateCommentStatements(namespace),
    ];
  }

  protected generateNamespaceForeignKeySQL(namespace: Namespace): string[] {
    this.initializeNamespace(namespace);
    return this.generateForeignKeyStatements(namespace.entities);
  }

  protected generateColumnDefinition(field: Field): string {
    const parts = [
      this.dialect.quoteIdentifier(this.physicalFieldName(field)),
      this.resolveFieldType(field),
    ];
    const constraintType = this.hasAutoincrement(field) ? "serial" : field.type;

    field.attributes.forEach((attr) => {
      const constraint = this.dialect.generateConstraint(attr, constraintType);
      if (constraint) parts.push(constraint);
    });

    if (field.nullability === "not_null") {
      parts.push("NOT NULL");
    }

    return parts.join(" ");
  }

  // --- Abstract Methods for Dialect-Specific Behavior ---
  protected abstract supportsEnums(): boolean;

  protected supportsComments(): boolean {
    return false;
  }

  protected supportsCompositeTypes(): boolean {
    return false;
  }

  protected supportsViews(): boolean {
    return true;
  }

  protected supportsExpressionIndexes(): boolean {
    return false;
  }

  protected supportsFullTextIndexes(): boolean {
    return false;
  }

  // --- Name helpers ---
  protected physicalTableName(entity: Entity): string {
    const cached = this.physicalTableCache.get(entity);
    if (cached !== undefined) return cached;

    const name =
      this.getAttributeParam(getEntityAttributes(entity), "map") ?? entity.name;
    this.physicalTableCache.set(entity, name);
    return name;
  }

  protected physicalFieldName(field: Field): string {
    const cached = this.physicalFieldCache.get(field);
    if (cached !== undefined) return cached;

    const name = this.getAttributeParam(field.attributes, "map") ?? field.name;
    this.physicalFieldCache.set(field, name);
    return name;
  }

  protected resolvePhysicalFieldName(entity: Entity, name: string): string {
    const field = this.fieldsByName(entity).get(name);
    return field ? this.physicalFieldName(field) : name;
  }

  protected resolvePhysicalReference(
    targetNamespace: string,
    targetTable: string,
    targetColumn: string
  ): { table: string; column: string } {
    const targetEntity = this.entityIndex
      .get(targetNamespace)
      ?.get(targetTable);

    if (!targetEntity) {
      return { table: targetTable, column: targetColumn };
    }

    const targetField = this.fieldsByName(targetEntity).get(targetColumn);

    return {
      table: this.physicalTableName(targetEntity),
      column: targetField ? this.physicalFieldName(targetField) : targetColumn,
    };
  }

  private getAttributeParam(
    attributes: Attribute[] | undefined,
    name: string
  ): string | undefined {
    const attr = attributes?.find(
      (candidate) => candidate.name.toLowerCase() === name
    );
    return attr?.params?.[0];
  }

  protected entityConstraintStatements(entity: Entity): string[] {
    const constraints: string[] = [];

    for (const attr of getEntityAttributes(entity)) {
      const name = attr.name.toLowerCase();
      const { positional, options } = splitAttributeParams(attr);
      const constraintName = options.map ?? options.name;
      const prefix = constraintName
        ? `CONSTRAINT ${this.dialect.quoteIdentifier(constraintName)} `
        : "";

      if (name === "primary_key" && positional.length > 0) {
        constraints.push(
          `${prefix}PRIMARY KEY (${this.quoteColumns(
            positional.map((column) =>
              this.resolvePhysicalFieldName(entity, column)
            )
          )})`
        );
      } else if (name === "unique" && positional.length > 0) {
        constraints.push(
          `${prefix}UNIQUE (${this.quoteColumns(
            positional.map((column) =>
              this.resolvePhysicalFieldName(entity, column)
            )
          )})`
        );
      } else if (name === "check" && positional[0]) {
        constraints.push(`${prefix}CHECK (${positional[0]})`);
      }
    }

    for (const check of validationChecks(entity, {
      dialect: this.dialect,
      tableName: this.physicalTableName(entity),
      columnName: (field) => this.physicalFieldName(field),
    })) {
      constraints.push(
        `CONSTRAINT ${this.dialect.quoteIdentifier(check.name)} CHECK (${check.expression})`
      );
    }

    for (const field of entity.fields) {
      for (const attr of field.attributes) {
        if (attr.name.toLowerCase() !== "check") continue;
        const { positional, options } = splitAttributeParams(attr);
        if (!positional[0]) continue;

        const constraintName =
          options.map ??
          options.name ??
          `${this.physicalTableName(entity)}_${this.physicalFieldName(field)}_check`;

        constraints.push(
          `CONSTRAINT ${this.dialect.quoteIdentifier(constraintName)} CHECK (${positional[0]})`
        );
      }
    }

    return constraints;
  }

  private quoteColumns(columns: string[]): string {
    return columns
      .map((column) => this.dialect.quoteIdentifier(column))
      .join(", ");
  }

  // --- Private Helper Methods ---
  private initializeNamespace(namespace: Namespace): void {
    this.namespace = namespace.name;
    this.enums.clear();
    namespace.enums.forEach((enum_) => {
      // Enum type references are case-insensitive in Yeti.
      this.enums.set(enum_.name.toLowerCase(), enum_);
    });
    this.compositeTypes = collectCompositeTypes(namespace);
    this.currentRelations = this.relationMap(namespace);
    this.relations = new Set(this.currentRelations.keys());
  }

  private relationMap(namespace: Namespace): Map<Field, RelationInfo> {
    let relations = this.relationCache.get(namespace);
    if (!relations) {
      relations = analyzeRelations(namespace);
      this.relationCache.set(namespace, relations);
    }
    return relations;
  }

  private relationFrom(entity: Entity): Map<string, RelationInfo> {
    let relations = this.relationFromCache.get(entity);
    if (relations) return relations;

    relations = new Map();
    for (const field of entity.fields) {
      const relation = this.currentRelations.get(field);
      if (relation?.from) relations.set(relation.from, relation);
    }
    this.relationFromCache.set(entity, relations);
    return relations;
  }

  private fieldsByName(entity: Entity): Map<string, Field> {
    let fields = this.fieldIndexCache.get(entity);
    if (!fields) {
      fields = new Map(entity.fields.map((field) => [field.name, field]));
      this.fieldIndexCache.set(entity, fields);
    }
    return fields;
  }

  private generateCompositeTypeStatements(namespace: Namespace): string[] {
    const composites = (namespace.types ?? []).filter(
      (type): type is CompositeType => type.kind === "composite"
    );

    if (composites.length === 0) return [];

    return composites.flatMap((composite) => [
      this.createCompositeType(composite),
      "",
    ]);
  }

  private generateEnumStatements(enums: Enum[]): string[] {
    if (!this.supportsEnums() || enums.length === 0) return [];

    return enums.flatMap((enum_) => {
      if (enum_.values.length === 0) {
        throw new Error(`Enum "${enum_.name}" must define at least one value`);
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

  private generateViewStatements(views: View[]): string[] {
    const statements = views.flatMap((view) => {
      const sql = this.createView(view);
      return sql ? [sql, ""] : [];
    });

    return statements;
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

  private generateCommentStatements(namespace: Namespace): string[] {
    if (!this.supportsComments()) return [];

    const statements: string[] = [];
    const qNamespace = this.dialect.quoteIdentifier(namespace.name);

    for (const entity of namespace.entities) {
      const qTable = this.dialect.quoteIdentifier(
        this.physicalTableName(entity)
      );
      const tableNote =
        this.getAttributeParam(getEntityAttributes(entity), "note") ??
        entity.docComment;

      if (tableNote) {
        statements.push(
          `COMMENT ON TABLE ${qNamespace}.${qTable} IS ${this.quoteString(tableNote)};`
        );
      }

      for (const field of entity.fields) {
        if (this.relations.has(field)) continue;

        const fieldNote =
          this.getAttributeParam(field.attributes, "note") ?? field.docComment;
        if (!fieldNote) continue;

        const qField = this.dialect.quoteIdentifier(
          this.physicalFieldName(field)
        );
        statements.push(
          `COMMENT ON COLUMN ${qNamespace}.${qTable}.${qField} IS ${this.quoteString(fieldNote)};`
        );
      }
    }

    return statements.length > 0 ? [...statements, ""] : [];
  }

  private quoteString(value: string): string {
    return `'${value.replace(/'/g, "''")}'`;
  }

  private generateFieldIndexes(entity: Entity, field: Field): string[] {
    // @unique is handled inline by dialect.generateConstraint().
    // @index emits a standalone CREATE INDEX statement.
    return field.attributes
      .filter((attr) => attr.name.toLowerCase() === "index")
      .flatMap((attr) => {
        const physical = this.physicalFieldName(field);
        const columns: IndexColumn[] = [
          {
            name: physical,
            sql: this.dialect.quoteIdentifier(physical),
          },
        ];
        return this.createIndexStatement(entity, attr, columns);
      });
  }

  private generateFieldForeignKeys(entity: Entity, field: Field): string[] {
    return field.attributes
      .filter(
        (attr) =>
          attr.name.toLowerCase() === "fk" &&
          /* v8 ignore start -- params is required by the Attribute type, and validationChecks reads it before this filter runs */
          attr.params &&
          /* v8 ignore stop */
          attr.params.length > 0
      )
      .map((attr) => {
        /* v8 ignore start -- the filter above only keeps attributes with params */
        const params = attr.params ?? [];
        /* v8 ignore stop */
        const reference = params.find((param) => param.trim().startsWith(">"));

        if (!reference) {
          throw new Error(
            `Foreign key on "${entity.name}.${field.name}" is missing a reference (expected @fk(> table.column))`
          );
        }

        return this.parseForeignKey(entity, field, reference, params);
      });
  }

  private parseForeignKey(
    entity: Entity,
    field: Field,
    reference: string,
    params: string[] = []
  ): string {
    const { targetNamespace, targetTable, targetColumn } =
      this.parseForeignKeyReference(reference, `${entity.name}.${field.name}`);
    const target = this.resolvePhysicalReference(
      targetNamespace,
      targetTable,
      targetColumn
    );

    const options = this.parseAttributeOptions(params);
    const relation = this.relationFrom(entity).get(field.name);
    const constraintName =
      relation?.map ??
      options.get("map") ??
      options.get("name") ??
      this.physicalFieldName(field);

    // Pre-quote all identifiers before passing to the template.
    return this.templates.foreignKey({
      namespace: this.dialect.quoteIdentifier(this.namespace),
      tableName: this.dialect.quoteIdentifier(this.physicalTableName(entity)),
      fieldName: this.dialect.quoteIdentifier(this.physicalFieldName(field)),
      constraintName: this.dialect.quoteIdentifier(constraintName),
      targetNamespace: this.dialect.quoteIdentifier(targetNamespace),
      targetTable: this.dialect.quoteIdentifier(target.table),
      targetColumn: this.dialect.quoteIdentifier(target.column),
      onDelete: this.normalizeReferentialAction(
        relation?.onDelete ?? options.get("ondelete"),
        "onDelete"
      ),
      onUpdate: this.normalizeReferentialAction(
        relation?.onUpdate ?? options.get("onupdate"),
        "onUpdate"
      ),
    });
  }

  protected resolveReferenceNamespace(
    targetNamespace: string | undefined,
    targetTable: string
  ): string {
    if (targetNamespace) return targetNamespace;

    if (this.entityIndex.get(this.namespace)?.has(targetTable)) {
      return this.namespace;
    }

    // Unqualified references can point at an imported entity when the name is
    // unique across the project.
    const matches = [...this.entityIndex.entries()].filter(([, entities]) =>
      entities.has(targetTable)
    );
    return matches.length === 1 ? matches[0]![0] : this.namespace;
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
    const targetTable = parts.length === 3 ? parts[1]! : parts[0]!;
    return {
      targetNamespace:
        parts.length === 3
          ? parts[0]!
          : this.resolveReferenceNamespace(undefined, targetTable),
      targetTable,
      targetColumn: parts.length === 3 ? parts[2]! : parts[1]!,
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

  private resolveFieldType(field: Field): string {
    const native = this.resolveNativeType(field);

    if (native) {
      let resolved = native;

      if (field.isArray) {
        if (!this.dialect.supportsArrays) {
          throw new Error(`Arrays are not supported by ${this.dialect.name}`);
        }
        resolved += "[]";
      }

      return resolved;
    }

    const normalized = field.type.toLowerCase();
    const autoincrement = this.hasAutoincrement(field);

    if (autoincrement) {
      let serial: string | undefined;

      if (normalized === "bigint") {
        serial =
          this.dialect.typeMap.get("bigserial") ?? this.dialect.serialType;
      } else if (normalized === "smallint") {
        serial =
          this.dialect.typeMap.get("smallserial") ?? this.dialect.serialType;
      } else if (
        normalized === "integer" ||
        normalized === "int" ||
        normalized === "serial"
      ) {
        serial = this.dialect.serialType;
      }

      if (serial) {
        if (field.isArray) {
          throw new Error(`Arrays are not supported by ${this.dialect.name}`);
        }
        return serial;
      }
    }

    let resolved: string;

    if (normalized === "serial") {
      resolved = this.dialect.serialType;
    } else {
      const enumDef = this.enums.get(normalized);
      const composite = this.compositeTypes.get(normalized);
      if (enumDef) {
        resolved = this.supportsEnums()
          ? `${this.dialect.quoteIdentifier(this.namespace)}.${this.dialect.quoteIdentifier(enumDef.name)}`
          : this.dialect.typeMap.get("enum") || "VARCHAR(255)";
      } else if (composite) {
        resolved = `${this.dialect.quoteIdentifier(this.namespace)}.${this.dialect.quoteIdentifier(composite.name)}`;
      } else {
        resolved =
          this.dialect.typeMap.get(normalized) || field.type.toUpperCase();
      }
    }

    if (field.typeArgs && field.typeArgs.length > 0) {
      // Replace any default parameter list from the type map (e.g. VARCHAR(255))
      // with the explicit arguments from the schema.
      resolved = resolved.replace(/\([^)]*\)$/, "");
      resolved += `(${field.typeArgs.join(", ")})`;
    }

    if (field.isArray) {
      if (!this.dialect.supportsArrays) {
        throw new Error(`Arrays are not supported by ${this.dialect.name}`);
      }
      resolved += "[]";
    }

    return resolved;
  }

  private formatEnumValues(values: string[]): string {
    return values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  }

  private hasAutoincrement(field: Field): boolean {
    return field.attributes.some(
      (attr) =>
        attr.name.toLowerCase() === "default" &&
        isAutoincrement(attr.params[0] ?? "")
    );
  }

  private resolveNativeType(field: Field): string | undefined {
    const attr = field.attributes.find((candidate) =>
      candidate.name.toLowerCase().startsWith("db.")
    );
    if (!attr) return undefined;

    const key = attr.name.slice(3).toLowerCase();
    const base = this.dialect.nativeTypeMap.get(key);
    if (!base) return undefined;

    const { positional } = splitAttributeParams(attr);
    return positional.length > 0 ? `${base}(${positional.join(", ")})` : base;
  }
}
