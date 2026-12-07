import { YetiParser, analyzeRelations } from "@yeti/parse";
import type { Namespace } from "@yeti/parse";
import { packNamespace, createScratch } from "./src/pack";
import { computeRelationsTs } from "./src/ts-kernel";
import { WasmRelations } from "./src/wasm";

const sampleSchema = `namespace app:
  entity users:
    id: integer @pk
    email: varchar(255)!
    posts: posts[] @relation('PostAuthor', <)

  entity posts:
    id: integer @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    author: users @relation('PostAuthor', >, from: author_id, references: id)
    tags: tags[]

  entity tags:
    id: integer @pk
    posts: posts[]

  entity lonely:
    id: integer @pk
    parent: lonely[]
`;

const edgeSchema = `namespace edge:
  entity Users:
    id: integer @pk
    friends: users[]
    best_friend: Users

  entity nodes:
    id: integer @pk
    children: nodes[]
    parent: nodes @relation(<)

  entity a:
    id: integer @pk
    bs: b[]
  entity b:
    id: integer @pk
    as: a[]
  entity c:
    id: integer @pk
    self: c[]
    no_rel: missing[]
`;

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

function runTs(node: Namespace): Uint8Array {
  const packed = packNamespace(node);
  const scratch = createScratch(packed);
  computeRelationsTs(packed, scratch);
  return scratch.outKind.slice();
}

const wasm = new WasmRelations();

function assertEqual(
  label: string,
  actual: Uint8Array,
  expected: Uint8Array
): void {
  if (actual.length !== expected.length) {
    throw new Error(`${label}: length ${actual.length} != ${expected.length}`);
  }
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] !== expected[i]) {
      throw new Error(
        `${label}: index ${i} wasm/ts=${actual[i]} expected ${expected[i]}`
      );
    }
  }
  console.log(`ok  ${label} (${actual.length} fields)`);
}

for (const [name, source] of [
  ["sample", sampleSchema],
  ["edges", edgeSchema],
] as const) {
  const parsed = new YetiParser(source).parse();
  if (parsed.errors.length) {
    throw new Error(
      `${name}: ${parsed.errors.map((e) => e.message).join(", ")}`
    );
  }
  for (const namespace of parsed.ast) {
    const expected = kindsFromAnalyze(namespace);
    const ts = runTs(namespace);
    const wasmOut = wasm.compute(packNamespace(namespace));
    assertEqual(`${name}/${namespace.name} ts vs analyze`, ts, expected);
    assertEqual(`${name}/${namespace.name} wasm vs analyze`, wasmOut, expected);
  }
}

// Randomized parity sweep: mix relation shapes, arrays, and case variations.
function randomSchema(
  seed: number,
  entityCount: number,
  fieldsPerEntity: number
): string {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const lines = ["namespace fuzz:"];
  for (let e = 0; e < entityCount; e++) {
    const entityName = `entity_${e}`;
    lines.push(`  entity ${entityName}:`);
    lines.push(`    id: serial @pk`);
    for (let f = 0; f < fieldsPerEntity; f++) {
      const roll = rand();
      const target = `entity_${Math.floor(rand() * entityCount)}`;
      if (roll < 0.25) {
        lines.push(`    rel_${f}: ${target}[]`);
      } else if (roll < 0.45) {
        const op = rand() < 0.33 ? "<" : rand() < 0.5 ? ">" : "<>";
        lines.push(`    rel_${f}: ${target}[] @relation(${op})`);
      } else if (roll < 0.55) {
        lines.push(`    rel_${f}: ${target}`);
      } else {
        lines.push(`    col_${f}: varchar(20)`);
      }
    }
  }
  return lines.join("\n") + "\n";
}

for (let seed = 1; seed <= 25; seed++) {
  const parsed = new YetiParser(randomSchema(seed, 12, 8)).parse();
  if (parsed.errors.length) {
    throw new Error(
      `fuzz ${seed}: ${parsed.errors.map((e) => e.message).join(", ")}`
    );
  }
  for (const namespace of parsed.ast) {
    const expected = kindsFromAnalyze(namespace);
    const ts = runTs(namespace);
    const wasmOut = wasm.compute(packNamespace(namespace));
    assertEqual(`fuzz ${seed} ts`, ts, expected);
    assertEqual(`fuzz ${seed} wasm`, wasmOut, expected);
  }
}

console.log("\nAll parity checks passed.");
