import type {
  Attribute,
  CompositeType,
  Entity,
  Enum,
  Field,
  Namespace,
  Ref,
  View,
} from "@yeti-org/parse";
import { buildRef, disambiguateInverses } from "./relations";

export interface PostgresQueryable {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[] }>;
}

export interface PostgresIntrospectOptions {
  schemas?: string[];
}

interface SchemaRow {
  schema_name: string;
}

interface EnumRow {
  schema_name: string;
  enum_name: string;
  value: string;
}

interface ColumnRow {
  table_schema: string;
  table_name: string;
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: string;
  column_default: string | null;
  character_maximum_length: number | null;
  numeric_precision: number | null;
  numeric_scale: number | null;
  ordinal_position: number;
  is_identity: string;
}

interface ConstraintRow {
  table_schema: string;
  table_name: string;
  constraint_name: string;
  constraint_type: string;
  column_name: string;
  ordinal_position: number;
}

interface IndexRow {
  schema_name: string;
  table_name: string;
  index_name: string;
  is_unique: boolean;
  column_name: string;
  position: number;
  key_count: number;
}

interface ForeignKeyRow {
  constraint_name: string;
  table_schema: string;
  table_name: string;
  column_name: string;
  foreign_table_schema: string;
  foreign_table_name: string;
  foreign_column_name: string;
  delete_rule: string;
  update_rule: string;
  ordinal_position: number;
}

interface TableCommentRow {
  schema_name: string;
  table_name: string;
  comment: string;
}

interface ColumnCommentRow {
  schema_name: string;
  table_name: string;
  column_name: string;
  comment: string;
}

interface CompositeTypeRow {
  schema_name: string;
  type_name: string;
  field_name: string;
  field_type: string;
  field_udt: string;
  position: number;
}

const SCHEMAS_SQL = `
  SELECT schema_name
    FROM information_schema.schemata
   WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
     AND schema_name NOT LIKE 'pg_temp_%'
     AND schema_name NOT LIKE 'pg_toast_temp_%'
   ORDER BY schema_name
`;

const ENUMS_SQL = `
  SELECT n.nspname AS schema_name,
         t.typname AS enum_name,
         e.enumlabel AS value
    FROM pg_type t
    JOIN pg_enum e ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
   ORDER BY n.nspname, t.typname, e.enumsortorder
`;

const COMPOSITE_TYPES_SQL = `
  SELECT n.nspname AS schema_name,
         t.typname AS type_name,
         a.attname AS field_name,
         format_type(a.atttypid, a.atttypmod) AS field_type,
         at.typname AS field_udt,
         a.attnum AS position
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    JOIN pg_class c ON c.oid = t.typrelid AND c.relkind = 'c'
    JOIN pg_attribute a ON a.attrelid = t.typrelid
    JOIN pg_type at ON at.oid = a.atttypid
   WHERE t.typtype = 'c'
     AND a.attnum > 0
     AND NOT a.attisdropped
   ORDER BY n.nspname, t.typname, a.attnum
`;

const COLUMNS_SQL = `
  SELECT c.table_schema,
         c.table_name,
         c.column_name,
         c.data_type,
         c.udt_name,
         c.is_nullable,
         c.column_default,
         c.character_maximum_length,
         c.numeric_precision,
         c.numeric_scale,
         c.ordinal_position,
         c.is_identity
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema
     AND t.table_name = c.table_name
   WHERE t.table_type = 'BASE TABLE'
   ORDER BY c.table_schema, c.table_name, c.ordinal_position
`;

const VIEW_COLUMNS_SQL = `
  SELECT c.table_schema,
         c.table_name,
         c.column_name,
         c.data_type,
         c.udt_name,
         c.is_nullable,
         c.column_default,
         c.character_maximum_length,
         c.numeric_precision,
         c.numeric_scale,
         c.ordinal_position,
         'NO' AS is_identity
    FROM information_schema.columns c
    JOIN information_schema.views v
      ON v.table_schema = c.table_schema
     AND v.table_name = c.table_name
   ORDER BY c.table_schema, c.table_name, c.ordinal_position
`;

const CONSTRAINTS_SQL = `
  SELECT tc.table_schema,
         tc.table_name,
         tc.constraint_name,
         tc.constraint_type,
         kcu.column_name,
         kcu.ordinal_position
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
   WHERE tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE')
   ORDER BY tc.table_schema, tc.table_name, tc.constraint_name, kcu.ordinal_position
`;

const INDEXES_SQL = `
  SELECT n.nspname AS schema_name,
         t.relname AS table_name,
         i.relname AS index_name,
         ix.indisunique AS is_unique,
         ix.indnkeyatts AS key_count,
         a.attname AS column_name,
         k.ord AS position
    FROM pg_index ix
    JOIN pg_class t ON t.oid = ix.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_class i ON i.oid = ix.indexrelid
    JOIN unnest(ix.indkey) WITH ORDINALITY AS k(attnum, ord) ON true
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
   WHERE NOT ix.indisprimary
     AND ix.indpred IS NULL
   ORDER BY n.nspname, t.relname, i.relname, k.ord
`;

const FOREIGN_KEYS_SQL = `
  SELECT c.conname AS constraint_name,
         n.nspname AS table_schema,
         t.relname AS table_name,
         a.attname AS column_name,
         fn.nspname AS foreign_table_schema,
         ft.relname AS foreign_table_name,
         fa.attname AS foreign_column_name,
         CASE c.confdeltype
           WHEN 'c' THEN 'CASCADE'
           WHEN 'r' THEN 'RESTRICT'
           WHEN 'n' THEN 'SET NULL'
           WHEN 'd' THEN 'SET DEFAULT'
           ELSE 'NO ACTION'
         END AS delete_rule,
         CASE c.confupdtype
           WHEN 'c' THEN 'CASCADE'
           WHEN 'r' THEN 'RESTRICT'
           WHEN 'n' THEN 'SET NULL'
           WHEN 'd' THEN 'SET DEFAULT'
           ELSE 'NO ACTION'
         END AS update_rule,
         k.ord AS ordinal_position
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_class ft ON ft.oid = c.confrelid
    JOIN pg_namespace fn ON fn.oid = ft.relnamespace
    JOIN unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
    JOIN unnest(c.confkey) WITH ORDINALITY AS fk(attnum, ord)
      ON fk.ord = k.ord
    JOIN pg_attribute fa ON fa.attrelid = ft.oid AND fa.attnum = fk.attnum
   WHERE c.contype = 'f'
   ORDER BY n.nspname, t.relname, c.conname, k.ord
`;

const TABLE_COMMENTS_SQL = `
  SELECT n.nspname AS schema_name,
         c.relname AS table_name,
         obj_description(c.oid, 'pg_class') AS comment
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE c.relkind = 'r'
     AND obj_description(c.oid, 'pg_class') IS NOT NULL
`;

const COLUMN_COMMENTS_SQL = `
  SELECT n.nspname AS schema_name,
         c.relname AS table_name,
         a.attname AS column_name,
         col_description(c.oid, a.attnum) AS comment
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid
   WHERE c.relkind = 'r'
     AND a.attnum > 0
     AND NOT a.attisdropped
     AND col_description(c.oid, a.attnum) IS NOT NULL
`;

function tableKey(schema: string, table: string): string {
  return `${schema}\u0000${table}`;
}

function splitTableKey(key: string): [string, string] {
  const [schema, table] = key.split("\u0000");
  // `split` always yields a string for the first element; the fallback is defensive.
  /* v8 ignore start */
  return [schema ?? "", table ?? ""];
  /* v8 ignore stop */
}

function parseReferenceTarget(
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

function groupBy<T>(rows: T[], keyFn: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();

  for (const row of rows) {
    const key = keyFn(row);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  return groups;
}

export async function introspectPostgres(
  db: PostgresQueryable,
  options: PostgresIntrospectOptions = {}
): Promise<Namespace[]> {
  const selected = options.schemas ? new Set(options.schemas) : undefined;
  const schemaRows = await db.query<SchemaRow>(SCHEMAS_SQL);
  const schemaNames = schemaRows.rows
    .map((row) => row.schema_name)
    .filter((name) => !selected || selected.has(name));

  if (schemaNames.length === 0) return [];

  const schemaSet = new Set(schemaNames);

  const enumRows = await db.query<EnumRow>(ENUMS_SQL);
  const enumsBySchema = new Map<string, Map<string, Enum>>();

  for (const row of enumRows.rows) {
    if (!schemaSet.has(row.schema_name)) continue;

    const enums = enumsBySchema.get(row.schema_name) ?? new Map();
    const existing = enums.get(row.enum_name) ?? {
      name: row.enum_name,
      values: [],
    };
    existing.values.push(row.value);
    enums.set(row.enum_name, existing);
    enumsBySchema.set(row.schema_name, enums);
  }

  const compositeRows = await db.query<CompositeTypeRow>(COMPOSITE_TYPES_SQL);
  const compositesBySchema = new Map<string, Map<string, CompositeType>>();

  for (const row of compositeRows.rows) {
    if (!schemaSet.has(row.schema_name)) continue;

    const composites = compositesBySchema.get(row.schema_name) ?? new Map();
    const existing = composites.get(row.type_name) ?? {
      kind: "composite" as const,
      name: row.type_name,
      fields: [],
    };
    existing.fields.push(mapCompositeField(row));
    composites.set(row.type_name, existing);
    compositesBySchema.set(row.schema_name, composites);
  }

  const constraintRows = await db.query<ConstraintRow>(CONSTRAINTS_SQL);
  const primaryKeys = new Map<string, string[]>();
  const uniqueConstraints = new Map<string, string[][]>();
  const constraintNames = new Set<string>();
  const constraintGroups = groupBy(
    constraintRows.rows,
    (row) =>
      `${row.table_schema}\u0000${row.table_name}\u0000${row.constraint_name}`
  );

  for (const rows of constraintGroups.values()) {
    const first = rows[0];
    if (!first || !schemaSet.has(first.table_schema)) continue;

    constraintNames.add(`${first.table_schema}\u0000${first.constraint_name}`);

    const columns = rows
      .slice()
      .sort((a, b) => a.ordinal_position - b.ordinal_position)
      .map((row) => row.column_name);
    const key = tableKey(first.table_schema, first.table_name);

    if (first.constraint_type === "PRIMARY KEY") {
      primaryKeys.set(key, columns);
      // CONSTRAINTS_SQL only returns PRIMARY KEY and UNIQUE constraints.
    /* v8 ignore start */
    } else if (first.constraint_type === "UNIQUE") {
    /* v8 ignore stop */
      const list = uniqueConstraints.get(key) ?? [];
      list.push(columns);
      uniqueConstraints.set(key, list);
    }
  }

  const columnRows = await db.query<ColumnRow>(COLUMNS_SQL);
  const columnsByTable = groupBy(
    columnRows.rows.filter((row) => schemaSet.has(row.table_schema)),
    (row) => tableKey(row.table_schema, row.table_name)
  );

  const viewColumnRows = await db.query<ColumnRow>(VIEW_COLUMNS_SQL);
  const viewColumnsByView = groupBy(
    viewColumnRows.rows.filter((row) => schemaSet.has(row.table_schema)),
    (row) => tableKey(row.table_schema, row.table_name)
  );

  const indexRows = await db.query<IndexRow>(INDEXES_SQL);
  const indexGroups = groupBy(
    indexRows.rows.filter((row) => schemaSet.has(row.schema_name)),
    (row) => `${row.schema_name}\u0000${row.table_name}\u0000${row.index_name}`
  );
  const indexesByTable = new Map<
    string,
    { name: string; columns: string[]; unique: boolean }[]
  >();

  for (const rows of indexGroups.values()) {
    const first = rows[0];
    // `groupBy` never yields an empty group.
    /* v8 ignore start */
    if (!first) continue;
    /* v8 ignore stop */
    if (constraintNames.has(`${first.schema_name}\u0000${first.index_name}`)) {
      continue;
    }
    if (rows.length !== Number(first.key_count)) {
      // Expression index or otherwise not representable.
      continue;
    }

    const columns = rows
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((row) => row.column_name);

    const key = tableKey(first.schema_name, first.table_name);
    const list = indexesByTable.get(key) ?? [];
    list.push({
      name: first.index_name,
      columns,
      unique: Boolean(first.is_unique),
    });
    indexesByTable.set(key, list);
  }

  const fkRows = await db.query<ForeignKeyRow>(FOREIGN_KEYS_SQL);
  const fkGroups = groupBy(
    fkRows.rows.filter((row) => schemaSet.has(row.table_schema)),
    (row) =>
      `${row.table_schema}\u0000${row.table_name}\u0000${row.constraint_name}`
  );
  const foreignKeysByTable = new Map<
    string,
    {
      column: string;
      reference: string;
      options: string[];
      constraintName: string;
    }[]
  >();
  const compositeForeignKeysByTable = new Map<string, Ref[]>();
  const compositeFallbacksByTable = new Map<string, Attribute[]>();

  for (const rows of fkGroups.values()) {
    if (rows.length !== 1) {
      const first = rows[0];
      // `groupBy` never yields an empty group.
      /* v8 ignore start */
      if (!first) continue;
      /* v8 ignore stop */

      const ordered = rows
        .slice()
        .sort((a, b) => a.ordinal_position - b.ordinal_position);
      const localColumns = ordered.map((row) => row.column_name);
      const targetColumns = ordered.map((row) => row.foreign_column_name);

      const options: string[] = [];
      if (first.delete_rule !== "SET NULL") {
        options.push(`onDelete: ${normalizeRule(first.delete_rule)}`);
      }
      if (first.update_rule !== "NO ACTION") {
        options.push(`onUpdate: ${normalizeRule(first.update_rule)}`);
      }

      const key = tableKey(first.table_schema, first.table_name);
      const resolvable =
        schemaSet.has(first.foreign_table_schema) &&
        columnsByTable.has(
          tableKey(first.foreign_table_schema, first.foreign_table_name)
        );

      if (resolvable) {
        const list = compositeForeignKeysByTable.get(key) ?? [];
        list.push(
          buildRef({
            sourceTable: first.table_name,
            sourceColumns: localColumns,
            targetNamespace:
              first.foreign_table_schema === first.table_schema
                ? undefined
                : first.foreign_table_schema,
            targetTable: first.foreign_table_name,
            targetColumns,
            options: [...options, `map: ${first.constraint_name}`],
          })
        );
        compositeForeignKeysByTable.set(key, list);
      } else {
        // Same-schema unresolvable targets require a foreign table, which
        // PGlite does not provide; the fallback name is defensive.
        /* v8 ignore start */
        const target =
          first.foreign_table_schema === first.table_schema
            ? first.foreign_table_name
            : `${first.foreign_table_schema}.${first.foreign_table_name}`;
        /* v8 ignore stop */
        const list = compositeFallbacksByTable.get(key) ?? [];
        list.push({
          name: "fk",
          params: [
            `(${localColumns.join(", ")})`,
            `> ${target}.(${targetColumns.join(", ")})`,
            ...options,
            `name: ${first.constraint_name}`,
          ],
        });
        compositeFallbacksByTable.set(key, list);
      }
      continue;
    }

    const row = rows[0];
    // `groupBy` never yields an empty group.
    /* v8 ignore start */
    if (!row) continue;
    /* v8 ignore stop */

    const reference =
      row.foreign_table_schema === row.table_schema
        ? `> ${row.foreign_table_name}.${row.foreign_column_name}`
        : `> ${row.foreign_table_schema}.${row.foreign_table_name}.${row.foreign_column_name}`;

    const options: string[] = [];
    if (row.delete_rule !== "SET NULL") {
      options.push(`onDelete: ${normalizeRule(row.delete_rule)}`);
    }
    if (row.update_rule !== "NO ACTION") {
      options.push(`onUpdate: ${normalizeRule(row.update_rule)}`);
    }

    const key = tableKey(row.table_schema, row.table_name);
    const list = foreignKeysByTable.get(key) ?? [];
    list.push({
      column: row.column_name,
      reference,
      options,
      constraintName: row.constraint_name,
    });
    foreignKeysByTable.set(key, list);
  }

  const tableComments = new Map<string, string>();
  const tableCommentRows = await db.query<TableCommentRow>(TABLE_COMMENTS_SQL);
  for (const row of tableCommentRows.rows) {
    if (schemaSet.has(row.schema_name)) {
      tableComments.set(tableKey(row.schema_name, row.table_name), row.comment);
    }
  }

  const columnComments = new Map<string, string>();
  const columnCommentRows =
    await db.query<ColumnCommentRow>(COLUMN_COMMENTS_SQL);
  for (const row of columnCommentRows.rows) {
    if (schemaSet.has(row.schema_name)) {
      columnComments.set(
        `${row.schema_name}\u0000${row.table_name}\u0000${row.column_name}`,
        row.comment
      );
    }
  }

  const namespaces: Namespace[] = [];
  const columnsBySchema = new Map<string, string[]>();
  for (const key of columnsByTable.keys()) {
    const [schema] = splitTableKey(key);
    const keys = columnsBySchema.get(schema);
    if (keys) keys.push(key);
    else columnsBySchema.set(schema, [key]);
  }
  for (const keys of columnsBySchema.values()) keys.sort();

  const viewKeysBySchema = new Map<string, string[]>();
  for (const key of viewColumnsByView.keys()) {
    const [schema] = splitTableKey(key);
    const keys = viewKeysBySchema.get(schema);
    if (keys) keys.push(key);
    else viewKeysBySchema.set(schema, [key]);
  }
  for (const keys of viewKeysBySchema.values()) keys.sort();

  const compositeFksBySchema = new Map<string, Array<[string, Ref[]]>>();
  for (const [key, refs] of compositeForeignKeysByTable) {
    const [schema] = splitTableKey(key);
    const entries = compositeFksBySchema.get(schema);
    if (entries) entries.push([key, refs]);
    else compositeFksBySchema.set(schema, [[key, refs]]);
  }

  const compositeFallbacksBySchema = new Map<
    string,
    Array<[string, Attribute[]]>
  >();
  for (const [key, attributes] of compositeFallbacksByTable) {
    const [schema] = splitTableKey(key);
    const entries = compositeFallbacksBySchema.get(schema);
    if (entries) entries.push([key, attributes]);
    else compositeFallbacksBySchema.set(schema, [[key, attributes]]);
  }

  const foreignKeysBySchema = new Map<
    string,
    Array<
      [
        string,
        Array<{
          column: string;
          reference: string;
          options: string[];
          constraintName: string;
        }>,
      ]
    >
  >();
  for (const [key, foreignKeys] of foreignKeysByTable) {
    const [schema] = splitTableKey(key);
    const entries = foreignKeysBySchema.get(schema);
    if (entries) entries.push([key, foreignKeys]);
    else foreignKeysBySchema.set(schema, [[key, foreignKeys]]);
  }

  for (const schemaName of schemaNames.sort()) {
    const enumMap = enumsBySchema.get(schemaName) ?? new Map();
    const compositeMap = compositesBySchema.get(schemaName) ?? new Map();
    const entities: Entity[] = [];

    const keys = columnsBySchema.get(schemaName) ?? [];

    for (const key of keys) {
      const [, tableName] = splitTableKey(key);
      // `keys` is derived from `columnsByTable`, so the lookup always succeeds.
      /* v8 ignore start */
      const rows = columnsByTable.get(key) ?? [];
      /* v8 ignore stop */
      const pkColumns = primaryKeys.get(key) ?? [];
      const uniques = uniqueConstraints.get(key) ?? [];
      const indexes = indexesByTable.get(key) ?? [];
      const compositePrimaryKey = pkColumns.length > 1;
      const entityAttributes: Attribute[] = [];
      const singleUnique = new Set([
        ...uniques
          .filter((columns) => columns.length === 1)
          .map((columns) => columns[0]!),
        ...indexes
          .filter((index) => index.unique && index.columns.length === 1)
          .map((index) => index.columns[0]!),
      ]);
      const singleIndex = new Set(
        indexes
          .filter((index) => !index.unique && index.columns.length === 1)
          .map((index) => index.columns[0]!)
      );
      if (compositePrimaryKey) {
        entityAttributes.push({ name: "primary_key", params: pkColumns });
      }

      const fields: Field[] = rows.map((row) => {
        const field = buildField(
          row,
          enumMap,
          compositeMap,
          pkColumns,
          compositePrimaryKey
        );

        if (
          !pkColumns.includes(row.column_name) &&
          singleUnique.has(row.column_name)
        ) {
          field.attributes.push({ name: "unique", params: [] });
        }

        if (singleIndex.has(row.column_name)) {
          field.attributes.push({ name: "index", params: [] });
        }

        const note = columnComments.get(
          `${schemaName}\u0000${tableName}\u0000${row.column_name}`
        );
        if (note) {
          field.attributes.push({ name: "note", params: [note] });
        }

        return field;
      });

      for (const columns of uniques) {
        if (columns.length > 1) {
          entityAttributes.push({ name: "unique", params: columns });
        }
      }

      for (const index of indexes) {
        if (index.columns.length > 1) {
          entityAttributes.push({
            name: index.unique ? "unique" : "index",
            params: index.columns,
          });
        }
      }

      const tableNote = tableComments.get(key);
      if (tableNote) {
        entityAttributes.push({ name: "note", params: [tableNote] });
      }

      entities.push({
        name: tableName,
        fields,
        attributes: entityAttributes,
      });
    }

    const entityByName = new Map(
      entities.map((entity) => [entity.name, entity])
    );

    for (const [key, attributes] of compositeFallbacksBySchema.get(
      schemaName
    ) ?? []) {
      const [, sourceTable] = splitTableKey(key);
      const entity = entityByName.get(sourceTable);
      // A composite fallback always belongs to a source table in this schema.
      /* v8 ignore start */
      if (!entity) continue;
      /* v8 ignore stop */

      entity.bodyAttributes = [...(entity.bodyAttributes ?? []), ...attributes];
    }

    const refs: Ref[] = (compositeFksBySchema.get(schemaName) ?? []).flatMap(
      ([, compositeRefs]) => compositeRefs
    );

    for (const [key, foreignKeys] of foreignKeysBySchema.get(schemaName) ??
      []) {
      const [, sourceTable] = splitTableKey(key);

      for (const foreignKey of foreignKeys) {
        const target = parseReferenceTarget(foreignKey.reference, schemaName);
        if (
          !target ||
          !schemaSet.has(target.namespace) ||
          !columnsByTable.has(tableKey(target.namespace, target.table))
        ) {
          const field = entityByName
            .get(sourceTable)
            ?.fields.find((candidate) => candidate.name === foreignKey.column);
          // A foreign-key column always exists on its source table.
          /* v8 ignore start */
          if (field) {
          /* v8 ignore stop */
            field.attributes.push({
              name: "fk",
              params: [foreignKey.reference, ...foreignKey.options],
            });
          }
          continue;
        }

        const options = [...foreignKey.options];
        if (
          foreignKey.constraintName &&
          foreignKey.constraintName !== foreignKey.column
        ) {
          options.push(`map: ${foreignKey.constraintName}`);
        }

        refs.push(
          buildRef({
            sourceTable,
            sourceColumns: [foreignKey.column],
            targetNamespace:
              target.namespace === schemaName ? undefined : target.namespace,
            targetTable: target.table,
            targetColumns: [target.column],
            options,
          })
        );
      }
    }

    disambiguateInverses(refs);

    const viewKeys = viewKeysBySchema.get(schemaName) ?? [];
    const views: View[] = viewKeys.map((key) => {
      const [, viewName] = splitTableKey(key);
      // `keys` is derived from `viewColumnsByView`, so the lookup succeeds.
      /* v8 ignore start */
      const rows = viewColumnsByView.get(key) ?? [];
      /* v8 ignore stop */
      const fields = rows.map((row) =>
        buildField(row, enumMap, compositeMap, [], false)
      );

      return {
        name: viewName,
        fields,
        attributes: [{ name: "map", params: [viewName] }],
      };
    });

    namespaces.push({
      name: schemaName,
      entities,
      enums: [...enumMap.values()],
      types: [...compositeMap.values()],
      views,
      refs,
    });
  }

  return namespaces;
}

function buildField(
  row: ColumnRow,
  enums: Map<string, Enum>,
  composites: Map<string, CompositeType>,
  pkColumns: string[],
  compositePrimaryKey: boolean
): Field {
  const mapped = mapType(row, enums, composites);
  let type = mapped.type;
  let typeArgs = mapped.typeArgs;
  let isArray = mapped.isArray;

  const normalized = type.toLowerCase();
  const isInteger =
    normalized === "integer" ||
    normalized === "bigint" ||
    normalized === "smallint";
  const serialDefault =
    typeof row.column_default === "string" &&
    row.column_default.startsWith("nextval(");
  const identity = row.is_identity === "YES";

  if (isInteger && (serialDefault || identity)) {
    type =
      normalized === "bigint"
        ? "bigserial"
        : normalized === "smallint"
          ? "smallserial"
          : "serial";
    typeArgs = undefined;
    isArray = false;
  }

  const attributes: Attribute[] = [];

  if (pkColumns.includes(row.column_name) && !compositePrimaryKey) {
    attributes.push({ name: "pk", params: [] });
  }

  if (!isInteger || (!serialDefault && !identity)) {
    const defaultValue = normalizeDefault(row.column_default);
    if (defaultValue !== undefined) {
      attributes.push({ name: "default", params: [defaultValue] });
    }
  }

  return {
    name: row.column_name,
    type,
    typeArgs,
    isArray,
    nullability: row.is_nullable === "NO" ? "not_null" : "nullable",
    attributes,
  };
}

function mapType(
  row: ColumnRow,
  enums: Map<string, Enum>,
  composites: Map<string, CompositeType>
): { type: string; typeArgs?: string[]; isArray?: boolean } {
  // `information_schema.columns.udt_name` is never null; the fallback is defensive.
  /* v8 ignore start */
  const udt = row.udt_name ?? "";
  /* v8 ignore stop */

  if (row.data_type === "ARRAY" && udt.startsWith("_")) {
    const element = mapUdt(udt.slice(1), row, enums);
    return { ...element, isArray: true };
  }

  if (row.data_type === "USER-DEFINED") {
    if (enums.has(udt)) return { type: enums.get(udt)!.name };
    if (composites.has(udt)) return { type: composites.get(udt)!.name };
  }

  return mapUdt(udt, row, enums);
}

function mapUdt(
  udt: string,
  row: ColumnRow,
  enums: Map<string, Enum>
): { type: string; typeArgs?: string[] } {
  switch (udt) {
    case "int4":
      return { type: "integer" };
    case "int8":
      return { type: "bigint" };
    case "int2":
      return { type: "smallint" };
    case "varchar":
      return {
        type: "varchar",
        typeArgs:
          row.character_maximum_length !== null
            ? [String(row.character_maximum_length)]
            : undefined,
      };
    case "bpchar":
      return {
        type: "char",
        typeArgs:
          // PostgreSQL always reports a length for bpchar; the fallback is defensive.
          /* v8 ignore start */
          row.character_maximum_length !== null
            ? [String(row.character_maximum_length)]
            : undefined,
          /* v8 ignore stop */
      };
    case "text":
      return { type: "text" };
    case "timestamp":
      return { type: "timestamp" };
    case "timestamptz":
      return { type: "timestamptz" };
    case "date":
      return { type: "date" };
    case "time":
    case "timetz":
      return { type: "time" };
    case "bool":
      return { type: "boolean" };
    case "numeric":
      return {
        type: "numeric",
        typeArgs:
          row.numeric_precision !== null
            // PostgreSQL reports a scale whenever precision is present.
            /* v8 ignore start */
            ? [String(row.numeric_precision), String(row.numeric_scale ?? 0)]
            : undefined,
            /* v8 ignore stop */
      };
    case "float4":
      return { type: "real" };
    case "float8":
      return { type: "double" };
    case "json":
      return { type: "json" };
    case "jsonb":
      return { type: "jsonb" };
    case "uuid":
      return { type: "uuid" };
    case "bytea":
      return { type: "bytea" };
    case "inet":
    case "cidr":
    case "macaddr":
    case "tsvector":
    case "xml":
    case "money":
    case "interval":
      return { type: udt };
    default:
      if (enums.has(udt)) {
        return { type: enums.get(udt)!.name };
      }
      if (/^[a-z_][a-z0-9_]*$/.test(udt)) {
        return { type: udt };
      }
      return { type: "text" };
  }
}

function mapCompositeField(row: CompositeTypeRow): Field {
  const mapped = mapFormattedType(row.field_type, row.field_udt);

  return {
    name: row.field_name,
    type: mapped.type,
    typeArgs: mapped.typeArgs,
    isArray: mapped.isArray,
    nullability: "nullable",
    attributes: [],
  };
}

/**
 * Translate PostgreSQL's human-readable `format_type` output into Yeti's
 * logical type names. Composite fields have no type metadata row, so this is
 * the simplest reliable mapping.
 */
function mapFormattedType(
  formatted: string,
  udt: string
): { type: string; typeArgs?: string[]; isArray?: boolean } {
  let text = formatted.trim();
  let isArray = false;

  while (text.endsWith("[]")) {
    isArray = true;
    text = text.slice(0, -2).trim();
  }

  const argsMatch = text.match(/^(.*?)\(([^)]*)\)$/);
  const base = (argsMatch?.[1] ?? text).trim();
  const typeArgs = argsMatch
    ? argsMatch[2]!
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    : undefined;

  const normalized = base.toLowerCase();
  const aliases: Record<string, string> = {
    "character varying": "varchar",
    character: "char",
    "bit varying": "varbit",
    "time without time zone": "time",
    "time with time zone": "timetz",
    "timestamp without time zone": "timestamp",
    "timestamp with time zone": "timestamptz",
    "double precision": "double",
    "user-defined": udt,
  };

  let type = aliases[normalized] ?? base;

  // User-defined types come back schema-qualified. Yeti references enums and
  // composites by their bare name within a namespace.
  if (type.includes(".")) {
    // `split` on a non-empty qualified name always yields a last segment.
    /* v8 ignore start */
    type = type.split(".").pop() ?? type;
    /* v8 ignore stop */
  }

  return { type, typeArgs, isArray: isArray || undefined };
}

function normalizeDefault(value: string | null): string | undefined {
  if (!value) return undefined;

  let raw = value.trim();
  // `information_schema` represents DEFAULT NULL as a null default, not text.
  /* v8 ignore start */
  if (!raw || raw.toUpperCase() === "NULL") return undefined;
  /* v8 ignore stop */

  raw = raw.replace(/::[a-zA-Z_][a-zA-Z0-9_." ]*(\[\])?$/, "").trim();

  if (/^nextval\(/i.test(raw)) return undefined;
  if (/^now\(\)$/i.test(raw) || /^CURRENT_TIMESTAMP$/i.test(raw)) {
    return "now()";
  }
  if (/^(CURRENT_DATE|CURRENT_TIME)$/i.test(raw)) {
    return raw.toUpperCase();
  }
  if (/^true$/i.test(raw) || /^false$/i.test(raw)) {
    return raw.toLowerCase();
  }
  if (/^[+-]?\d+(\.\d+)?$/.test(raw)) return raw;

  const stringMatch = raw.match(/^'(.*)'$/s);
  if (stringMatch) {
    return stringMatch[1].replace(/''/g, "'");
  }

  if (/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/.test(raw)) return raw;

  return undefined;
}

function normalizeRule(rule: string): string {
  return rule.toLowerCase().replace(/\s+/g, "_");
}
