import type { Attribute, Entity, Field, Namespace, Ref } from "@yeti-org/parse";
import { buildRef, disambiguateInverses } from "./relations";

export interface SQLiteQueryable {
  prepare(sql: string): {
    all(...params: any[]): any[];
  };
}

export interface SQLiteIntrospectOptions {
  namespace?: string;
}

interface TableRow {
  name: string;
  sql: string | null;
}

interface TableInfoRow {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

interface ForeignKeyRow {
  id: number;
  seq: number;
  table: string;
  from: string;
  to: string | null;
  on_update: string;
  on_delete: string;
  match: string;
}

interface IndexListRow {
  seq: number;
  name: string;
  unique: number;
  origin: string;
  partial: number;
}

interface IndexInfoRow {
  seqno: number;
  cid: number;
  name: string | null;
}

function quoteSqliteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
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

export function introspectSQLite(
  db: SQLiteQueryable,
  options: SQLiteIntrospectOptions = {}
): Namespace[] {
  const namespaceName = options.namespace ?? "main";
  const tables = db
    .prepare(
      `SELECT name, sql FROM sqlite_master
        WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
        ORDER BY name`
    )
    .all() as TableRow[];

  const tableInfo = new Map<string, TableInfoRow[]>();
  for (const table of tables) {
    tableInfo.set(
      table.name,
      db
        .prepare(`PRAGMA table_info(${quoteSqliteIdentifier(table.name)})`)
        .all() as TableInfoRow[]
    );
  }

  const pkColumnsByTable = new Map<string, string[]>();
  for (const table of tables) {
    const info = tableInfo.get(table.name);
    // `tableInfo` is populated from the same table list.
    /* v8 ignore start */
    const columns = info ?? [];
    /* v8 ignore stop */
    pkColumnsByTable.set(
      table.name,
      columns
        .filter((column) => column.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((column) => column.name)
    );
  }

  const entities: Entity[] = [];
  const refs: Ref[] = [];

  for (const table of tables) {
    const info = tableInfo.get(table.name);
    const keyInfo = pkColumnsByTable.get(table.name);
    // These maps are populated from the same table list.
    /* v8 ignore start */
    const columns = info ?? [];
    const pkColumns = keyInfo ?? [];
    /* v8 ignore stop */
    const compositePrimaryKey = pkColumns.length > 1;
    // User tables always have SQL in sqlite_master.
    /* v8 ignore start */
    const autoIncrement = /AUTOINCREMENT/i.test(table.sql ?? "");
    /* v8 ignore stop */
    const fields = columns.map((column) =>
      buildField(column, pkColumns, compositePrimaryKey, autoIncrement)
    );
    const fieldByName = new Map(fields.map((field) => [field.name, field]));

    const entityAttributes: Attribute[] = [];
    if (compositePrimaryKey) {
      entityAttributes.push({ name: "primary_key", params: pkColumns });
    }

    const indexes = db
      .prepare(`PRAGMA index_list(${quoteSqliteIdentifier(table.name)})`)
      .all() as IndexListRow[];

    for (const index of indexes) {
      if (index.origin === "pk") continue;

      const info = db
        .prepare(`PRAGMA index_info(${quoteSqliteIdentifier(index.name)})`)
        .all() as IndexInfoRow[];

      if (info.some((row) => !row.name)) continue;

      const indexColumns = info
        .slice()
        .sort((a, b) => a.seqno - b.seqno)
        .map((row) => row.name as string);
      const isUnique = index.unique === 1 || index.origin === "u";

      if (isUnique) {
        if (indexColumns.length === 1) {
          if (pkColumns.includes(indexColumns[0])) continue;
          const field = fieldByName.get(indexColumns[0]);
          if (
            field &&
            !field.attributes.some((attribute) => attribute.name === "unique")
          ) {
            field.attributes.push({ name: "unique", params: [] });
          }
        } else {
          entityAttributes.push({
            name: "unique",
            params: indexColumns,
          });
        }
      } else if (indexColumns.length === 1) {
        const field = fieldByName.get(indexColumns[0]);
        if (
          field &&
          !field.attributes.some((attribute) => attribute.name === "index")
        ) {
          field.attributes.push({ name: "index", params: [] });
        }
      } else {
        entityAttributes.push({ name: "index", params: indexColumns });
      }
    }

    const foreignKeys = db
      .prepare(`PRAGMA foreign_key_list(${quoteSqliteIdentifier(table.name)})`)
      .all() as ForeignKeyRow[];
    const foreignKeyGroups = groupBy(foreignKeys, (row) => String(row.id));
    const fallbackBodyAttributes: Attribute[] = [];

    for (const rows of foreignKeyGroups.values()) {
      if (rows.length !== 1) {
        // `groupBy` never yields an empty group.
        /* v8 ignore start */
        const first = rows[0];
        if (!first) continue;
        /* v8 ignore stop */

        const ordered = rows.slice().sort((a, b) => a.seq - b.seq);
        const localColumns = ordered.map((row) => row.from);
        const targetColumns = ordered.map((row) => {
          if (row.to) return row.to;
          const primaryKeys = pkColumnsByTable.get(row.table) ?? [];
          return primaryKeys[row.seq] ?? row.from;
        });

        const options: string[] = [];
        if (first.on_delete && first.on_delete !== "SET NULL") {
          options.push(`onDelete: ${normalizeRule(first.on_delete)}`);
        }
        if (first.on_update && first.on_update !== "NO ACTION") {
          options.push(`onUpdate: ${normalizeRule(first.on_update)}`);
        }

        if (tableInfo.has(first.table)) {
          refs.push(
            buildRef({
              sourceTable: table.name,
              sourceColumns: localColumns,
              targetTable: first.table,
              targetColumns,
              options,
            })
          );
        } else {
          fallbackBodyAttributes.push({
            name: "fk",
            params: [
              `(${localColumns.join(", ")})`,
              `> ${first.table}.(${targetColumns.join(", ")})`,
              ...options,
            ],
          });
        }
        continue;
      }

      // `groupBy` never yields an empty group.
      /* v8 ignore start */
      const foreignKey = rows[0];
      if (!foreignKey) continue;
      /* v8 ignore stop */
      const targetPrimaryKeys = pkColumnsByTable.get(foreignKey.table) ?? [];
      const targetColumn =
        foreignKey.to ??
        (targetPrimaryKeys.length === 1 ? targetPrimaryKeys[0] : undefined);

      if (!targetColumn) continue;

      const options: string[] = [];
      if (foreignKey.on_delete && foreignKey.on_delete !== "SET NULL") {
        options.push(`onDelete: ${normalizeRule(foreignKey.on_delete)}`);
      }
      if (foreignKey.on_update && foreignKey.on_update !== "NO ACTION") {
        options.push(`onUpdate: ${normalizeRule(foreignKey.on_update)}`);
      }

      const field = fieldByName.get(foreignKey.from);
      // A foreign-key column always exists on its source table.
      /* v8 ignore start */
      if (field) {
      /* v8 ignore stop */
        if (!tableInfo.has(foreignKey.table)) {
          field.attributes.push({
            name: "fk",
            params: [`> ${foreignKey.table}.${targetColumn}`, ...options],
          });
          continue;
        }

        refs.push(
          buildRef({
            sourceTable: table.name,
            sourceColumns: [foreignKey.from],
            targetTable: foreignKey.table,
            targetColumns: [targetColumn],
            options,
          })
        );
      }
    }

    entities.push({
      name: table.name,
      fields,
      attributes: entityAttributes,
      bodyAttributes:
        fallbackBodyAttributes.length > 0 ? fallbackBodyAttributes : undefined,
    });
  }

  disambiguateInverses(refs);

  return [{ name: namespaceName, entities, enums: [], refs }];
}

function buildField(
  column: TableInfoRow,
  pkColumns: string[],
  compositePrimaryKey: boolean,
  autoIncrement: boolean
): Field {
  const mapped = mapSQLiteType(column.type);
  const isPrimaryKey = pkColumns.includes(column.name);
  const singlePrimaryKey = pkColumns.length === 1 && isPrimaryKey;
  const integerAffinity = mapped.type === "integer";

  let type = mapped.type;
  let typeArgs = mapped.typeArgs;
  let isSerial = false;

  if (
    singlePrimaryKey &&
    integerAffinity &&
    (autoIncrement || column.type.toUpperCase().includes("INT"))
  ) {
    type = "serial";
    typeArgs = undefined;
    isSerial = true;
  }

  const attributes: Attribute[] = [];

  if (singlePrimaryKey) {
    attributes.push({ name: "pk", params: [] });
  }

  if (!isSerial && column.dflt_value !== null) {
    const defaultValue = normalizeDefault(
      column.dflt_value,
      mapped.type === "boolean"
    );
    if (defaultValue !== undefined) {
      attributes.push({ name: "default", params: [defaultValue] });
    }
  }

  return {
    name: column.name,
    type,
    typeArgs,
    nullability: column.notnull === 1 || isPrimaryKey ? "not_null" : "nullable",
    attributes,
  };
}

function mapSQLiteType(type: string): {
  type: string;
  typeArgs?: string[];
} {
  const trimmed = type.trim();
  const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_ ]*?)(?:\(([^)]*)\))?$/);

  if (!match) {
    return { type: "blob" };
  }

  const base = match[1].trim().toUpperCase();
  const args = match[2]
    ? match[2].split(",").map((part) => part.trim())
    : undefined;

  if (base.includes("INT")) {
    if (base.includes("BIG")) return { type: "bigint" };
    if (base.includes("SMALL")) return { type: "smallint" };
    return { type: "integer" };
  }
  if (base.includes("CHAR") || base.includes("CLOB") || base.includes("TEXT")) {
    return {
      type: base.includes("CHAR") ? "varchar" : "text",
      typeArgs: args,
    };
  }
  if (base.includes("BLOB") || base === "") return { type: "blob" };
  if (base.includes("REAL") || base.includes("FLOA") || base.includes("DOUB")) {
    return { type: "real" };
  }
  if (base.includes("BOOL")) return { type: "boolean" };
  if (base.includes("TIMESTAMP") || base.includes("DATETIME")) {
    return { type: "timestamp" };
  }
  if (base === "DATE") return { type: "date" };
  if (base === "TIME") return { type: "time" };
  if (base.includes("JSON")) return { type: "json" };
  if (base.includes("NUMERIC") || base.includes("DECIMAL")) {
    return { type: "numeric", typeArgs: args };
  }

  return { type: "numeric", typeArgs: args };
}

function normalizeDefault(
  value: string,
  isBoolean: boolean
): string | undefined {
  const raw = value.trim();
  if (!raw || raw.toUpperCase() === "NULL") return undefined;

  if (/^CURRENT_TIMESTAMP$/i.test(raw)) return "now()";
  if (/^(CURRENT_DATE|CURRENT_TIME)$/i.test(raw)) return raw.toUpperCase();
  if (/^true$/i.test(raw)) return "true";
  if (/^false$/i.test(raw)) return "false";
  if (/^[+-]?\d+(\.\d+)?$/.test(raw)) {
    if (isBoolean && (raw === "1" || raw === "0")) {
      return raw === "1" ? "true" : "false";
    }
    return raw;
  }

  const stringMatch = raw.match(/^'(.*)'$/s);
  if (stringMatch) {
    return stringMatch[1].replace(/''/g, "'");
  }

  return undefined;
}

function normalizeRule(rule: string): string {
  return rule.toLowerCase().replace(/\s+/g, "_");
}
