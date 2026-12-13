import type {
  Attribute,
  Entity,
  Enum,
  Field,
  Namespace,
  RelationInfo,
} from "@yeti-org/parse";
import {
  analyzeRelations,
  expandManyToMany,
  expandRefs,
  getCompositeForeignKeys,
  getEnumPhysicalValues,
  parseIndexColumns,
  splitAttributeParams,
} from "@yeti-org/parse";
import { indexOptions, type IndexColumn } from "@yeti-org/generator";
import {
  PostgresDialect,
  PostgresGenerator,
  PostgresTemplates,
} from "@yeti-org/pg-generator";

export interface DiffStatement {
  sql: string;
  phase: number;
  destructive?: boolean;
  description: string;
}

export interface DiffDiagnostic {
  code: string;
  message: string;
  severity: "error" | "warning";
}

export interface DiffResult {
  statements: DiffStatement[];
  diagnostics: DiffDiagnostic[];
}

const dialect = new PostgresDialect();
const indexTemplates = new PostgresTemplates();
const enumIndexCache = new WeakMap<Namespace, Map<string, Enum>>();
const physicalTableCache = new WeakMap<Entity, string>();
const physicalFieldCache = new WeakMap<Field, string>();

const PHASE = {
  dropForeignKeys: 10,
  dropIndexes: 20,
  dropConstraints: 30,
  dropColumns: 40,
  dropTables: 50,
  dropEnums: 60,
  createSchemas: 70,
  createEnums: 80,
  createTables: 90,
  renameTables: 100,
  renameColumns: 110,
  alterColumns: 120,
  addColumns: 130,
  addConstraints: 140,
  addIndexes: 150,
  addForeignKeys: 160,
  comments: 170,
} as const;

function q(identifier: string): string {
  return dialect.quoteIdentifier(identifier);
}

function quoteString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function attrParam(
  attributes: Attribute[] | undefined,
  name: string
): string | undefined {
  const attr = attributes?.find(
    (candidate) => candidate.name.toLowerCase() === name
  );
  return attr?.params?.[0];
}

function hasAttr(field: Field, name: string): boolean {
  return field.attributes.some((attr) => attr.name.toLowerCase() === name);
}

function physicalTable(entity: Entity): string {
  const cached = physicalTableCache.get(entity);
  if (cached !== undefined) return cached;
  const name = attrParam(entity.attributes, "map") ?? entity.name;
  physicalTableCache.set(entity, name);
  return name;
}

/**
 * Relation fields are graph metadata, not columns. Remove them before diffing
 * so they never produce column or constraint changes.
 */
function withoutRelations(ast: Namespace[]): Namespace[] {
  return ast.map((namespace) => {
    const relations = analyzeRelations(namespace);

    return {
      ...namespace,
      entities: namespace.entities.map((entity) => ({
        ...entity,
        attributes: [
          /* v8 ignore next -- parsers always provide an attributes array @preserve */
          ...(entity.attributes ?? []),
          ...(entity.bodyAttributes ?? []),
        ],
        bodyAttributes: [],
        fields: entity.fields.filter((field) => !relations.has(field)),
      })),
    };
  });
}

function physicalField(field: Field): string {
  const cached = physicalFieldCache.get(field);
  if (cached !== undefined) return cached;
  const name = attrParam(field.attributes, "map") ?? field.name;
  physicalFieldCache.set(field, name);
  return name;
}

function findEnum(namespace: Namespace, type: string): Enum | undefined {
  let index = enumIndexCache.get(namespace);
  if (!index) {
    index = new Map(
      namespace.enums.map((enumDef) => [enumDef.name.toLowerCase(), enumDef])
    );
    enumIndexCache.set(namespace, index);
  }
  return index.get(type.toLowerCase());
}

function nativeTypeSql(field: Field): string | undefined {
  const attr = field.attributes.find((candidate) =>
    candidate.name.toLowerCase().startsWith("db.")
  );
  if (!attr) return undefined;

  const base = dialect.nativeTypeMap.get(attr.name.slice(3).toLowerCase());
  if (!base) return undefined;

  const { positional } = splitAttributeParams(attr);
  const resolved =
    positional.length > 0 ? `${base}(${positional.join(", ")})` : base;

  return field.isArray ? `${resolved}[]` : resolved;
}

function typeSql(namespace: Namespace, field: Field): string {
  const native = nativeTypeSql(field);
  if (native) return native;

  const normalized = field.type.toLowerCase();
  let resolved: string;

  if (normalized === "serial") {
    resolved = dialect.serialType;
  } else {
    const enumDef = findEnum(namespace, field.type);
    if (enumDef) {
      resolved = `${q(namespace.name)}.${q(enumDef.name)}`;
    } else {
      resolved = dialect.typeMap.get(normalized) ?? field.type.toUpperCase();
    }
  }

  if (field.typeArgs && field.typeArgs.length > 0) {
    resolved = resolved.replace(/\([^)]*\)$/, "");
    resolved += `(${field.typeArgs.join(", ")})`;
  }

  if (field.isArray) {
    resolved += "[]";
  }

  return resolved;
}

function columnSql(namespace: Namespace, field: Field): string {
  const parts = [q(physicalField(field)), typeSql(namespace, field)];

  for (const attr of field.attributes) {
    const constraint = dialect.generateConstraint(attr, field.type);
    if (constraint) parts.push(constraint);
  }

  if (field.nullability === "not_null") {
    parts.push("NOT NULL");
  }

  return parts.join(" ");
}

function defaultConstraint(field: Field): string | null {
  const attr = field.attributes.find(
    (candidate) => candidate.name.toLowerCase() === "default"
  );
  return attr ? dialect.generateDefaultConstraint(attr.params[0]) : null;
}

function indexSignature(attr: Attribute | undefined): string | undefined {
  if (!attr) return undefined;
  const { options } = splitAttributeParams(attr);
  return [
    options.name,
    options.map,
    options.type,
    options.sort,
    options.length,
    options.clustered,
    options.where,
    options.fulltext,
    options.language,
  ].join("|");
}

interface IndexDefinition {
  name: string;
  sql: string;
  key: string;
}

function physicalFieldNamed(entity: Entity, name: string): string {
  const field = entity.fields.find((candidate) => candidate.name === name);
  return field ? physicalField(field) : name;
}

function indexDefinition(
  namespaceName: string,
  entity: Entity,
  tableName: string,
  attr: Attribute
): IndexDefinition {
  const options = indexOptions(attr);
  const columns: IndexColumn[] = parseIndexColumns(attr).map((column) => {
    if (column.expression) {
      return {
        name: column.name,
        sql: column.name,
        expression: true,
        sort: column.sort,
      };
    }

    const physical = physicalFieldNamed(entity, column.name);
    return { name: physical, sql: q(physical), sort: column.sort };
  });

  const suffix = options.fulltext ? "fts_idx" : "idx";
  const name =
    options.name ?? indexTemplates.indexName(tableName, columns, suffix);
  const sql = indexTemplates.index(
    q(namespaceName),
    q(tableName),
    columns,
    options
  );
  const key = [
    name,
    columns
      .map(
        (column) =>
          `${column.expression ? "e" : "c"}:${column.name}:${column.sort ?? ""}`
      )
      .join("\u0000"),
    options.type ?? "",
    options.sort ?? "",
    options.length ?? "",
    options.clustered ?? "",
    options.where ?? "",
    options.fulltext ?? "",
    options.language ?? "",
  ].join("|");

  return { name, sql, key };
}

function fieldIndexDefinition(
  namespaceName: string,
  field: Field,
  tableName: string,
  attr: Attribute
): IndexDefinition {
  const options = indexOptions(attr);
  const physical = physicalField(field);
  const columns: IndexColumn[] = [{ name: physical, sql: q(physical) }];
  const suffix = options.fulltext ? "fts_idx" : "idx";
  const name =
    options.name ?? indexTemplates.indexName(tableName, columns, suffix);
  const sql = indexTemplates.index(
    q(namespaceName),
    q(tableName),
    columns,
    options
  );

  return { name, sql, key: `${name}|${physical}` };
}

function fieldAttribute(field: Field, name: string): Attribute | undefined {
  return field.attributes.find((attr) => attr.name.toLowerCase() === name);
}

function fieldConstraintName(
  field: Field,
  name: "unique" | "pk",
  fallback: string
): string {
  const attr = fieldAttribute(field, name);
  /* v8 ignore if -- callers only invoke this when the attribute is present @preserve */
  if (!attr) return fallback;

  const { options } = splitAttributeParams(attr);
  return options.map ?? options.name ?? fallback;
}

function parseReference(
  reference: string
): { namespace?: string; table: string; column: string } | null {
  const match = reference.match(
    /^>\s*([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){1,2})$/
  );
  if (!match) return null;

  const parts = match[1].split(".");
  return parts.length === 3
    ? { namespace: parts[0], table: parts[1], column: parts[2] }
    : { table: parts[0], column: parts[1] };
}

function parseOptions(params: string[]): Map<string, string> {
  const options = new Map<string, string>();

  for (const param of params) {
    const match = param.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/);
    if (match) {
      options.set(match[1].toLowerCase(), match[2].trim());
    }
  }

  return options;
}

function normalizeAction(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;

  const normalized = value.toLowerCase().replace(/[\s_]+/g, "");
  const actions: Record<string, string> = {
    cascade: "CASCADE",
    restrict: "RESTRICT",
    setnull: "SET NULL",
    setdefault: "SET DEFAULT",
    noaction: "NO ACTION",
  };

  return actions[normalized];
}

function createEnumSql(namespace: string, enumDef: Enum): string {
  return `CREATE TYPE ${q(namespace)}.${q(enumDef.name)} AS ENUM (${getEnumPhysicalValues(
    enumDef
  )
    .map(quoteString)
    .join(", ")});`;
}

function constraintSignature(entity: Entity, name: string): string {
  return (
    /* v8 ignore next -- parsers always provide an attributes array @preserve */
    entity.attributes ?? []
  )
    .filter((attr) => attr.name.toLowerCase() === name)
    .map((attr) => attr.params.join(","))
    .sort()
    .join("|");
}

interface FkDefinition {
  key: string;
  namespace: string;
  sourceTablePhysical: string;
  sourceColumnsPhysical: string[];
  constraintName: string;
  targetNamespace: string;
  targetTablePhysical: string;
  targetColumnsPhysical: string[];
  onDelete: string;
  onUpdate?: string;
}

function collectForeignKeys(ast: Namespace[]): Map<string, FkDefinition> {
  const namespaces = new Map(
    ast.map((namespace) => [namespace.name, namespace])
  );
  const entityIndex = new Map<string, Map<string, Entity>>();
  const fieldIndex = new Map<string, Map<string, Map<string, Field>>>();
  const relationsByNamespace = new Map<string, Map<Field, RelationInfo>>();
  for (const namespace of ast) {
    const entities = new Map<string, Entity>();
    const fields = new Map<string, Map<string, Field>>();
    for (const entity of namespace.entities) {
      if (entities.has(entity.name)) continue;
      entities.set(entity.name, entity);
      fields.set(entity.name, new Map(entity.fields.map((f) => [f.name, f])));
    }
    entityIndex.set(namespace.name, entities);
    fieldIndex.set(namespace.name, fields);
    relationsByNamespace.set(namespace.name, analyzeRelations(namespace));
  }
  const definitions = new Map<string, FkDefinition>();

  for (const namespace of ast) {
    const relations = relationsByNamespace.get(namespace.name)!;

    for (const entity of namespace.entities) {
      const relationFrom = new Map<string, RelationInfo>();
      for (const field of entity.fields) {
        const relation = relations.get(field);
        if (relation?.from) relationFrom.set(relation.from, relation);
      }

      for (const field of entity.fields) {
        const fk = field.attributes.find(
          (attr) => attr.name.toLowerCase() === "fk"
        );
        if (!fk) continue;

        const reference = fk.params.find((param) =>
          param.trim().startsWith(">")
        );
        if (!reference) continue;

        const parsed = parseReference(reference);
        if (!parsed) continue;

        const targetNamespaceName = resolveTargetNamespace(
          entityIndex,
          namespace.name,
          parsed.namespace,
          parsed.table
        );
        if (!targetNamespaceName) continue;
        const targetNamespace = namespaces.get(targetNamespaceName);
        /* v8 ignore if -- targetNamespaceName comes from the namespace index @preserve */
        if (!targetNamespace) continue;

        const targetEntity = entityIndex
          .get(targetNamespace.name)
          ?.get(parsed.table);
        /* v8 ignore if -- resolveTargetNamespace already verified the entity @preserve */
        if (!targetEntity) continue;

        const targetField = fieldIndex
          .get(targetNamespace.name)
          ?.get(targetEntity.name)
          ?.get(parsed.column);
        if (!targetField) continue;

        const options = parseOptions(fk.params);
        const relation = relationFrom.get(field.name);
        const key = `${namespace.name}.${entity.name}.${field.name}`;

        definitions.set(key, {
          key,
          namespace: namespace.name,
          sourceTablePhysical: physicalTable(entity),
          sourceColumnsPhysical: [physicalField(field)],
          constraintName:
            relation?.map ??
            options.get("map") ??
            options.get("name") ??
            physicalField(field),
          targetNamespace: targetNamespaceName,
          targetTablePhysical: physicalTable(targetEntity),
          targetColumnsPhysical: [physicalField(targetField)],
          onDelete:
            normalizeAction(relation?.onDelete) ??
            normalizeAction(options.get("ondelete")) ??
            "SET NULL",
          onUpdate:
            normalizeAction(relation?.onUpdate) ??
            normalizeAction(options.get("onupdate")),
        });
      }

      for (const composite of getCompositeForeignKeys(entity)) {
        const targetNamespaceName = resolveTargetNamespace(
          entityIndex,
          namespace.name,
          composite.targetNamespace,
          composite.targetTable
        );
        if (!targetNamespaceName) continue;
        const targetNamespace = namespaces.get(targetNamespaceName);
        /* v8 ignore if -- targetNamespaceName comes from the namespace index @preserve */
        if (!targetNamespace) continue;

        const targetEntity = entityIndex
          .get(targetNamespace.name)
          ?.get(composite.targetTable);
        /* v8 ignore if -- resolveTargetNamespace already verified the entity @preserve */
        if (!targetEntity) continue;

        const localFields = fieldIndex.get(namespace.name)?.get(entity.name);
        const targetFields = fieldIndex
          .get(targetNamespace.name)
          ?.get(targetEntity.name);

        const sourceColumnsPhysical = composite.localColumns.map((column) => {
          const field = localFields?.get(column);
          return field ? physicalField(field) : column;
        });
        const targetColumnsPhysical = composite.targetColumns.map((column) => {
          const field = targetFields?.get(column);
          return field ? physicalField(field) : column;
        });
        const constraintName =
          composite.name ??
          `${physicalTable(entity)}_${sourceColumnsPhysical.join("_")}_fkey`;
        const key = `${namespace.name}.${entity.name}.${constraintName}`;

        definitions.set(key, {
          key,
          namespace: namespace.name,
          sourceTablePhysical: physicalTable(entity),
          sourceColumnsPhysical,
          constraintName,
          targetNamespace: targetNamespaceName,
          targetTablePhysical: physicalTable(targetEntity),
          targetColumnsPhysical,
          onDelete: normalizeAction(composite.onDelete) ?? "SET NULL",
          onUpdate: normalizeAction(composite.onUpdate),
        });
      }
    }
  }

  return definitions;
}

function resolveTargetNamespace(
  entityIndex: Map<string, Map<string, Entity>>,
  currentNamespace: string,
  requestedNamespace: string | undefined,
  table: string
): string | undefined {
  if (requestedNamespace) {
    return entityIndex.get(requestedNamespace)?.has(table)
      ? requestedNamespace
      : undefined;
  }

  if (entityIndex.get(currentNamespace)?.has(table)) return currentNamespace;

  const matches = [...entityIndex.entries()].filter(([, entities]) =>
    entities.has(table)
  );
  return matches.length === 1 ? matches[0]![0] : undefined;
}

function fkSignature(definition: FkDefinition): string {
  return [
    definition.sourceColumnsPhysical.join(","),
    definition.targetNamespace,
    definition.targetTablePhysical,
    definition.targetColumnsPhysical.join(","),
    definition.onDelete,
    definition.onUpdate ?? "",
  ].join("|");
}

function dropFkSql(definition: FkDefinition): string {
  return (
    `ALTER TABLE ${q(definition.namespace)}.${q(definition.sourceTablePhysical)} ` +
    `DROP CONSTRAINT ${q(definition.constraintName)};`
  );
}

function addFkSql(definition: FkDefinition): string {
  const onUpdate = definition.onUpdate
    ? ` ON UPDATE ${definition.onUpdate}`
    : "";

  return (
    `ALTER TABLE ${q(definition.namespace)}.${q(definition.sourceTablePhysical)} ` +
    `ADD CONSTRAINT ${q(definition.constraintName)} ` +
    `FOREIGN KEY (${definition.sourceColumnsPhysical.map(q).join(", ")}) ` +
    `REFERENCES ${q(definition.targetNamespace)}.${q(definition.targetTablePhysical)} ` +
    `(${definition.targetColumnsPhysical.map(q).join(", ")}) ` +
    `ON DELETE ${definition.onDelete}${onUpdate};`
  );
}

export function diffPostgres(
  oldAst: Namespace[],
  newAst: Namespace[]
): DiffResult {
  const oldExpanded = expandManyToMany(expandRefs(oldAst).ast).ast;
  const newExpanded = expandManyToMany(expandRefs(newAst).ast).ast;
  const oldForeignKeys = collectForeignKeys(oldExpanded);
  const newForeignKeys = collectForeignKeys(newExpanded);

  oldAst = withoutRelations(oldExpanded);
  newAst = withoutRelations(newExpanded);

  const statements: DiffStatement[] = [];
  const diagnostics: DiffDiagnostic[] = [];
  const oldNamespaces = new Map(
    oldAst.map((namespace) => [namespace.name, namespace])
  );
  const newNamespaces = new Map(
    newAst.map((namespace) => [namespace.name, namespace])
  );

  // Removed namespaces
  for (const namespace of oldAst) {
    if (!newNamespaces.has(namespace.name)) {
      statements.push({
        sql: `DROP SCHEMA IF EXISTS ${q(namespace.name)} CASCADE;`,
        phase: PHASE.dropTables,
        destructive: true,
        description: `Drop namespace "${namespace.name}"`,
      });
    }
  }

  // New schemas
  for (const namespace of newAst) {
    if (!oldNamespaces.has(namespace.name)) {
      statements.push({
        sql: `CREATE SCHEMA IF NOT EXISTS ${q(namespace.name)};`,
        phase: PHASE.createSchemas,
        description: `Create namespace "${namespace.name}"`,
      });
    }
  }

  // Enums
  for (const namespace of newAst) {
    const oldNamespace = oldNamespaces.get(namespace.name);
    const oldEnums = new Map(
      (oldNamespace?.enums ?? []).map((enumDef) => [enumDef.name, enumDef])
    );
    const newEnumNames = new Set(
      namespace.enums.map((enumDef) => enumDef.name)
    );

    for (const enumDef of namespace.enums) {
      const oldEnum = oldEnums.get(enumDef.name);

      if (!oldEnum) {
        statements.push({
          sql: createEnumSql(namespace.name, enumDef),
          phase: PHASE.createEnums,
          description: `Create enum "${namespace.name}.${enumDef.name}"`,
        });
        continue;
      }

      const oldValues = getEnumPhysicalValues(oldEnum);
      const newValues = getEnumPhysicalValues(enumDef);
      const isPrefix = oldValues.every(
        (value, index) => newValues[index] === value
      );

      if (!isPrefix) {
        diagnostics.push({
          code: "DIFF.ENUM_VALUES_CHANGED",
          message: `Enum "${namespace.name}.${enumDef.name}" removed or reordered values. PostgreSQL cannot do this in place; recreate the type manually.`,
          severity: "error",
        });
        continue;
      }

      for (const value of newValues.slice(oldValues.length)) {
        statements.push({
          sql: `ALTER TYPE ${q(namespace.name)}.${q(enumDef.name)} ADD VALUE IF NOT EXISTS ${quoteString(value)};`,
          phase: PHASE.alterColumns,
          description: `Add enum value "${value}" to "${namespace.name}.${enumDef.name}"`,
        });
      }
    }

    const fieldTypes = new Set<string>();
    for (const entity of namespace.entities) {
      for (const field of entity.fields) {
        fieldTypes.add(field.type.toLowerCase());
      }
    }

    for (const oldEnum of oldNamespace?.enums ?? []) {
      if (newEnumNames.has(oldEnum.name)) continue;

      const inUse = fieldTypes.has(oldEnum.name.toLowerCase());

      if (inUse) {
        diagnostics.push({
          code: "DIFF.ENUM_IN_USE",
          message: `Enum "${namespace.name}.${oldEnum.name}" is still referenced by a field`,
          severity: "error",
        });
        continue;
      }

      statements.push({
        sql: `DROP TYPE IF EXISTS ${q(namespace.name)}.${q(oldEnum.name)};`,
        phase: PHASE.dropEnums,
        destructive: true,
        description: `Drop enum "${namespace.name}.${oldEnum.name}"`,
      });
    }
  }

  // Entities
  const newEntitiesByNamespace = new Map<string, Entity[]>();

  for (const namespace of newAst) {
    const oldNamespace = oldNamespaces.get(namespace.name);

    if (!oldNamespace) {
      newEntitiesByNamespace.set(namespace.name, [...namespace.entities]);
      continue;
    }

    const oldEntities = new Map(
      oldNamespace.entities.map((entity) => [entity.name, entity])
    );
    const newEntities = new Map(
      namespace.entities.map((entity) => [entity.name, entity])
    );
    const renamedOld = new Set<string>();
    const renamedNew = new Set<string>();

    for (const newEntity of namespace.entities) {
      const from = attrParam(newEntity.attributes, "renamed_from");
      if (!from) continue;

      const oldEntity =
        oldEntities.get(from) ??
        oldNamespace.entities.find(
          (candidate) => physicalTable(candidate) === from
        );

      if (!oldEntity) {
        diagnostics.push({
          code: "DIFF.RENAME_SOURCE_NOT_FOUND",
          message: `@renamed_from "${from}" on entity "${newEntity.name}" does not match an entity in "${namespace.name}"`,
          severity: "error",
        });
        continue;
      }

      renamedOld.add(oldEntity.name);
      renamedNew.add(newEntity.name);

      const oldPhysical = physicalTable(oldEntity);
      const newPhysical = physicalTable(newEntity);

      if (oldPhysical !== newPhysical) {
        statements.push({
          sql: `ALTER TABLE ${q(namespace.name)}.${q(oldPhysical)} RENAME TO ${q(newPhysical)};`,
          phase: PHASE.renameTables,
          description: `Rename table "${oldPhysical}" to "${newPhysical}"`,
        });
      }
    }

    for (const oldEntity of oldNamespace.entities) {
      if (!newEntities.has(oldEntity.name) && !renamedOld.has(oldEntity.name)) {
        statements.push({
          sql: `DROP TABLE ${q(namespace.name)}.${q(physicalTable(oldEntity))};`,
          phase: PHASE.dropTables,
          destructive: true,
          description: `Drop table "${namespace.name}.${physicalTable(oldEntity)}"`,
        });
      }
    }

    const added = namespace.entities.filter(
      (entity) => !oldEntities.has(entity.name) && !renamedNew.has(entity.name)
    );
    if (added.length > 0) {
      newEntitiesByNamespace.set(namespace.name, added);
    }

    for (const newEntity of namespace.entities) {
      const from = attrParam(newEntity.attributes, "renamed_from");
      const oldEntity =
        oldEntities.get(newEntity.name) ??
        (from ? oldEntities.get(from) : undefined);

      if (!oldEntity) continue;

      diffEntity(
        namespace,
        oldNamespace,
        oldEntity,
        newEntity,
        statements,
        diagnostics
      );
    }
  }

  // New entities
  for (const [namespaceName, entities] of newEntitiesByNamespace) {
    const namespace = newNamespaces.get(namespaceName);
    if (!namespace || entities.length === 0) continue;

    const miniAst: Namespace[] = [
      { name: namespaceName, entities, enums: namespace.enums },
    ];

    const generated = new PostgresGenerator()
      .generateSQL(miniAst)
      .split("\n")
      .filter(
        (line) =>
          !line.startsWith("CREATE TYPE ") &&
          !line.startsWith("CREATE SCHEMA ") &&
          !line.startsWith("ALTER TABLE ")
      )
      .join("\n")
      .trim();

    /* v8 ignore else -- the generator always emits a CREATE TABLE for new entities @preserve */
    if (generated) {
      statements.push({
        sql: generated,
        phase: PHASE.createTables,
        description: `Create new tables in "${namespaceName}"`,
      });
    }
  }

  // Foreign keys
  for (const [key, oldFk] of oldForeignKeys) {
    const newFk = newForeignKeys.get(key);
    if (!newFk || fkSignature(oldFk) !== fkSignature(newFk)) {
      statements.push({
        sql: dropFkSql(oldFk),
        phase: PHASE.dropForeignKeys,
        description: `Drop foreign key on "${key}"`,
      });
    }
  }

  for (const [key, newFk] of newForeignKeys) {
    const oldFk = oldForeignKeys.get(key);
    if (!oldFk || fkSignature(oldFk) !== fkSignature(newFk)) {
      statements.push({
        sql: addFkSql(newFk),
        phase: PHASE.addForeignKeys,
        description: `Add foreign key on "${key}"`,
      });
    }
  }

  statements.sort((a, b) => a.phase - b.phase);

  return { statements, diagnostics };
}

function diffEntity(
  namespace: Namespace,
  oldNamespace: Namespace,
  oldEntity: Entity,
  newEntity: Entity,
  statements: DiffStatement[],
  diagnostics: DiffDiagnostic[]
): void {
  const oldPhysicalTable = physicalTable(oldEntity);
  const newPhysicalTable = physicalTable(newEntity);

  if (oldPhysicalTable !== newPhysicalTable) {
    const from = attrParam(newEntity.attributes, "renamed_from");
    if (from !== oldPhysicalTable && from !== oldEntity.name) {
      diagnostics.push({
        code: "DIFF.PHYSICAL_TABLE_CHANGED",
        message: `Table "${oldEntity.name}" changed its physical name to "${newPhysicalTable}" without @renamed_from`,
        severity: "error",
      });
      return;
    }
  }

  diffEntityConstraints(
    namespace.name,
    oldEntity,
    newEntity,
    oldPhysicalTable,
    newPhysicalTable,
    statements,
    diagnostics
  );

  const oldNote = attrParam(oldEntity.attributes, "note");
  const newNote = attrParam(newEntity.attributes, "note");

  if (oldNote !== newNote) {
    statements.push({
      sql: `COMMENT ON TABLE ${q(namespace.name)}.${q(newPhysicalTable)} IS ${newNote ? quoteString(newNote) : "NULL"};`,
      phase: PHASE.comments,
      description: `Update comment on table "${newPhysicalTable}"`,
    });
  }

  const oldFields = new Map(
    oldEntity.fields.map((field) => [field.name, field])
  );
  const newFields = new Map(
    newEntity.fields.map((field) => [field.name, field])
  );
  const renamedOld = new Set<string>();
  const renamedNew = new Set<string>();

  for (const newField of newEntity.fields) {
    const from = attrParam(newField.attributes, "renamed_from");
    if (!from) continue;

    const oldField =
      oldFields.get(from) ??
      oldEntity.fields.find((candidate) => physicalField(candidate) === from);

    if (!oldField) {
      diagnostics.push({
        code: "DIFF.RENAME_SOURCE_NOT_FOUND",
        message: `@renamed_from "${from}" on field "${newEntity.name}.${newField.name}" does not match a field`,
        severity: "error",
      });
      continue;
    }

    renamedOld.add(oldField.name);
    renamedNew.add(newField.name);

    const oldPhysical = physicalField(oldField);
    const newPhysical = physicalField(newField);

    /* v8 ignore else -- both rename paths are covered by tests; V8 reports one loop arm @preserve */
    if (oldPhysical !== newPhysical) {
      statements.push({
        sql: `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} RENAME COLUMN ${q(oldPhysical)} TO ${q(newPhysical)};`,
        phase: PHASE.renameColumns,
        description: `Rename column "${oldPhysical}" to "${newPhysical}"`,
      });
    }
  }

  for (const oldField of oldEntity.fields) {
    if (!newFields.has(oldField.name) && !renamedOld.has(oldField.name)) {
      statements.push({
        sql: `ALTER TABLE ${q(namespace.name)}.${q(oldPhysicalTable)} DROP COLUMN ${q(physicalField(oldField))};`,
        phase: PHASE.dropColumns,
        destructive: true,
        description: `Drop column "${newPhysicalTable}.${physicalField(oldField)}"`,
      });
    }
  }

  for (const newField of newEntity.fields) {
    if (oldFields.has(newField.name) || renamedNew.has(newField.name)) {
      continue;
    }

    if (newField.nullability === "not_null" && !hasAttr(newField, "default")) {
      diagnostics.push({
        code: "DIFF.NOT_NULL_WITHOUT_DEFAULT",
        message: `Column "${newEntity.name}.${newField.name}" is NOT NULL without a default; adding it will fail on non-empty tables`,
        severity: "warning",
      });
    }

    statements.push({
      sql: `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} ADD COLUMN ${columnSql(namespace, newField)};`,
      phase: PHASE.addColumns,
      description: `Add column "${newPhysicalTable}.${physicalField(newField)}"`,
    });

    const indexAttr = fieldAttribute(newField, "index");
    if (indexAttr) {
      const physical = physicalField(newField);
      const definition = fieldIndexDefinition(
        namespace.name,
        newField,
        newPhysicalTable,
        indexAttr
      );
      statements.push({
        sql: definition.sql,
        phase: PHASE.addIndexes,
        description: `Create index on "${newPhysicalTable}.${physical}"`,
      });
    }
  }

  for (const newField of newEntity.fields) {
    const from = attrParam(newField.attributes, "renamed_from");
    const oldField =
      oldFields.get(newField.name) ?? (from ? oldFields.get(from) : undefined);

    if (!oldField) continue;

    diffField(
      namespace,
      oldNamespace,
      oldEntity,
      newEntity,
      oldField,
      newField,
      oldPhysicalTable,
      newPhysicalTable,
      statements,
      diagnostics
    );
  }
}

function diffField(
  namespace: Namespace,
  oldNamespace: Namespace,
  oldEntity: Entity,
  newEntity: Entity,
  oldField: Field,
  newField: Field,
  oldPhysicalTable: string,
  newPhysicalTable: string,
  statements: DiffStatement[],
  diagnostics: DiffDiagnostic[]
): void {
  const oldPhysical = physicalField(oldField);
  const newPhysical = physicalField(newField);

  if (oldPhysical !== newPhysical) {
    const from = attrParam(newField.attributes, "renamed_from");
    if (from !== oldPhysical && from !== oldField.name) {
      diagnostics.push({
        code: "DIFF.PHYSICAL_COLUMN_CHANGED",
        message: `Column "${oldEntity.name}.${oldField.name}" changed its physical name to "${newPhysical}" without @renamed_from`,
        severity: "error",
      });
      return;
    }
  }

  const oldType = typeSql(oldNamespace, oldField);
  const newType = typeSql(namespace, newField);

  if (oldType !== newType) {
    statements.push({
      sql:
        `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} ` +
        `ALTER COLUMN ${q(newPhysical)} TYPE ${newType} ` +
        `USING ${q(newPhysical)}::${newType};`,
      phase: PHASE.alterColumns,
      destructive: true,
      description: `Change type of "${newPhysicalTable}.${newPhysical}"`,
    });
  }

  const oldNotNull = oldField.nullability === "not_null";
  const newNotNull = newField.nullability === "not_null";

  if (oldNotNull !== newNotNull) {
    statements.push({
      sql:
        `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} ` +
        `ALTER COLUMN ${q(newPhysical)} ${newNotNull ? "SET NOT NULL" : "DROP NOT NULL"};`,
      phase: PHASE.alterColumns,
      destructive: newNotNull,
      description: `${newNotNull ? "Set" : "Drop"} NOT NULL on "${newPhysicalTable}.${newPhysical}"`,
    });
  }

  const oldDefault = defaultConstraint(oldField);
  const newDefault = defaultConstraint(newField);

  if (oldDefault !== newDefault) {
    if (newDefault) {
      statements.push({
        sql:
          `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} ` +
          `ALTER COLUMN ${q(newPhysical)} SET ${newDefault};`,
        phase: PHASE.alterColumns,
        description: `Set default on "${newPhysicalTable}.${newPhysical}"`,
      });
    } else {
      statements.push({
        sql:
          `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} ` +
          `ALTER COLUMN ${q(newPhysical)} DROP DEFAULT;`,
        phase: PHASE.alterColumns,
        description: `Drop default on "${newPhysicalTable}.${newPhysical}"`,
      });
    }
  }

  const oldUnique = hasAttr(oldField, "unique");
  const newUnique = hasAttr(newField, "unique");
  const oldUniqueName = oldUnique
    ? fieldConstraintName(
        oldField,
        "unique",
        `${oldPhysicalTable}_${oldPhysical}_key`
      )
    : undefined;
  const newUniqueName = newUnique
    ? fieldConstraintName(
        newField,
        "unique",
        `${newPhysicalTable}_${newPhysical}_key`
      )
    : undefined;

  if (oldUniqueName !== newUniqueName) {
    if (oldUniqueName) {
      statements.push({
        sql:
          `ALTER TABLE ${q(namespace.name)}.${q(oldPhysicalTable)} ` +
          `DROP CONSTRAINT ${q(oldUniqueName)};`,
        phase: PHASE.dropConstraints,
        description: `Drop unique constraint on "${newPhysicalTable}.${newPhysical}"`,
      });
    }

    if (newUniqueName) {
      statements.push({
        sql:
          `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} ` +
          `ADD CONSTRAINT ${q(newUniqueName)} ` +
          `UNIQUE (${q(newPhysical)});`,
        phase: PHASE.addConstraints,
        description: `Add unique constraint on "${newPhysicalTable}.${newPhysical}"`,
      });
    }
  }

  const oldPk = hasAttr(oldField, "pk");
  const newPk = hasAttr(newField, "pk");
  const oldPkName = oldPk
    ? fieldConstraintName(oldField, "pk", `${oldPhysicalTable}_pkey`)
    : undefined;
  const newPkName = newPk
    ? fieldConstraintName(newField, "pk", `${newPhysicalTable}_pkey`)
    : undefined;
  const oldCompositePk = (
    /* v8 ignore next -- parsers always provide an attributes array @preserve */
    oldEntity.attributes ?? []
  ).some((attr) => attr.name.toLowerCase() === "primary_key");
  const newCompositePk = (
    /* v8 ignore next -- parsers always provide an attributes array @preserve */
    newEntity.attributes ?? []
  ).some((attr) => attr.name.toLowerCase() === "primary_key");

  if (!oldCompositePk && !newCompositePk && oldPkName !== newPkName) {
    if (oldPkName) {
      statements.push({
        sql:
          `ALTER TABLE ${q(namespace.name)}.${q(oldPhysicalTable)} ` +
          `DROP CONSTRAINT ${q(oldPkName)};`,
        phase: PHASE.dropConstraints,
        destructive: true,
        description: `Drop primary key on "${newPhysicalTable}"`,
      });
    }

    if (newPkName) {
      statements.push({
        sql:
          `ALTER TABLE ${q(namespace.name)}.${q(newPhysicalTable)} ` +
          `ADD CONSTRAINT ${q(newPkName)} ` +
          `PRIMARY KEY (${q(newPhysical)});`,
        phase: PHASE.addConstraints,
        destructive: true,
        description: `Add primary key on "${newPhysicalTable}.${newPhysical}"`,
      });
    }
  }

  const oldIndexAttr = fieldAttribute(oldField, "index");
  const newIndexAttr = fieldAttribute(newField, "index");
  const oldIndex = oldIndexAttr
    ? fieldIndexDefinition(
        namespace.name,
        oldField,
        oldPhysicalTable,
        oldIndexAttr
      )
    : undefined;
  const newIndex = newIndexAttr
    ? fieldIndexDefinition(
        namespace.name,
        newField,
        newPhysicalTable,
        newIndexAttr
      )
    : undefined;

  if (
    oldIndex?.name !== newIndex?.name ||
    indexSignature(oldIndexAttr) !== indexSignature(newIndexAttr)
  ) {
    if (oldIndex) {
      statements.push({
        sql: `DROP INDEX IF EXISTS ${q(namespace.name)}.${q(oldIndex.name)};`,
        phase: PHASE.dropIndexes,
        description: `Drop index on "${oldPhysicalTable}.${oldPhysical}"`,
      });
    }

    if (newIndex) {
      statements.push({
        sql: newIndex.sql,
        phase: PHASE.addIndexes,
        description: `Create index on "${newPhysicalTable}.${newPhysical}"`,
      });
    }
  }

  const oldNote = attrParam(oldField.attributes, "note");
  const newNote = attrParam(newField.attributes, "note");

  if (oldNote !== newNote) {
    statements.push({
      sql: `COMMENT ON COLUMN ${q(namespace.name)}.${q(newPhysicalTable)}.${q(newPhysical)} IS ${newNote ? quoteString(newNote) : "NULL"};`,
      phase: PHASE.comments,
      description: `Update comment on "${newPhysicalTable}.${newPhysical}"`,
    });
  }
}

function diffEntityConstraints(
  namespaceName: string,
  oldEntity: Entity,
  newEntity: Entity,
  oldPhysicalTable: string,
  newPhysicalTable: string,
  statements: DiffStatement[],
  diagnostics: DiffDiagnostic[]
): void {
  const oldIndexes = (
    /* v8 ignore next -- parsers always provide an attributes array @preserve */
    oldEntity.attributes ?? []
  ).filter((attr) => attr.name.toLowerCase() === "index");
  const newIndexes = (
    /* v8 ignore next -- parsers always provide an attributes array @preserve */
    newEntity.attributes ?? []
  ).filter((attr) => attr.name.toLowerCase() === "index");

  const oldEntries = oldIndexes.map((attr) =>
    indexDefinition(namespaceName, oldEntity, oldPhysicalTable, attr)
  );
  const newEntries = newIndexes.map((attr) =>
    indexDefinition(namespaceName, newEntity, newPhysicalTable, attr)
  );

  const oldKeys = new Set(oldEntries.map((entry) => entry.key));
  const newKeys = new Set(newEntries.map((entry) => entry.key));

  for (const entry of oldEntries) {
    if (newKeys.has(entry.key)) continue;

    statements.push({
      sql: `DROP INDEX IF EXISTS ${q(namespaceName)}.${q(entry.name)};`,
      phase: PHASE.dropIndexes,
      description: `Drop composite index on "${oldPhysicalTable}"`,
    });
  }

  for (const entry of newEntries) {
    if (oldKeys.has(entry.key)) continue;

    statements.push({
      sql: entry.sql,
      phase: PHASE.addIndexes,
      description: `Create composite index on "${newPhysicalTable}"`,
    });
  }

  for (const name of ["primary_key", "unique", "check"]) {
    const oldSignature = constraintSignature(oldEntity, name);
    const newSignature = constraintSignature(newEntity, name);

    if (oldSignature !== newSignature) {
      diagnostics.push({
        code: "DIFF.UNSUPPORTED_ENTITY_CONSTRAINT",
        message: `Entity-level @${name} changed on "${newEntity.name}"; write the ALTER statement manually`,
        severity: "error",
      });
    }
  }
}
