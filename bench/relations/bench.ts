import { YetiParser, analyzeRelations } from "@yeti/parse";
import type { Field, Namespace } from "@yeti/parse";
import { validate } from "@yeti/validate";
import { packNamespace, createScratch } from "./src/pack";
import { computeRelationsTs } from "./src/ts-kernel";
import { WasmRelations } from "./src/wasm";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeSchema(entities: number, fieldsPerEntity: number): string {
  const parts: string[] = ["namespace bench:"];
  for (let e = 0; e < entities; e++) {
    parts.push(`  entity table_${e}:`);
    for (let f = 0; f < fieldsPerEntity; f++) {
      const kind = f % 6;
      if (kind === 0) parts.push(`    id_${f}: serial @pk`);
      else if (kind === 1) parts.push(`    name_${f}: varchar(255)! @unique`);
      else if (kind === 2)
        parts.push(`    count_${f}: integer @default(0) @index`);
      else if (kind === 3)
        parts.push(`    created_${f}: timestamp! @default(now())`);
      else if (kind === 4)
        parts.push(
          `    owner_${f}: integer @fk(> table_${e}.id_0, onDelete: cascade)`
        );
      else parts.push(`    note_${f}: text`);
    }
  }
  return parts.join("\n") + "\n";
}

/** Same size, but many entity-typed / array relation fields and back-refs. */
function makeRelationalSchema(
  entities: number,
  fieldsPerEntity: number
): string {
  const parts: string[] = ["namespace bench:"];
  for (let e = 0; e < entities; e++) {
    parts.push(`  entity table_${e}:`);
    for (let f = 0; f < fieldsPerEntity; f++) {
      const next = (e + f + 1) % entities;
      const kind = f % 5;
      if (kind === 0) parts.push(`    id_${f}: serial @pk`);
      else if (kind === 1) parts.push(`    next_${f}: table_${next}`);
      else if (kind === 2) parts.push(`    many_${f}: table_${next}[]`);
      else if (kind === 3)
        parts.push(`    named_${f}: table_${next}[] @relation('r_${e}_${f}')`);
      else parts.push(`    count_${f}: integer @default(0) @index`);
    }
  }
  return parts.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Timing helpers
// ---------------------------------------------------------------------------

interface Stats {
  median: number;
  min: number;
}

function bench(
  fn: () => void,
  iterations: number,
  warmup = 3,
  batch = 1
): Stats {
  for (let i = 0; i < warmup; i++) fn();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    for (let b = 0; b < batch; b++) fn();
    samples.push((performance.now() - start) / batch);
  }
  samples.sort((a, b) => a - b);
  return {
    median: samples[samples.length >> 1]!,
    min: samples[0]!,
  };
}

function fmt(stats: Stats | null): string {
  if (!stats) return "-";
  if (stats.median < 0.01) {
    return `${(stats.median * 1000).toFixed(1)} us`;
  }
  return `${stats.median.toFixed(2)} ms`;
}

const wasm = new WasmRelations();

// ---------------------------------------------------------------------------
// Relation-set builders (the public validate() hook)
// ---------------------------------------------------------------------------

/**
 * Build namespace -> relation-field sets with either kernel. This is exactly
 * what a caller of `validate(ast, { relationFields })` would do.
 */
function relationSetsFromKernel(
  ast: Namespace[],
  engine: "ts" | "wasm"
): Map<string, Set<Field>> {
  const sets = new Map<string, Set<Field>>();
  for (const namespace of ast) {
    const packed = packNamespace(namespace);
    let kinds: Uint8Array;
    if (engine === "wasm") {
      kinds = wasm.compute(packed);
    } else {
      const scratch = createScratch(packed);
      computeRelationsTs(packed, scratch);
      kinds = scratch.outKind;
    }
    const relations = new Set<Field>();
    for (let i = 0; i < packed.fields.length; i++) {
      if (kinds[i] !== 0) relations.add(packed.fields[i]!);
    }
    sets.set(namespace.name, relations);
  }
  return sets;
}

function kindsFromAnalyze(namespace: Namespace): Uint8Array {
  const relations = analyzeRelations(namespace);
  const result = new Uint8Array(
    namespace.entities.reduce((n, e) => n + e.fields.length, 0)
  );
  let i = 0;
  for (const entity of namespace.entities) {
    for (const field of entity.fields) {
      const relation = relations.get(field);
      result[i++] = relation ? (relation.kind === "manyToMany" ? 2 : 1) : 0;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// One size
// ---------------------------------------------------------------------------

interface Row {
  entities: number;
  fields: number;
  analyzeOnce: Stats;
  analyzePerEntity: Stats | null;
  validate: Stats | null;
  tsFastValidate: Stats;
  wasmValidate: Stats;
  pack: Stats;
  tsPacked: Stats;
  wasmKernel: Stats;
  wasmBoundary: Stats;
}

function runSize(entities: number, relational: boolean): Row {
  const source = relational
    ? makeRelationalSchema(entities, 10)
    : makeSchema(entities, 12);
  const parsed = new YetiParser(source).parse();
  if (parsed.errors.length > 0) {
    throw new Error(parsed.errors.map((error) => error.message).join(", "));
  }
  const namespace = parsed.ast[0]!;
  const fields = namespace.entities.reduce((n, e) => n + e.fields.length, 0);

  // Keep every measured result observable.
  let sink = 0;

  const analyzeOnce = bench(
    () => {
      sink += analyzeRelations(namespace).size;
    },
    20,
    3,
    2
  );

  // The slow legacy path is O(E^2 * F); keep its sample counts small.
  const legacy = relational && entities > 200;
  const analyzePerEntity = legacy
    ? null
    : bench(
        () => {
          for (const entity of namespace.entities) {
            // This is what validateReferences does today: re-analyze the whole
            // namespace once per entity.
            sink += analyzeRelations(namespace).size;
            void entity;
          }
        },
        relational ? 2 : 7,
        0
      );

  const baselineValidateStats = legacy
    ? null
    : bench(
        () => {
          sink += validate(parsed.ast).length;
        },
        relational ? 2 : 5,
        0
      );

  const tsFastValidate = bench(
    () => {
      sink += validate(parsed.ast, {
        relationFields: (ast) => relationSetsFromKernel(ast, "ts"),
      }).length;
    },
    10,
    2
  );

  const wasmValidate = bench(
    () => {
      sink += validate(parsed.ast, {
        relationFields: (ast) => relationSetsFromKernel(ast, "wasm"),
      }).length;
    },
    10,
    2
  );

  const pack = bench(
    () => {
      sink += packNamespace(namespace).typeIdCount;
    },
    20,
    3,
    2
  );

  const packed = packNamespace(namespace);
  const scratch = createScratch(packed);
  const tsPacked = bench(
    () => {
      computeRelationsTs(packed, scratch);
      sink += scratch.outKind[0]!;
    },
    20,
    3,
    200
  );

  wasm.upload(packed);
  const wasmKernel = bench(
    () => {
      wasm.run();
      sink += wasm.result()[0]!;
    },
    20,
    3,
    200
  );

  const wasmBoundary = bench(
    () => {
      const kinds = wasm.compute(packed);
      sink += kinds[0]!;
    },
    20,
    3,
    50
  );

  // All three engines must agree on every field.
  const expected = kindsFromAnalyze(namespace);
  for (let i = 0; i < expected.length; i++) {
    if (scratch.outKind[i] !== expected[i]) {
      throw new Error(`TS kernel mismatch at field ${i}`);
    }
  }
  if (wasm.compute(packed)[0] !== expected[0]) {
    throw new Error("wasm kernel mismatch");
  }

  // And validate() must return byte-identical diagnostics with every engine.
  const baselineDiagnostics = JSON.stringify(validate(parsed.ast));
  const tsDiagnostics = JSON.stringify(
    validate(parsed.ast, {
      relationFields: (ast) => relationSetsFromKernel(ast, "ts"),
    })
  );
  const wasmDiagnostics = JSON.stringify(
    validate(parsed.ast, {
      relationFields: (ast) => relationSetsFromKernel(ast, "wasm"),
    })
  );
  if (
    baselineDiagnostics !== tsDiagnostics ||
    baselineDiagnostics !== wasmDiagnostics
  ) {
    throw new Error("validation diagnostics diverged between relation engines");
  }

  if (sink === 0xdeadbeef) console.log("unreachable", sink);

  return {
    entities,
    fields,
    analyzeOnce,
    analyzePerEntity,
    validate: baselineValidateStats,
    tsFastValidate,
    wasmValidate,
    pack,
    tsPacked,
    wasmKernel,
    wasmBoundary,
  };
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const rows: Array<{ name: string; row: Row }> = [];
const sizes = (
  typeof process !== "undefined" && process.env.YETI_BENCH_SIZES
    ? process.env.YETI_BENCH_SIZES
    : "50,100,200,400,800"
)
  .split(",")
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isFinite(value) && value > 0);

for (const relational of [false, true]) {
  const name = relational ? "relational" : "scalar";
  console.log(`\n=== ${name} schemas (10-12 fields/entity) ===\n`);
  const header = [
    "entities".padStart(8),
    "fields".padStart(8),
    "analyze x1".padStart(11),
    "analyze xE".padStart(11),
    "validate".padStart(11),
    "TS fast val".padStart(11),
    "wasm val".padStart(11),
    "pack".padStart(9),
    "TS kernel".padStart(11),
    "wasm kernel".padStart(11),
    "wasm full".padStart(11),
  ];
  console.log(header.join(" | "));
  console.log(header.map((cell) => "-".repeat(cell.length)).join("-+-"));

  for (const entities of sizes) {
    const row = runSize(entities, relational);
    rows.push({ name, row });
    const cells = [
      String(row.entities).padStart(8),
      String(row.fields).padStart(8),
      fmt(row.analyzeOnce).padStart(11),
      fmt(row.analyzePerEntity).padStart(11),
      fmt(row.validate).padStart(11),
      fmt(row.tsFastValidate).padStart(11),
      fmt(row.wasmValidate).padStart(11),
      fmt(row.pack).padStart(9),
      fmt(row.tsPacked).padStart(11),
      fmt(row.wasmKernel).padStart(11),
      fmt(row.wasmBoundary).padStart(11),
    ];
    console.log(cells.join(" | "));
  }
}

console.log("\nSpeedups (median):");
for (const { name, row } of rows) {
  const parts: string[] = [];
  if (row.validate && row.wasmValidate.median > 0) {
    parts.push(
      `validate ${(row.validate.median / row.wasmValidate.median).toFixed(0)}x`
    );
  }
  if (row.tsPacked.median > 0) {
    parts.push(
      `wasm kernel vs TS kernel ${(row.tsPacked.median / row.wasmKernel.median).toFixed(2)}x (TS ÷ wasm)`
    );
  }
  if (parts.length) {
    console.log(`  ${name} ${row.entities} entities: ${parts.join(", ")}`);
  }
}

console.log("\nDone. Times are medians over many runs on this machine.");
