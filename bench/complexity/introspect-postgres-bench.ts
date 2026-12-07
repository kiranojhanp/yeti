import { resolve } from "node:path";

const introspectModule = await import(
  process.env.YETI_INTROSPECT_PG_SRC
    ? resolve(process.env.YETI_INTROSPECT_PG_SRC)
    : new URL("../../packages/introspect/src/postgres.ts", import.meta.url).href
);
const introspectPostgres = introspectModule.introspectPostgres as (
  db: unknown,
  options: { schemas: string[] }
) => Promise<unknown>;

const SCHEMAS = 40;
const TABLES_PER_SCHEMA = 40;
const COLUMNS = 10;

function schemaRows() {
  return Array.from({ length: SCHEMAS }, (_, index) => ({
    schema_name: `s${index}`,
  }));
}

function columnRows() {
  const rows: unknown[] = [];
  for (let s = 0; s < SCHEMAS; s++) {
    for (let t = 0; t < TABLES_PER_SCHEMA; t++) {
      for (let c = 0; c < COLUMNS; c++) {
        rows.push({
          table_schema: `s${s}`,
          table_name: `t${t}`,
          column_name: c === 0 ? "id" : `c${c}`,
          data_type: c === 0 ? "integer" : "text",
          udt_name: c === 0 ? "int4" : "text",
          is_nullable: c === 0 ? "NO" : "YES",
          column_default: null,
          character_maximum_length: null,
          numeric_precision: null,
          numeric_scale: null,
          ordinal_position: c + 1,
          is_identity: "NO",
        });
      }
    }
  }
  return rows;
}

function constraintRows() {
  const rows: unknown[] = [];
  for (let s = 0; s < SCHEMAS; s++) {
    for (let t = 0; t < TABLES_PER_SCHEMA; t++) {
      rows.push({
        table_schema: `s${s}`,
        table_name: `t${t}`,
        constraint_name: `t${t}_pkey`,
        constraint_type: "PRIMARY KEY",
        column_name: "id",
        ordinal_position: 1,
      });
    }
  }
  return rows;
}

function indexRows() {
  const rows: unknown[] = [];
  for (let s = 0; s < SCHEMAS; s++) {
    for (let t = 0; t < TABLES_PER_SCHEMA; t++) {
      rows.push({
        schema_name: `s${s}`,
        table_name: `t${t}`,
        index_name: `t${t}_c1_idx`,
        is_unique: false,
        column_name: "c1",
        position: 1,
        key_count: 1,
      });
    }
  }
  return rows;
}

function foreignKeyRows() {
  const rows: unknown[] = [];
  for (let s = 0; s < SCHEMAS; s++) {
    for (let t = 1; t < TABLES_PER_SCHEMA; t++) {
      rows.push({
        constraint_name: `t${t}_parent_fk`,
        table_schema: `s${s}`,
        table_name: `t${t}`,
        column_name: "c2",
        foreign_table_schema: `s${s}`,
        foreign_table_name: `t${t - 1}`,
        foreign_column_name: "id",
        delete_rule: "SET NULL",
        update_rule: "NO ACTION",
        ordinal_position: 1,
      });
    }
  }
  return rows;
}

class FakePostgres {
  private readonly schemas = schemaRows();
  private readonly columns = columnRows();
  private readonly constraints = constraintRows();
  private readonly indexes = indexRows();
  private readonly foreignKeys = foreignKeyRows();

  async query(sql: string): Promise<{ rows: unknown[] }> {
    if (sql.includes("information_schema.schemata")) {
      return { rows: this.schemas };
    }
    if (sql.includes("JOIN pg_enum")) return { rows: [] };
    if (sql.includes("t.typtype = 'c'")) return { rows: [] };
    if (sql.includes("information_schema.table_constraints")) {
      return { rows: this.constraints };
    }
    if (sql.includes("information_schema.columns c")) {
      return {
        rows: sql.includes("information_schema.views") ? [] : this.columns,
      };
    }
    if (sql.includes("FROM pg_index ix")) return { rows: this.indexes };
    if (sql.includes("c.contype = 'f'")) return { rows: this.foreignKeys };
    return { rows: [] };
  }
}

function bench(
  name: string,
  fn: () => Promise<unknown>,
  iterations = 3
): Promise<void> {
  return (async () => {
    for (let i = 0; i < 2; i++) await fn();
    const samples: number[] = [];
    for (let i = 0; i < iterations; i++) {
      const start = performance.now();
      await fn();
      samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    console.log(
      `${name} ${samples[samples.length >> 1]!.toFixed(2)} ms (min ${samples[0]!.toFixed(2)})`
    );
  })();
}

const schemas = Array.from({ length: SCHEMAS }, (_, index) => `s${index}`);
await bench("introspect.postgres.big", () =>
  introspectPostgres(new FakePostgres(), { schemas })
);
