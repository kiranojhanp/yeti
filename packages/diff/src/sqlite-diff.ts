import type { Attribute, Entity, Enum, Field, Namespace } from "@yeti-org/parse";
import {
  analyzeRelations,
  expandManyToMany,
  expandRefs,
  getEnumPhysicalValues,
  parseIndexColumns,
} from "@yeti-org/parse";
import { indexOptions, type IndexColumn } from "@yeti-org/generator";
import {
  SQLiteDialect,
  SQLiteGenerator,
  SQLiteTemplates,
} from "@yeti-org/sqlite-generator";
import type {
  DiffDiagnostic,
  DiffResult,
  DiffStatement,
} from "./postgres-diff";

const dialect = new SQLiteDialect();
const enumIndexCache = new WeakMap<Namespace, Map<string, Enum>>();
const physicalTableCache = new WeakMap<Entity, string>();
const physicalFieldCache = new WeakMap<Field, string>();
const indexTemplates = new SQLiteTemplates();

const PHASE = {
  renameTables: 10,
  renameColumns: 20,
  dropIndexes: 30,
  dropColumns: 40,
  dropTables: 50,
  createTables: 60,
  addColumns: 70,
  addIndexes: 80,
} as const;

interface FlatEntity {
  namespace: Namespace;
  entity: Entity;
  physical: string;
}

interface IndexDefinition {
  table: string;
  name: string;
  sql: string;
  key: string;
  fulltext?: boolean;
}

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

function typeSql(namespace: Namespace, field: Field): string {
  const normalized = field.type.toLowerCase();
  let resolved: string;

  if (normalized === "serial") {
    resolved = dialect.serialType;
  } else {
    const enumDef = findEnum(namespace, field.type);
    if (enumDef) {
      resolved = "TEXT";
    } else {
      resolved = dialect.typeMap.get(normalized) ?? field.type.toUpperCase();
    }
  }

  if (field.typeArgs && field.typeArgs.length > 0) {
    resolved = resolved.replace(/\([^)]*\)$/, "");
    resolved += `(${field.typeArgs.join(", ")})`;
  }

  return resolved;
}

function defaultConstraint(field: Field): string | null {
  const attr = field.attributes.find(
    (candidate) => candidate.name.toLowerCase() === "default"
  );
  return attr
    ? dialect.generateDefaultConstraint(attr.params[0], attr.paramKinds?.[0])
    : null;
}

function indexDefinition(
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

    const field = entity.fields.find(
      (candidate) => candidate.name === column.name
    );
    const physical = field ? physicalField(field) : column.name;
    return { name: physical, sql: q(physical), sort: column.sort };
  });

  const suffix = options.fulltext ? "fts_idx" : "idx";
  const name =
    options.name ?? indexTemplates.indexName(tableName, columns, suffix);
  const sql = indexTemplates.index("", q(tableName), columns, options);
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
    options.where ?? "",
    options.fulltext ?? "",
    options.language ?? "",
  ].join("|");

  return {
    table: tableName,
    name,
    sql,
    key,
    fulltext: options.fulltext === true,
  };
}

function fieldIndexDefinition(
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
  const sql = indexTemplates.index("", q(tableName), columns, options);

  return {
    table: tableName,
    name,
    sql,
    key: `${name}|${physical}|${options.where ?? ""}|${options.fulltext ?? ""}|${options.language ?? ""}`,
    fulltext: options.fulltext === true,
  };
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

function fkSignature(field: Field): string {
  const attr = field.attributes.find(
    (candidate) => candidate.name.toLowerCase() === "fk"
  );
  if (!attr) return "";

  const reference = attr.params.find((param) => param.trim().startsWith(">"));
  const options = parseOptions(attr.params);
  return [
    reference ?? "",
    normalizeAction(options.get("ondelete")) ?? "",
    normalizeAction(options.get("onupdate")) ?? "",
  ].join("|");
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

function flatten(ast: Namespace[]): Map<string, FlatEntity> {
  const byPhysical = new Map<string, FlatEntity>();

  for (const namespace of ast) {
    const relations = analyzeRelations(namespace);

    for (const entity of namespace.entities) {
      const physical = physicalTable(entity);
      byPhysical.set(physical, {
        namespace,
        entity: {
          ...entity,
          attributes: [
            /* v8 ignore next -- parsers always provide an attributes array @preserve */
            ...(entity.attributes ?? []),
            /* v8 ignore next -- parsers always provide a bodyAttributes array @preserve */
            ...(entity.bodyAttributes ?? []),
          ],
          bodyAttributes: [],
          fields: entity.fields.filter((field) => !relations.has(field)),
        },
        physical,
      });
    }
  }

  return byPhysical;
}

function indexDefinitions(flat: FlatEntity): IndexDefinition[] {
  const { entity, physical } = flat;
  const definitions: IndexDefinition[] = [];

  for (const field of entity.fields) {
    if (!hasAttr(field, "index")) continue;
    const attr = field.attributes.find(
      (candidate) => candidate.name.toLowerCase() === "index"
    );
    /* v8 ignore if -- hasAttr already verified the index attribute exists @preserve */
    if (!attr) continue;
    definitions.push(fieldIndexDefinition(field, physical, attr));
  }

  for (const attr of /* v8 ignore next -- parsers always provide an attributes array @preserve */ entity.attributes ??
    []) {
    if (attr.name.toLowerCase() !== "index") continue;
    const columns = parseIndexColumns(attr);
    if (columns.length === 0) continue;
    definitions.push(indexDefinition(entity, physical, attr));
  }

  return definitions;
}

function stripUnsupportedIndexes(
  flat: FlatEntity,
  diagnostics: DiffDiagnostic[]
): Entity {
  const entity = flat.entity;

  const keep = (attr: Attribute): boolean => {
    if (attr.name.toLowerCase() !== "index") return true;
    if (!indexOptions(attr).fulltext) return true;

    diagnostics.push({
      code: "DIFF.UNSUPPORTED_INDEX",
      message: `Full-text index on "${entity.name}" is not supported by SQLite`,
      severity: "error",
    });
    return false;
  };

  return {
    ...entity,
    attributes: (
      /* v8 ignore next -- parsers always provide an attributes array @preserve */
      entity.attributes ?? []
    ).filter(keep),
    fields: entity.fields.map((field) => ({
      ...field,
      attributes: field.attributes.filter(keep),
    })),
  };
}

export function diffSQLite(
  oldAst: Namespace[],
  newAst: Namespace[]
): DiffResult {
  const statements: DiffStatement[] = [];
  const diagnostics: DiffDiagnostic[] = [];
  const oldByPhysical = flatten(expandManyToMany(expandRefs(oldAst).ast).ast);
  const newByPhysical = flatten(expandManyToMany(expandRefs(newAst).ast).ast);
  const oldByLogical = new Map(
    [...oldByPhysical.values()].map((flat) => [flat.entity.name, flat])
  );
  const newByLogical = new Map(
    [...newByPhysical.values()].map((flat) => [flat.entity.name, flat])
  );

  const matchedOld = new Set<string>();
  const matchedNew = new Set<string>();

  for (const flat of newByPhysical.values()) {
    const from = attrParam(flat.entity.attributes, "renamed_from");
    const old = from
      ? (oldByLogical.get(from) ?? oldByPhysical.get(from))
      : (oldByLogical.get(flat.entity.name) ??
        oldByPhysical.get(flat.entity.name));

    if (!old) {
      if (from) {
        diagnostics.push({
          code: "DIFF.RENAME_SOURCE_NOT_FOUND",
          message: `@renamed_from "${from}" on entity "${flat.entity.name}" does not match an entity`,
          severity: "error",
        });
      }
      continue;
    }

    matchedOld.add(old.entity.name);
    matchedNew.add(flat.entity.name);

    if (old.physical !== flat.physical) {
      if (from !== old.physical && from !== old.entity.name) {
        diagnostics.push({
          code: "DIFF.PHYSICAL_TABLE_CHANGED",
          message: `Table "${old.entity.name}" changed its physical name to "${flat.physical}" without @renamed_from`,
          severity: "error",
        });
      } else {
        statements.push({
          sql: `ALTER TABLE ${q(old.physical)} RENAME TO ${q(flat.physical)};`,
          phase: PHASE.renameTables,
          description: `Rename table "${old.physical}" to "${flat.physical}"`,
        });
      }
    }

    diffEntity(old, flat, statements, diagnostics);
  }

  for (const flat of oldByPhysical.values()) {
    if (matchedOld.has(flat.entity.name)) continue;
    if (newByLogical.has(flat.entity.name)) continue;

    statements.push({
      sql: `DROP TABLE ${q(flat.physical)};`,
      phase: PHASE.dropTables,
      destructive: true,
      description: `Drop table "${flat.physical}"`,
    });
  }

  const addedByNamespace = new Map<string, FlatEntity[]>();
  for (const flat of newByPhysical.values()) {
    if (matchedNew.has(flat.entity.name)) continue;
    if (oldByLogical.has(flat.entity.name)) continue;

    const list = addedByNamespace.get(flat.namespace.name) ?? [];
    list.push(flat);
    addedByNamespace.set(flat.namespace.name, list);
  }

  for (const [namespaceName, flats] of addedByNamespace) {
    const namespace = flats[0]?.namespace;
    /* v8 ignore if -- every flat entry carries its namespace @preserve */
    if (!namespace) continue;

    const entities = flats.map((flat) =>
      stripUnsupportedIndexes(flat, diagnostics)
    );

    const generated = new SQLiteGenerator()
      .generateSQL([
        {
          name: namespaceName,
          entities,
          enums: namespace.enums,
        },
      ])
      .split("\n")
      .filter(
        (line) =>
          !line.startsWith("PRAGMA foreign_keys") &&
          !line.startsWith("-- schema:")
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

  statements.sort((a, b) => a.phase - b.phase);

  return { statements, diagnostics };
}

function diffEntity(
  old: FlatEntity,
  current: FlatEntity,
  statements: DiffStatement[],
  diagnostics: DiffDiagnostic[]
): void {
  const oldEntity = old.entity;
  const newEntity = current.entity;

  diffConstraints(old, current, diagnostics);

  const oldFields = new Map(
    oldEntity.fields.map((field) => [field.name, field])
  );
  const oldByPhysicalName = new Map(
    oldEntity.fields.map((field) => [physicalField(field), field])
  );
  const newFields = new Map(
    newEntity.fields.map((field) => [field.name, field])
  );
  const renamedOld = new Set<string>();
  const renamedNew = new Set<string>();

  for (const newField of newEntity.fields) {
    const from = attrParam(newField.attributes, "renamed_from");
    const oldField = from
      ? (oldFields.get(from) ?? oldByPhysicalName.get(from))
      : (oldFields.get(newField.name) ??
        oldByPhysicalName.get(physicalField(newField)));

    if (!oldField) {
      if (from) {
        diagnostics.push({
          code: "DIFF.RENAME_SOURCE_NOT_FOUND",
          message: `@renamed_from "${from}" on field "${newEntity.name}.${newField.name}" does not match a field`,
          severity: "error",
        });
      }
      addColumn(current, newField, statements, diagnostics);
      continue;
    }

    renamedOld.add(oldField.name);
    renamedNew.add(newField.name);

    const oldPhysical = physicalField(oldField);
    const newPhysical = physicalField(newField);

    if (oldPhysical !== newPhysical) {
      if (from !== oldPhysical && from !== oldField.name) {
        diagnostics.push({
          code: "DIFF.PHYSICAL_COLUMN_CHANGED",
          message: `Column "${oldEntity.name}.${oldField.name}" changed its physical name to "${newPhysical}" without @renamed_from`,
          severity: "error",
        });
      } else {
        statements.push({
          sql: `ALTER TABLE ${q(current.physical)} RENAME COLUMN ${q(oldPhysical)} TO ${q(newPhysical)};`,
          phase: PHASE.renameColumns,
          description: `Rename column "${oldPhysical}" to "${newPhysical}"`,
        });
      }
    }

    diffField(old, current, oldField, newField, diagnostics);
  }

  for (const oldField of oldEntity.fields) {
    if (newFields.has(oldField.name) || renamedOld.has(oldField.name)) {
      continue;
    }

    statements.push({
      sql: `ALTER TABLE ${q(current.physical)} DROP COLUMN ${q(physicalField(oldField))};`,
      phase: PHASE.dropColumns,
      destructive: true,
      description: `Drop column "${current.physical}.${physicalField(oldField)}"`,
    });
  }

  diffIndexes(old, current, statements, diagnostics);
}

function addColumn(
  flat: FlatEntity,
  field: Field,
  statements: DiffStatement[],
  diagnostics: DiffDiagnostic[]
): void {
  const name = physicalField(field);
  const notNull = field.nullability === "not_null";
  const hasDefault = hasAttr(field, "default");
  const fk = hasAttr(field, "fk");

  if (hasAttr(field, "pk") || hasAttr(field, "unique")) {
    diagnostics.push({
      code: "DIFF.SQLITE_ADD_COLUMN_CONSTRAINT",
      message: `Column "${flat.entity.name}.${field.name}" cannot be added with @pk or @unique in SQLite; rebuild the table manually`,
      severity: "error",
    });
    return;
  }

  if (notNull && !hasDefault) {
    diagnostics.push({
      code: "DIFF.NOT_NULL_WITHOUT_DEFAULT",
      message: `Column "${flat.entity.name}.${field.name}" is NOT NULL without a default; SQLite cannot add it to a non-empty table`,
      severity: "error",
    });
    return;
  }

  if (fk && (notNull || hasDefault)) {
    diagnostics.push({
      code: "DIFF.SQLITE_FK_ADD_COLUMN",
      message: `Column "${flat.entity.name}.${field.name}" adds a foreign key with a default; SQLite requires a NULL default when adding a REFERENCES column`,
      severity: "error",
    });
    return;
  }

  const parts = [q(name), typeSql(flat.namespace, field)];
  const defaultSql = defaultConstraint(field);
  if (defaultSql) parts.push(defaultSql);
  if (notNull) parts.push("NOT NULL");

  const enumDef = findEnum(flat.namespace, field.type);
  if (enumDef) {
    const values = getEnumPhysicalValues(enumDef).map(quoteString).join(", ");
    parts.push(`CHECK (${q(name)} IN (${values}))`);
  }

  const fkAttr = field.attributes.find(
    (candidate) => candidate.name.toLowerCase() === "fk"
  );
  if (fkAttr) {
    const reference = fkAttr.params.find((param) =>
      param.trim().startsWith(">")
    );
    const parsed = reference ? parseReference(reference) : null;
    if (parsed) {
      const options = parseOptions(fkAttr.params);
      const onDelete = normalizeAction(options.get("ondelete")) ?? "SET NULL";
      const onUpdate = normalizeAction(options.get("onupdate"));
      parts.push(
        `REFERENCES ${q(parsed.table)} (${q(parsed.column)})` +
          ` ON DELETE ${onDelete}` +
          (onUpdate ? ` ON UPDATE ${onUpdate}` : "")
      );
    }
  }

  statements.push({
    sql: `ALTER TABLE ${q(flat.physical)} ADD COLUMN ${parts.join(" ")};`,
    phase: PHASE.addColumns,
    description: `Add column "${flat.physical}.${name}"`,
  });
}

function diffField(
  old: FlatEntity,
  current: FlatEntity,
  oldField: Field,
  newField: Field,
  diagnostics: DiffDiagnostic[]
): void {
  const name = `${current.entity.name}.${newField.name}`;
  const oldType = typeSql(old.namespace, oldField);
  const newType = typeSql(current.namespace, newField);

  if (oldType !== newType) {
    diagnostics.push({
      code: "DIFF.SQLITE_REBUILD_REQUIRED",
      message: `Column "${name}" changes type from ${oldType} to ${newType}; SQLite requires a table rebuild`,
      severity: "error",
    });
  }

  const oldNotNull = oldField.nullability === "not_null";
  const newNotNull = newField.nullability === "not_null";

  if (oldNotNull !== newNotNull) {
    diagnostics.push({
      code: "DIFF.SQLITE_REBUILD_REQUIRED",
      message: `Column "${name}" changes nullability; SQLite requires a table rebuild`,
      severity: "error",
    });
  }

  if (defaultConstraint(oldField) !== defaultConstraint(newField)) {
    diagnostics.push({
      code: "DIFF.SQLITE_REBUILD_REQUIRED",
      message: `Column "${name}" changes its default; SQLite requires a table rebuild`,
      severity: "error",
    });
  }

  if (hasAttr(oldField, "unique") !== hasAttr(newField, "unique")) {
    diagnostics.push({
      code: "DIFF.SQLITE_REBUILD_REQUIRED",
      message: `Column "${name}" changes @unique; SQLite requires a table rebuild`,
      severity: "error",
    });
  }

  if (hasAttr(oldField, "pk") !== hasAttr(newField, "pk")) {
    diagnostics.push({
      code: "DIFF.SQLITE_REBUILD_REQUIRED",
      message: `Column "${name}" changes @pk; SQLite requires a table rebuild`,
      severity: "error",
    });
  }

  if (fkSignature(oldField) !== fkSignature(newField)) {
    diagnostics.push({
      code: "DIFF.SQLITE_REBUILD_REQUIRED",
      message: `Column "${name}" changes its foreign key; SQLite requires a table rebuild`,
      severity: "error",
    });
  }
}

function diffConstraints(
  old: FlatEntity,
  current: FlatEntity,
  diagnostics: DiffDiagnostic[]
): void {
  for (const name of ["primary_key", "unique", "check"]) {
    if (
      constraintSignature(old.entity, name) !==
      constraintSignature(current.entity, name)
    ) {
      diagnostics.push({
        code: "DIFF.SQLITE_REBUILD_REQUIRED",
        message: `Entity-level @${name} on "${current.entity.name}" changed; SQLite requires a table rebuild`,
        severity: "error",
      });
    }
  }
}

function diffIndexes(
  old: FlatEntity,
  current: FlatEntity,
  statements: DiffStatement[],
  diagnostics: DiffDiagnostic[]
): void {
  const oldIndexes = new Map(
    indexDefinitions(old).map((definition) => [definition.key, definition])
  );
  const newIndexes = new Map(
    indexDefinitions(current).map((definition) => [definition.key, definition])
  );

  for (const [key, definition] of oldIndexes) {
    if (newIndexes.has(key)) continue;
    statements.push({
      sql: `DROP INDEX IF EXISTS ${q(definition.name)};`,
      phase: PHASE.dropIndexes,
      description: `Drop index "${definition.name}"`,
    });
  }

  for (const [key, definition] of newIndexes) {
    if (oldIndexes.has(key)) continue;

    if (definition.fulltext) {
      diagnostics.push({
        code: "DIFF.UNSUPPORTED_INDEX",
        message: `Full-text index "${definition.name}" is not supported by SQLite`,
        severity: "error",
      });
      continue;
    }

    statements.push({
      sql: definition.sql,
      phase: PHASE.addIndexes,
      description: `Create index "${definition.name}"`,
    });
  }
}
