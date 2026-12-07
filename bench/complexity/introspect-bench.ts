import { resolve } from "node:path";

const introspectModule = await import(
  process.env.YETI_INTROSPECT_SRC
    ? resolve(process.env.YETI_INTROSPECT_SRC)
    : new URL("../../packages/introspect/src/sqlite.ts", import.meta.url).href
);
const introspectSQLite = introspectModule.introspectSQLite as (
  db: unknown
) => unknown;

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

/**
 * Pure-JS stand-in for better-sqlite3's PRAGMA output. This benchmarks the
 * introspection algorithm without a native module, so the same script can run
 * against the old and new source trees.
 */
class FakeSqlite {
  readonly tables: TableRow[] = [];
  readonly columns = new Map<string, TableInfoRow[]>();
  readonly indexes = new Map<string, IndexListRow[]>();
  readonly indexInfo = new Map<string, IndexInfoRow[]>();
  readonly foreignKeys = new Map<string, ForeignKeyRow[]>();

  constructor(tableCount: number, columnCount: number) {
    for (let t = 0; t < tableCount; t++) {
      const name = `table_${t}`;
      this.tables.push({
        name,
        sql: `CREATE TABLE ${name} (id INTEGER PRIMARY KEY AUTOINCREMENT)`,
      });

      const columns: TableInfoRow[] = [
        {
          cid: 0,
          name: "id",
          type: "INTEGER",
          notnull: 0,
          dflt_value: null,
          pk: 1,
        },
      ];
      for (let c = 0; c < columnCount; c++) {
        columns.push({
          cid: c + 1,
          name: `c${c}`,
          type: "TEXT",
          notnull: 0,
          dflt_value: null,
          pk: 0,
        });
      }
      if (t > 0) {
        columns.push({
          cid: columnCount + 1,
          name: "parent_id",
          type: "INTEGER",
          notnull: 0,
          dflt_value: null,
          pk: 0,
        });
      }
      this.columns.set(name, columns);

      const indexes: IndexListRow[] = [];
      for (let c = 0; c < columnCount; c += 2) {
        const indexName = `${name}_c${c}_idx`;
        indexes.push({
          seq: c / 2,
          name: indexName,
          unique: 0,
          origin: "c",
          partial: 0,
        });
        this.indexInfo.set(indexName, [
          { seqno: 0, cid: c + 1, name: `c${c}` },
        ]);
      }
      this.indexes.set(name, indexes);

      if (t > 0) {
        this.foreignKeys.set(name, [
          {
            id: 0,
            seq: 0,
            table: `table_${t - 1}`,
            from: "parent_id",
            to: "id",
            on_update: "NO ACTION",
            on_delete: "CASCADE",
            match: "NONE",
          },
        ]);
      }
    }
  }

  prepare(sql: string) {
    return {
      all: (..._params: unknown[]) => this.query(sql),
    };
  }

  private query(sql: string): unknown[] {
    if (sql.startsWith("SELECT name, sql FROM sqlite_master")) {
      return this.tables;
    }
    const table =
      /PRAGMA (?:table_info|index_list|foreign_key_list)\("([^"]+)"\)/.exec(
        sql
      )?.[1];
    if (table) {
      if (sql.includes("PRAGMA table_info"))
        return this.columns.get(table) ?? [];
      if (sql.includes("PRAGMA index_list"))
        return this.indexes.get(table) ?? [];
      return this.foreignKeys.get(table) ?? [];
    }
    const index = /PRAGMA index_info\("([^"]+)"\)/.exec(sql)?.[1];
    if (index) return this.indexInfo.get(index) ?? [];
    return [];
  }
}

function bench(name: string, fn: () => unknown, iterations = 5): void {
  for (let i = 0; i < 2; i++) fn();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    `${name} ${samples[samples.length >> 1]!.toFixed(2)} ms (min ${samples[0]!.toFixed(2)})`
  );
}

for (const tables of [200, 500]) {
  const db = new FakeSqlite(tables, 8);
  bench(`introspect.sqlite.${tables}`, () => introspectSQLite(db), 3);
}
