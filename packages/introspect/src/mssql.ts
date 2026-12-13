import type { Attribute, Field, Namespace, Ref } from "@yeti-org/parse";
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

export interface MSSQLQueryable {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ recordset: T[] }>;
}

export interface MSSQLIntrospectOptions {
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
  max_length: number;
  precision: number;
  scale: number;
  is_nullable: boolean | number;
  is_identity: boolean | number;
  is_computed: boolean | number;
  column_id: number;
  column_default: string | null;
}

interface TableCommentRow {
  table_schema: string;
  table_name: string;
  table_comment: string;
}

interface ColumnCommentRow {
  table_schema: string;
  table_name: string;
  column_name: string;
  column_comment: string;
}

interface IndexRow {
  table_schema: string;
  table_name: string;
  index_name: string;
  is_primary_key: boolean | number;
  is_unique_constraint: boolean | number;
  is_unique: boolean | number;
  key_ordinal: number;
  column_name: string;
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

const SCHEMAS_SQL = `
  SELECT s.name AS schema_name
    FROM sys.schemas AS s
   WHERE s.name NOT IN ('sys', 'INFORMATION_SCHEMA', 'guest')
   ORDER BY s.name
`;

const COLUMNS_SQL = `
  SELECT s.name AS table_schema,
         t.name AS table_name,
         c.name AS column_name,
         ty.name AS data_type,
         c.max_length,
         c.precision,
         c.scale,
         c.is_nullable,
         c.is_identity,
         c.is_computed,
         c.column_id,
         dc.definition AS column_default
    FROM sys.columns AS c
    JOIN sys.tables AS t ON t.object_id = c.object_id
    JOIN sys.schemas AS s ON s.schema_id = t.schema_id
    JOIN sys.types AS ty ON ty.user_type_id = c.user_type_id
    LEFT JOIN sys.default_constraints AS dc
      ON dc.object_id = c.default_object_id
   WHERE t.is_ms_shipped = 0
   ORDER BY s.name, t.name, c.column_id
`;

const TABLE_COMMENTS_SQL = `
  SELECT s.name AS table_schema,
         t.name AS table_name,
         CAST(ep.value AS NVARCHAR(MAX)) AS table_comment
    FROM sys.extended_properties AS ep
    JOIN sys.tables AS t ON ep.major_id = t.object_id
    JOIN sys.schemas AS s ON s.schema_id = t.schema_id
   WHERE ep.class = 1
     AND ep.minor_id = 0
     AND ep.name = 'MS_Description'
`;

const COLUMN_COMMENTS_SQL = `
  SELECT s.name AS table_schema,
         t.name AS table_name,
         c.name AS column_name,
         CAST(ep.value AS NVARCHAR(MAX)) AS column_comment
    FROM sys.extended_properties AS ep
    JOIN sys.tables AS t ON ep.major_id = t.object_id
    JOIN sys.schemas AS s ON s.schema_id = t.schema_id
    JOIN sys.columns AS c
      ON c.object_id = t.object_id
     AND c.column_id = ep.minor_id
   WHERE ep.class = 1
     AND ep.name = 'MS_Description'
`;

const INDEXES_SQL = `
  SELECT s.name AS table_schema,
         t.name AS table_name,
         i.name AS index_name,
         i.is_primary_key,
         i.is_unique_constraint,
         i.is_unique,
         ic.key_ordinal,
         c.name AS column_name
    FROM sys.indexes AS i
    JOIN sys.tables AS t ON t.object_id = i.object_id
    JOIN sys.schemas AS s ON s.schema_id = t.schema_id
    JOIN sys.index_columns AS ic
      ON ic.object_id = i.object_id
     AND ic.index_id = i.index_id
    JOIN sys.columns AS c
      ON c.object_id = ic.object_id
     AND c.column_id = ic.column_id
   WHERE i.type > 0
     AND i.is_hypothetical = 0
     AND i.is_disabled = 0
     AND ic.is_included_column = 0
     AND ic.key_ordinal > 0
   ORDER BY s.name, t.name, i.name, ic.key_ordinal
`;

const FOREIGN_KEYS_SQL = `
  SELECT fk.name AS constraint_name,
         s.name AS table_schema,
         t.name AS table_name,
         c.name AS column_name,
         rs.name AS foreign_table_schema,
         rt.name AS foreign_table_name,
         rc.name AS foreign_column_name,
         fk.delete_referential_action_desc AS delete_rule,
         fk.update_referential_action_desc AS update_rule,
         fkc.constraint_column_id AS ordinal_position
    FROM sys.foreign_keys AS fk
    JOIN sys.foreign_key_columns AS fkc
      ON fkc.constraint_object_id = fk.object_id
    JOIN sys.tables AS t ON t.object_id = fk.parent_object_id
    JOIN sys.schemas AS s ON s.schema_id = t.schema_id
    JOIN sys.columns AS c
      ON c.object_id = fkc.parent_object_id
     AND c.column_id = fkc.parent_column_id
    JOIN sys.tables AS rt ON rt.object_id = fk.referenced_object_id
    JOIN sys.schemas AS rs ON rs.schema_id = rt.schema_id
    JOIN sys.columns AS rc
      ON rc.object_id = fkc.referenced_object_id
     AND rc.column_id = fkc.referenced_column_id
   ORDER BY s.name, t.name, fk.name, fkc.constraint_column_id
`;

export async function introspectMSSQL(
  db: MSSQLQueryable,
  options: MSSQLIntrospectOptions = {}
): Promise<Namespace[]> {
  const selected = options.schemas ? new Set(options.schemas) : undefined;
  const schemaResult = await db.query<SchemaRow>(SCHEMAS_SQL);
  const schemaNames = schemaResult.recordset
    .map((row) => row.schema_name)
    .filter((name) => !selected || selected.has(name));

  if (schemaNames.length === 0) return [];

  const schemaSet = new Set(schemaNames);

  const columnResult = await db.query<ColumnRow>(COLUMNS_SQL);
  const columns = columnResult.recordset.filter((row) =>
    schemaSet.has(row.table_schema)
  );
  const columnsByTable = groupBy(columns, (row) =>
    tableKey(row.table_schema, row.table_name)
  );

  const tableCommentResult =
    await db.query<TableCommentRow>(TABLE_COMMENTS_SQL);
  const tableComments = new Map<string, string>();
  for (const row of tableCommentResult.recordset) {
    if (schemaSet.has(row.table_schema) && row.table_comment) {
      tableComments.set(
        tableKey(row.table_schema, row.table_name),
        row.table_comment
      );
    }
  }

  const columnCommentResult =
    await db.query<ColumnCommentRow>(COLUMN_COMMENTS_SQL);
  const columnComments = new Map<string, string>();
  for (const row of columnCommentResult.recordset) {
    if (schemaSet.has(row.table_schema) && row.column_comment) {
      columnComments.set(
        `${row.table_schema}\u0000${row.table_name}\u0000${row.column_name}`,
        row.column_comment
      );
    }
  }

  const indexResult = await db.query<IndexRow>(INDEXES_SQL);
  const indexGroups = groupBy(
    indexResult.recordset.filter((row) => schemaSet.has(row.table_schema)),
    (row) => `${row.table_schema}\u0000${row.table_name}\u0000${row.index_name}`
  );
  const primaryKeys = new Map<string, string[]>();
  const uniqueIndexes = new Map<string, string[][]>();
  const plainIndexes = new Map<string, string[][]>();

  for (const rows of indexGroups.values()) {
    const first = rows[0];
    // `groupBy` never yields an empty group.
    /* v8 ignore start */
    if (!first) continue;
    /* v8 ignore stop */

    const indexColumns = rows
      .slice()
      .sort((a, b) => a.key_ordinal - b.key_ordinal)
      .map((row) => row.column_name);
    const key = tableKey(first.table_schema, first.table_name);

    if (toBoolean(first.is_primary_key)) {
      primaryKeys.set(key, indexColumns);
      continue;
    }

    if (toBoolean(first.is_unique)) {
      const list = uniqueIndexes.get(key) ?? [];
      list.push(indexColumns);
      uniqueIndexes.set(key, list);
    } else {
      const list = plainIndexes.get(key) ?? [];
      list.push(indexColumns);
      plainIndexes.set(key, list);
    }
  }

  const foreignKeyResult = await db.query<ForeignKeyRow>(FOREIGN_KEYS_SQL);
  const foreignKeyGroups = groupBy(
    foreignKeyResult.recordset.filter((row) => schemaSet.has(row.table_schema)),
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
      const options: string[] = [];

      if (first.delete_rule && first.delete_rule !== "SET_NULL") {
        options.push(`onDelete: ${normalizeRule(first.delete_rule)}`);
      }
      if (first.update_rule && first.update_rule !== "NO_ACTION") {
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
    const options: string[] = [];

    if (row.delete_rule && row.delete_rule !== "SET_NULL") {
      options.push(`onDelete: ${normalizeRule(row.delete_rule)}`);
    }
    if (row.update_rule && row.update_rule !== "NO_ACTION") {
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
  for (const [key, attributes] of compositeForeignKeysByTable) {
    const [schema] = splitTableKey(key);
    const entries = compositeFksBySchema.get(schema);
    if (entries) entries.push([key, attributes]);
    else compositeFksBySchema.set(schema, [[key, attributes]]);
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

    for (const key of columnsBySchema.get(schemaName) ?? []) {
      const [, tableName] = splitTableKey(key);
      // `keys` is derived from `columnsByTable`, so the lookup always succeeds.
      /* v8 ignore start */
      const rows = columnsByTable.get(key) ?? [];
      /* v8 ignore stop */
      const primaryKey = primaryKeys.get(key) ?? [];
      const columnNotes = new Map<string, string>();
      const builtColumns: BuiltColumn[] = rows.map((row) => {
        const note = columnComments.get(
          `${schemaName}\u0000${tableName}\u0000${row.column_name}`
        );
        if (note) {
          columnNotes.set(row.column_name, note);
        }

        return {
          name: row.column_name,
          field: buildField(row),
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
          uniqueConstraints: [],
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
    namespaces.push(buildNamespace(schemaName, entities, [], refs));
  }

  return namespaces;
}

function buildField(row: ColumnRow): Field {
  const mapped = mapMSSQLType(row);
  let type = mapped.type;
  let typeArgs = mapped.typeArgs;
  let isSerial = false;

  const integer =
    mapped.type === "integer" ||
    mapped.type === "bigint" ||
    mapped.type === "smallint";

  if (integer && toBoolean(row.is_identity)) {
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
    nullability: toBoolean(row.is_nullable) ? "nullable" : "not_null",
    attributes,
  };
}

function mapMSSQLType(row: ColumnRow): {
  type: string;
  typeArgs?: string[];
} {
  const dataType = row.data_type.toLowerCase();

  switch (dataType) {
    case "int":
      return { type: "integer" };
    case "bigint":
      return { type: "bigint" };
    case "smallint":
    case "tinyint":
      return { type: "smallint" };
    case "bit":
      return { type: "boolean" };
    case "decimal":
    case "numeric":
      return {
        type: "numeric",
        typeArgs: [String(row.precision), String(row.scale)],
      };
    case "money":
    case "smallmoney":
      return {
        type: "numeric",
        typeArgs: [String(row.precision), String(row.scale)],
      };
    case "float":
      return { type: "double" };
    case "real":
      return { type: "real" };
    case "datetime":
    case "datetime2":
    case "smalldatetime":
      return { type: "timestamp" };
    case "datetimeoffset":
      return { type: "timestamptz" };
    case "date":
      return { type: "date" };
    case "time":
      return { type: "time" };
    case "char":
      return { type: "char", typeArgs: lengthArgs(row) };
    case "nchar":
      return { type: "char", typeArgs: lengthArgs(row, true) };
    case "varchar":
      return { type: "varchar", typeArgs: lengthArgs(row) };
    case "nvarchar":
      return { type: "varchar", typeArgs: lengthArgs(row, true) };
    case "text":
    case "ntext":
      return { type: "text" };
    case "binary":
    case "varbinary":
    case "image":
    case "rowversion":
    case "timestamp":
      return { type: "blob" };
    case "uniqueidentifier":
      return { type: "uuid" };
    case "xml":
      return { type: "xml" };
    case "json":
      return { type: "json" };
    default:
      if (/^[a-z_][a-z0-9_]*$/.test(dataType)) {
        return { type: dataType };
      }
      return { type: "text" };
  }
}

function lengthArgs(row: ColumnRow, unicode = false): string[] | undefined {
  if (row.max_length === -1) return ["max"];
  const length = unicode ? row.max_length / 2 : row.max_length;
  return length > 0 ? [String(length)] : undefined;
}

function normalizeDefault(
  value: string | null,
  isBoolean: boolean
): string | undefined {
  if (!value) return undefined;

  const raw = stripOuterParens(value);
  if (!raw || raw.toUpperCase() === "NULL") return undefined;

  const unicodeString = raw.match(/^N'(.*)'$/s);
  if (unicodeString) {
    // The pattern always captures group 1 when it matches.
    /* v8 ignore start */
    return (unicodeString[1] ?? "").replace(/''/g, "'");
    /* v8 ignore stop */
  }

  const stringMatch = raw.match(/^'(.*)'$/s);
  if (stringMatch) {
    // The pattern always captures group 1 when it matches.
    /* v8 ignore start */
    return (stringMatch[1] ?? "").replace(/''/g, "'");
    /* v8 ignore stop */
  }

  if (
    /^getdate\(\)$/i.test(raw) ||
    /^sysdatetime\(\)$/i.test(raw) ||
    /^current_timestamp$/i.test(raw)
  ) {
    return "now()";
  }
  if (/^newid\(\)$/i.test(raw)) return "uuid()";
  if (/^(true|false)$/i.test(raw)) return raw.toLowerCase();

  if (/^[+-]?\d+(\.\d+)?$/.test(raw)) {
    if (isBoolean) {
      return raw === "1" ? "true" : "false";
    }
    return raw;
  }

  if (/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/.test(raw)) return raw;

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

function stripOuterParens(value: string): string {
  let result = value.trim();

  while (
    result.startsWith("(") &&
    result.endsWith(")") &&
    isFullyWrapped(result)
  ) {
    result = result.slice(1, -1).trim();
  }

  return result;
}

function isFullyWrapped(value: string): boolean {
  let depth = 0;
  let inString = false;

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];

    if (char === "'") {
      if (inString && value[index + 1] === "'") {
        index += 1;
        continue;
      }
      inString = !inString;
      continue;
    }

    if (inString) continue;

    if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth === 0) return index === value.length - 1;
    }
  }

  // `stripOuterParens` only calls this for values starting with "(" and ending
  // with ")", so the depth always returns to zero before the scan completes.
  /* v8 ignore start */
  return false;
  /* v8 ignore stop */
}

function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}
