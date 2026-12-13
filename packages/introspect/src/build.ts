import type { Attribute, Entity, Field, Namespace, Ref } from "@yeti-org/parse";

export interface BuiltColumn {
  name: string;
  field: Field;
}

export interface BuiltIndex {
  columns: string[];
  unique: boolean;
}

export interface BuiltForeignKey {
  column: string;
  reference: string;
  options: string[];
}

export interface BuildEntityInput {
  tableName: string;
  columns: BuiltColumn[];
  primaryKey: string[];
  uniqueConstraints: string[][];
  uniqueIndexes: string[][];
  indexes: string[][];
  foreignKeys: BuiltForeignKey[];
  tableNote?: string;
  columnNotes: Map<string, string>;
}

export function tableKey(schema: string, table: string): string {
  return `${schema}\u0000${table}`;
}

export function splitTableKey(key: string): [string, string] {
  const [schema, table] = key.split("\u0000");
  // `split` always yields a string for the first element; the fallback is defensive.
  /* v8 ignore start */
  return [schema ?? "", table ?? ""];
  /* v8 ignore stop */
}

export function parseReferenceTarget(
  reference: string,
  defaultNamespace: string
): { namespace: string; table: string; column: string } | null {
  const match = reference.match(
    /^>\s*([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){1,2})$/
  );
  if (!match) return null;

  const parts = match[1]!.split(".");
  return parts.length === 3
    ? {
        namespace: parts[0]!,
        table: parts[1]!,
        column: parts[2]!,
      }
    : {
        namespace: defaultNamespace,
        table: parts[0]!,
        column: parts[1]!,
      };
}

export function groupBy<T>(
  rows: T[],
  keyFn: (row: T) => string
): Map<string, T[]> {
  const groups = new Map<string, T[]>();

  for (const row of rows) {
    const key = keyFn(row);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  return groups;
}

export function normalizeRule(rule: string): string {
  return rule.toLowerCase().replace(/[\s_]+/g, "_");
}

export function buildEntity(input: BuildEntityInput): Entity {
  const fields = input.columns.map((column) => column.field);
  const entityAttributes: Attribute[] = [];
  const compositePrimaryKey = input.primaryKey.length > 1;

  if (compositePrimaryKey) {
    entityAttributes.push({
      name: "primary_key",
      params: input.primaryKey,
      paramKinds: input.primaryKey.map(() => "identifier"),
    });
  }

  const singleUnique = new Set(
    [...input.uniqueConstraints, ...input.uniqueIndexes]
      .filter((columns) => columns.length === 1)
      .map((columns) => columns[0])
  );
  const singleIndex = new Set(
    input.indexes
      .filter((columns) => columns.length === 1)
      .map((columns) => columns[0])
  );
  const primaryKeySet = new Set(input.primaryKey);
  const foreignKeyByColumn = new Map(
    input.foreignKeys.map((foreignKey) => [foreignKey.column, foreignKey])
  );

  for (const column of input.columns) {
    const field = column.field;
    const isPrimaryKey = primaryKeySet.has(column.name);

    if (isPrimaryKey && !compositePrimaryKey) {
      field.attributes.push({ name: "pk", params: [] });
    }

    if (!isPrimaryKey && singleUnique.has(column.name)) {
      field.attributes.push({ name: "unique", params: [] });
    }

    if (singleIndex.has(column.name)) {
      field.attributes.push({ name: "index", params: [] });
    }

    const foreignKey = foreignKeyByColumn.get(column.name);
    if (foreignKey) {
      field.attributes.push({
        name: "fk",
        params: [foreignKey.reference, ...foreignKey.options],
        paramKinds: [
          "reference",
          ...foreignKey.options.map(() => "keyValue" as const),
        ],
      });
    }

    const note = input.columnNotes.get(column.name);
    if (note) {
      field.attributes.push({
        name: "note",
        params: [note],
        paramKinds: ["string"],
      });
    }
  }

  const compositeUnique = new Set<string>();
  for (const columns of [...input.uniqueConstraints, ...input.uniqueIndexes]) {
    if (columns.length <= 1) continue;
    const key = columns.join("\u0000");
    if (compositeUnique.has(key)) continue;
    compositeUnique.add(key);
    entityAttributes.push({
      name: "unique",
      params: columns,
      paramKinds: columns.map(() => "identifier"),
    });
  }

  for (const columns of input.indexes) {
    if (columns.length <= 1) continue;
    entityAttributes.push({
      name: "index",
      params: columns,
      paramKinds: columns.map(() => "identifier"),
    });
  }

  if (input.tableNote) {
    entityAttributes.push({
      name: "note",
      params: [input.tableNote],
      paramKinds: ["string"],
    });
  }

  return {
    name: input.tableName,
    fields,
    attributes: entityAttributes,
  };
}

export function buildNamespace(
  name: string,
  entities: Entity[],
  enums: Namespace["enums"],
  refs: Ref[] = []
): Namespace {
  return { name, entities, enums, refs };
}
