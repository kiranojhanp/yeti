import type { Attribute, Enum, Field, Namespace, Ref } from "@yeti-org/parse";
import {
  buildEntity,
  buildNamespace,
  groupBy,
  normalizeRule,
  parseReferenceTarget,
  splitTableKey,
  tableKey,
  type BuiltColumn,
} from "./build";
import { buildRef, disambiguateInverses } from "./relations";

export interface MySQLQueryable {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<[T[], unknown]>;
}

export interface MySQLIntrospectOptions {
  schemas?: string[];
}

interface SchemaRow {
  schema_name: string;
}

interface ColumnRow {
  table_schema: string;
  table_name: string;
  column_name: string;
  data_type: string;
  column_type: string;
  is_nullable: string;
  column_default: string | null;
  character_maximum_length: number | null;
  numeric_precision: number | null;
  numeric_scale: number | null;
  extra: string;
  ordinal_position: number;
  column_comment: string;
}

interface TableCommentRow {
  table_schema: string;
  table_name: string;
  table_comment: string;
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
  table_schema: string;
  table_name: string;
  index_name: string;
  non_unique: number | string;
  seq_in_index: number;
  column_name: string | null;
}

interface ForeignKeyRow {
  constraint_name: string;
  table_schema: string;
  table_name: string;
  column_name: string;
  foreign_table_schema: string;
  foreign_table_name: string;
  foreign_column_name: string;
  ordinal_position: number;
}

interface ReferentialRow {
  constraint_schema: string;
  constraint_name: string;
  delete_rule: string;
  update_rule: string;
}

const SCHEMAS_SQL = `
  SELECT schema_name
    FROM information_schema.schemata
   WHERE schema_name NOT IN (
     'information_schema', 'mysql', 'performance_schema', 'sys'
   )
   ORDER BY schema_name
`;

const COLUMNS_SQL = `
  SELECT c.table_schema,
         c.table_name,
         c.column_name,
         c.data_type,
         c.column_type,
         c.is_nullable,
         c.column_default,
         c.character_maximum_length,
         c.numeric_precision,
         c.numeric_scale,
         c.extra,
         c.ordinal_position,
         c.column_comment
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema
     AND t.table_name = c.table_name
   WHERE t.table_type = 'BASE TABLE'
   ORDER BY c.table_schema, c.table_name, c.ordinal_position
`;

const TABLE_COMMENTS_SQL = `
  SELECT table_schema, table_name, table_comment
    FROM information_schema.tables
   WHERE table_type = 'BASE TABLE'
     AND table_comment <> ''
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
  SELECT table_schema,
         table_name,
         index_name,
         non_unique,
         seq_in_index,
         column_name
    FROM information_schema.statistics
   ORDER BY table_schema, table_name, index_name, seq_in_index
`;

const FOREIGN_KEYS_SQL = `
  SELECT constraint_name,
         table_schema,
         table_name,
         column_name,
         referenced_table_schema AS foreign_table_schema,
         referenced_table_name AS foreign_table_name,
         referenced_column_name AS foreign_column_name,
         ordinal_position
    FROM information_schema.key_column_usage
   WHERE referenced_table_name IS NOT NULL
   ORDER BY table_schema, table_name, constraint_name, ordinal_position
`;

const REFERENTIAL_SQL = `
  SELECT constraint_schema, constraint_name, delete_rule, update_rule
    FROM information_schema.referential_constraints
`;

export async function introspectMySQL(
  db: MySQLQueryable,
  options: MySQLIntrospectOptions = {}
): Promise<Namespace[]> {
  const selected = options.schemas ? new Set(options.schemas) : undefined;
  const [schemaRows] = await db.query<SchemaRow>(SCHEMAS_SQL);
  const schemaNames = schemaRows
    .map((row) => row.schema_name)
    .filter((name) => !selected || selected.has(name));

  if (schemaNames.length === 0) return [];

  const schemaSet = new Set(schemaNames);

  const [columnRows] = await db.query<ColumnRow>(COLUMNS_SQL);
  const columns = columnRows.filter((row) => schemaSet.has(row.table_schema));
  const columnsByTable = groupBy(columns, (row) =>
    tableKey(row.table_schema, row.table_name)
  );

  const enumsBySchema = new Map<string, Map<string, Enum>>();
  const columnEnums = new Map<string, Enum>();

  for (const row of columns) {
    if (row.data_type.toLowerCase() !== "enum") continue;

    const values = parseEnumValues(row.column_type);
    if (values.length === 0) continue;

    const enums = enumsBySchema.get(row.table_schema) ?? new Map();
    let name = `${row.table_name}_${row.column_name}`;
    // information_schema has one row per table/column, so enum-name collisions
    // cannot occur for a real database; the suffix loop is defensive.
    /* v8 ignore start */
    let suffix = 1;
    while (
      enums.has(name) &&
      enums.get(name)!.values.join("\u0000") !== values.join("\u0000")
    ) {
      suffix += 1;
      name = `${row.table_name}_${row.column_name}_${suffix}`;
    }
    /* v8 ignore stop */

    /* v8 ignore start */
    const enumDef = enums.get(name) ?? ({ name, values } satisfies Enum);
    /* v8 ignore stop */
    enums.set(name, enumDef);
    enumsBySchema.set(row.table_schema, enums);
    columnEnums.set(
      `${row.table_schema}\u0000${row.table_name}\u0000${row.column_name}`,
      enumDef
    );
  }

  const [tableCommentRows] =
    await db.query<TableCommentRow>(TABLE_COMMENTS_SQL);
  const tableComments = new Map<string, string>();
  for (const row of tableCommentRows) {
    if (schemaSet.has(row.table_schema) && row.table_comment) {
      tableComments.set(
        tableKey(row.table_schema, row.table_name),
        row.table_comment
      );
    }
  }

  const [constraintRows] = await db.query<ConstraintRow>(CONSTRAINTS_SQL);
  const primaryKeys = new Map<string, string[]>();
  const uniqueConstraints = new Map<string, string[][]>();
  const constraintNames = new Set<string>();
  const constraintGroups = groupBy(
    constraintRows.filter((row) => schemaSet.has(row.table_schema)),
    (row) =>
      `${row.table_schema}\u0000${row.table_name}\u0000${row.constraint_name}`
  );

  for (const rows of constraintGroups.values()) {
    const first = rows[0];
    // `groupBy` never yields an empty group.
    /* v8 ignore start */
    if (!first) continue;
    /* v8 ignore stop */

    constraintNames.add(`${first.table_schema}\u0000${first.constraint_name}`);

    const constraintColumns = rows
      .slice()
      .sort((a, b) => a.ordinal_position - b.ordinal_position)
      .map((row) => row.column_name);
    const key = tableKey(first.table_schema, first.table_name);

    if (first.constraint_type === "PRIMARY KEY") {
      primaryKeys.set(key, constraintColumns);
      // CONSTRAINTS_SQL only returns PRIMARY KEY and UNIQUE constraints.
    /* v8 ignore start */
    } else if (first.constraint_type === "UNIQUE") {
    /* v8 ignore stop */
      const list = uniqueConstraints.get(key) ?? [];
      list.push(constraintColumns);
      uniqueConstraints.set(key, list);
    }
  }

  const [indexRows] = await db.query<IndexRow>(INDEXES_SQL);
  const indexGroups = groupBy(
    indexRows.filter(
      (row) =>
        schemaSet.has(row.table_schema) &&
        row.index_name.toUpperCase() !== "PRIMARY" &&
        row.column_name
    ),
    (row) => `${row.table_schema}\u0000${row.table_name}\u0000${row.index_name}`
  );
  const uniqueIndexes = new Map<string, string[][]>();
  const plainIndexes = new Map<string, string[][]>();

  for (const rows of indexGroups.values()) {
    const first = rows[0];
    // `groupBy` never yields an empty group.
    /* v8 ignore start */
    if (!first) continue;
    /* v8 ignore stop */
    if (constraintNames.has(`${first.table_schema}\u0000${first.index_name}`)) {
      continue;
    }

    const indexColumns = rows
      .slice()
      .sort((a, b) => a.seq_in_index - b.seq_in_index)
      .map((row) => row.column_name as string);
    const key = tableKey(first.table_schema, first.table_name);
    const unique = Number(first.non_unique) === 0;

    if (unique) {
      const list = uniqueIndexes.get(key) ?? [];
      list.push(indexColumns);
      uniqueIndexes.set(key, list);
    } else {
      const list = plainIndexes.get(key) ?? [];
      list.push(indexColumns);
      plainIndexes.set(key, list);
    }
  }

  const [referentialRows] = await db.query<ReferentialRow>(REFERENTIAL_SQL);
  const referentialRules = new Map<string, ReferentialRow>();
  for (const row of referentialRows) {
    referentialRules.set(
      `${row.constraint_schema}\u0000${row.constraint_name}`,
      row
    );
  }

  const [foreignKeyRows] = await db.query<ForeignKeyRow>(FOREIGN_KEYS_SQL);
  const foreignKeyGroups = groupBy(
    foreignKeyRows.filter((row) => schemaSet.has(row.table_schema)),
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

  for (const rows of foreignKeyGroups.values()) {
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
      const rule = referentialRules.get(
        `${first.table_schema}\u0000${first.constraint_name}`
      );
      const options: string[] = [];

      if (rule?.delete_rule && rule.delete_rule !== "SET NULL") {
        options.push(`onDelete: ${normalizeRule(rule.delete_rule)}`);
      }
      if (rule?.update_rule && rule.update_rule !== "NO ACTION") {
        options.push(`onUpdate: ${normalizeRule(rule.update_rule)}`);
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
        const target =
          first.foreign_table_schema === first.table_schema
            ? first.foreign_table_name
            : `${first.foreign_table_schema}.${first.foreign_table_name}`;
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
    const rule = referentialRules.get(
      `${row.table_schema}\u0000${row.constraint_name}`
    );
    const options: string[] = [];

    if (rule?.delete_rule && rule.delete_rule !== "SET NULL") {
      options.push(`onDelete: ${normalizeRule(rule.delete_rule)}`);
    }
    if (rule?.update_rule && rule.update_rule !== "NO ACTION") {
      options.push(`onUpdate: ${normalizeRule(rule.update_rule)}`);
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

  const namespaces: Namespace[] = [];
  const columnsBySchema = new Map<string, string[]>();
  for (const key of columnsByTable.keys()) {
    const [schema] = splitTableKey(key);
    const keys = columnsBySchema.get(schema);
    if (keys) keys.push(key);
    else columnsBySchema.set(schema, [key]);
  }
  for (const keys of columnsBySchema.values()) keys.sort();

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
        {
          column: string;
          reference: string;
          options: string[];
          constraintName: string;
        }[],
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
    const entities = [];
    const enumMap = enumsBySchema.get(schemaName) ?? new Map();

    for (const key of columnsBySchema.get(schemaName) ?? []) {
      const [, tableName] = splitTableKey(key);
      // `keys` is derived from `columnsByTable`, so the lookup always succeeds.
      /* v8 ignore start */
      const rows = columnsByTable.get(key) ?? [];
      /* v8 ignore stop */
      const primaryKey = primaryKeys.get(key) ?? [];
      const columnNotes = new Map<string, string>();
      const builtColumns: BuiltColumn[] = rows.map((row) => {
        if (row.column_comment) {
          columnNotes.set(row.column_name, row.column_comment);
        }

        const enumDef = columnEnums.get(
          `${schemaName}\u0000${tableName}\u0000${row.column_name}`
        );

        return {
          name: row.column_name,
          field: buildField(row, enumDef),
        };
      });

      const fallbackForeignKeys = (foreignKeysByTable.get(key) ?? []).filter(
        (foreignKey) => {
          const target = parseReferenceTarget(foreignKey.reference, schemaName);
          return (
            !target ||
            !schemaSet.has(target.namespace) ||
            !columnsByTable.has(tableKey(target.namespace, target.table))
          );
        }
      );

      entities.push(
        buildEntity({
          tableName,
          columns: builtColumns,
          primaryKey,
          uniqueConstraints: uniqueConstraints.get(key) ?? [],
          uniqueIndexes: uniqueIndexes.get(key) ?? [],
          indexes: plainIndexes.get(key) ?? [],
          foreignKeys: fallbackForeignKeys,
          tableNote: tableComments.get(key),
          columnNotes,
        })
      );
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
        if (!target) continue;
        if (!columnsByTable.has(tableKey(target.namespace, target.table))) {
          continue;
        }

        const options = [...foreignKey.options];
        if (foreignKey.constraintName !== foreignKey.column) {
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
    namespaces.push(
      buildNamespace(schemaName, entities, [...enumMap.values()], refs)
    );
  }

  return namespaces;
}

function buildField(row: ColumnRow, enumDef?: Enum): Field {
  const mapped = mapMySQLType(row);
  let type = enumDef?.name ?? mapped.type;
  let typeArgs = enumDef ? undefined : mapped.typeArgs;
  let isSerial = false;

  const integer =
    mapped.type === "integer" ||
    mapped.type === "bigint" ||
    mapped.type === "smallint";

  if (integer && row.extra.toLowerCase().includes("auto_increment")) {
    type =
      mapped.type === "bigint"
        ? "bigserial"
        : mapped.type === "smallint"
          ? "smallserial"
          : "serial";
    typeArgs = undefined;
    isSerial = true;
  }

  const attributes: Attribute[] = [];

  if (!isSerial) {
    const defaultValue = normalizeDefault(
      row.column_default,
      mapped.type === "boolean"
    );
    if (defaultValue !== undefined) {
      attributes.push({
        name: "default",
        params: [defaultValue],
        paramKinds: [defaultKind(defaultValue)],
      });
    }
  }

  return {
    name: row.column_name,
    type,
    typeArgs,
    nullability: row.is_nullable === "NO" ? "not_null" : "nullable",
    attributes,
  };
}

function mapMySQLType(row: ColumnRow): {
  type: string;
  typeArgs?: string[];
} {
  const dataType = row.data_type.toLowerCase();
  const columnType = row.column_type.toLowerCase();

  switch (dataType) {
    case "int":
    case "mediumint":
    case "year":
      return { type: "integer" };
    case "bigint":
      return { type: "bigint" };
    case "smallint":
      return { type: "smallint" };
    case "tinyint":
      return {
        type: columnType.includes("tinyint(1)") ? "boolean" : "smallint",
      };
    case "bit":
      return { type: "boolean" };
    case "varchar":
      return {
        type: "varchar",
        typeArgs:
          row.character_maximum_length !== null
            ? [String(row.character_maximum_length)]
            : undefined,
      };
    case "char":
      return {
        type: "char",
        typeArgs:
          row.character_maximum_length !== null
            ? [String(row.character_maximum_length)]
            : undefined,
      };
    case "text":
    case "tinytext":
    case "mediumtext":
    case "longtext":
      return { type: "text" };
    case "datetime":
      return { type: "datetime" };
    case "timestamp":
      return { type: "timestamp" };
    case "date":
      return { type: "date" };
    case "time":
      return { type: "time" };
    case "decimal":
    case "numeric":
      return {
        type: "decimal",
        typeArgs:
          row.numeric_precision !== null
            ? [String(row.numeric_precision), String(row.numeric_scale ?? 0)]
            : undefined,
      };
    case "float":
      return { type: "float" };
    case "double":
    case "real":
      return { type: "double" };
    case "json":
      return { type: "json" };
    case "binary":
    case "varbinary":
    case "blob":
    case "tinyblob":
    case "mediumblob":
    case "longblob":
      return { type: "blob" };
    default:
      return { type: "text" };
  }
}

function parseEnumValues(columnType: string): string[] {
  const values: string[] = [];
  const pattern = /'((?:[^'\\]|\\.)*)'/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(columnType))) {
    values.push(
      // The pattern always captures group 1 when it matches.
      /* v8 ignore start */
      (match[1] ?? "")
        .replace(/''/g, "'")
        .replace(/\\'/g, "'")
        .replace(/\\\\/g, "\\")
      /* v8 ignore stop */
    );
  }

  return values;
}

function normalizeDefault(
  value: string | null,
  isBoolean: boolean
): string | undefined {
  if (!value) return undefined;

  let raw = value.trim();
  if (!raw || raw.toUpperCase() === "NULL") return undefined;

  raw = raw.replace(/^_utf8mb4/i, "");
  raw = raw.replace(/^_utf8/i, "");

  if (/^CURRENT_TIMESTAMP(\(\d*\))?$/i.test(raw)) return "now()";
  if (/^(CURRENT_DATE|CURRENT_TIME)$/i.test(raw)) {
    return raw.toUpperCase();
  }
  if (/^(true|false)$/i.test(raw)) return raw.toLowerCase();

  if (/^[+-]?\d+(\.\d+)?$/.test(raw)) {
    if (isBoolean) {
      return raw === "1" ? "true" : "false";
    }
    return raw;
  }

  const stringMatch = raw.match(/^'(.*)'$/s);
  if (stringMatch) {
    // The pattern always captures group 1 when it matches.
    /* v8 ignore start */
    return (stringMatch[1] ?? "").replace(/''/g, "'");
    /* v8 ignore stop */
  }

  if (/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/.test(raw)) return raw;
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw)) return raw;

  return undefined;
}

function defaultKind(
  value: string
): "string" | "number" | "boolean" | "expression" {
  if (value === "true" || value === "false") return "boolean";
  if (/^[+-]?\d+(\.\d+)?$/.test(value)) return "number";
  if (/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/.test(value)) {
    return "expression";
  }
  return "string";
}
