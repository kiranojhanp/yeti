# Relations: TypeScript vs WebAssembly

This directory measures the hottest part of Yeti's validation pipeline — relation
analysis — in three forms:

| Engine                | File                             | Description                                                                     |
| --------------------- | -------------------------------- | ------------------------------------------------------------------------------- |
| Current TypeScript    | `@yeti/parse` `analyzeRelations` | Object/`Map` based, called per entity by `validateReferences`                   |
| Flat TypeScript       | `src/ts-kernel.ts`               | The AssemblyScript kernel's algorithm, written in TS over packed integer arrays |
| AssemblyScript / wasm | `assembly/relations.ts`          | Same algorithm compiled to wasm (`relations.wasm`)                              |

The flat TS kernel exists so the comparison is fair: it uses the same packed
input, the same single-pass algorithm, and the same scratch buffers. The only
difference between it and the wasm kernel is the language/runtime.

## Layout

```
assembly/relations.ts   AssemblyScript source (exported `compute`)
relations.wasm          Compiled module (regenerate with the command below)
src/pack.ts             AST -> interned integer arrays
src/ts-kernel.ts        Pure TypeScript kernel over those arrays
src/wasm.ts             wasm loader, arena allocation, upload/run/result
test.ts                 Parity tests against analyzeRelations (sample + fuzz)
bench.ts                Benchmark harness and report tables
legacy-baseline.ts      One-shot timings of the slow O(E^2) path at 400/800
REPORT.md               Findings and raw numbers
```

## Reproduce

```bash
# from the repository root
bun install                       # assemblyscript is a root devDependency
bun run bench:relations           # build wasm, run parity tests, then benchmarks
```

Or individually:

```bash
asc bench/relations/assembly/relations.ts -O --noAssert --exportRuntime \
  -o bench/relations/relations.wasm
bun bench/relations/test.ts
bun bench/relations/bench.ts
bun bench/relations/legacy-baseline.ts   # slow: ~2 minutes, one run per size
```

To reproduce the whole-pipeline profile (parse / validate / generate / format):

```bash
bun bench/profile.ts
```

The benchmark prints medians for 50–800 entity schemas, with two shapes:

- **scalar**: ordinary columns, FKs, indexes — few relation fields.
- **relational**: every entity points at another entity with scalar, array,
  and explicitly named relation fields.

Set `YETI_BENCH_SIZES` to limit the run, e.g. `YETI_BENCH_SIZES=200,400`.

To sanity-check the results on a different JavaScript engine, bundle for Node:

```bash
bun build bench/relations/bench.ts --target node --format esm \
  --outfile bench/relations/src/.bench-node.mjs
YETI_RELATIONS_WASM="$PWD/bench/relations/relations.wasm" \
YETI_BENCH_SIZES=200,400 node bench/relations/src/.bench-node.mjs
```

## What the wasm module does

`compute(...)` is the relation-analysis kernel. It takes flat integer arrays:

- entity name id per entity,
- owner entity index, interned type id, and flags per field,
- a scratch type-id → entity-index table,
- scratch arrays for target entity and entity field ranges,
- an output kind byte per field (`0` none, `1` relation, `2` many-to-many).

It performs two passes: classify fields, then pair array relations into
many-to-many. No allocation and no string work happens inside the kernel; the
host uploads a packed buffer once and reuses it.

## The `validate` hook

`@yeti/validate` now accepts an optional `relationFields` callback:

```ts
validate(ast, {
  relationFields: (expanded) => buildSets(expanded),
});
```

It is invoked once with the fully expanded AST. Returning the relation fields
per namespace skips the redundant per-entity `analyzeRelations` call inside
`validateReferences`. Diagnostics are identical (covered by the parity tests).
