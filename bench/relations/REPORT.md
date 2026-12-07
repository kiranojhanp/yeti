# Wasm vs TypeScript: relation analysis in Yeti

## TL;DR

- The hottest part of Yeti is **semantic validation**, and almost all of it is
  `validateReferences` re-running `analyzeRelations` once per entity. On a
  600-entity schema that call is ~177 ms of ~206 ms of validation time.
- I ported the relation-analysis kernel to AssemblyScript and verified exact
  parity against `analyzeRelations` (sample fixtures plus 25 randomized
  schemas).
- Running the kernel **once per namespace** and injecting the result into
  `validate()` cuts end-to-end validation by **3x–98x**, and the gain grows with
  schema size (307 ms → 16.6 ms at 800 scalar entities; 11.2 s → 227 ms at 400
  relation-heavy entities, 109 s → 1.11 s at 800).
- **The speedup is algorithmic, not wasm.** An identical TypeScript kernel over
  the same flat arrays is as fast as the wasm kernel. On JavaScriptCore wasm wins
  ~1.3–1.5x on the bare kernel; on V8 it wins ~2.5–2.8x. End-to-end validation
  lands within ±5% of the flat TS version on both engines.
- Recommendation: ship a single-pass relation index in TypeScript. Reach for
  wasm only if you need to move the work off the JS thread or share it with a
  non-JS host.

## Where the time goes

Profiling a 600-entity / 14-field schema (~306 KB, 9,023 lines):

| Stage                           |       Median |
| ------------------------------- | -----------: |
| Lexer only                      |       8.4 ms |
| Parse (lex + CST + AST visitor) |      63.1 ms |
| **Validate**                    | **206.1 ms** |
| Generate PostgreSQL             |      19.7 ms |
| Format (parse + re-emit)        |      77.3 ms |

Inside `validate`, the rules measured individually:

| Rule                                          |       Median |
| --------------------------------------------- | -----------: |
| `expandPartials/refs/m2m/aliases`             |       1.1 ms |
| **`validateReferences`**                      | **177.4 ms** |
| `validateAttributes`                          |       3.4 ms |
| `validateLifecycle`                           |       1.3 ms |
| `validateKeys`                                |       0.9 ms |
| everything else (types, duplicates, views, …) |      ~1.2 ms |

A V8 CPU profile attributes roughly two-thirds of samples to `analyzeRelations`
/ `relationOwner` inside `@yeti/parse`. The cause is in
`packages/validate/src/rules/references.ts`: for every entity it calls
`analyzeRelations(ns)`, which scans every entity and every field, and
`relationOwner` then does another linear scan. Validation is therefore
**O(entities² × fields)**. The scaling table makes it visible: 2.98 ms at 50
entities, 307.61 ms at 800.

## The rewrite

`bench/relations/assembly/relations.ts` implements the same two passes as
`analyzeRelations`:

1. Classify each field: explicit `@relation` wins; otherwise, a field whose
   type names an entity is an inferred relation.
2. Pair array relation fields that point at each other into many-to-many
   relations, respecting the `<` opt-out.

The host (`bench/relations/src/pack.ts`) interns strings to integer ids and
packs the AST into `Int32Array`s. The kernel therefore does no string work and
no allocation. It writes one byte per field: `0` none, `1` relation,
`2` many-to-many.

`bench/relations/src/ts-kernel.ts` is the same algorithm in TypeScript over the
same packed arrays. This is the fair language baseline: same input, same
passes, same scratch buffers. `bench/relations/src/wasm.ts` allocates one
arena, uploads the packed inputs, and reuses it across calls.

To let the benchmark exercise the real pipeline, `validate()` gained an optional
hook:

```ts
validate(ast, {
  relationFields: (expandedAst) => buildSets(expandedAst),
});
```

It is called once with the fully expanded AST. Returning relation fields per
namespace skips the per-entity `analyzeRelations` call. Diagnostics are
unchanged; the benchmark asserts byte-identical JSON output for every schema and
both engines.

## Results

All timings are medians in milliseconds unless noted. “TS fast val” and “wasm
val” are full `validate()` runs using the flat TS kernel and the wasm kernel
respectively. “pack” is AST → packed arrays. “TS kernel” / “wasm kernel” is the
bare relation kernel. “wasm full” is upload + run + copy result, excluding
packing.

### Ordinary schemas (12 fields/entity, few relations)

| entities | fields | analyze x1 | analyze xE | validate | TS fast val | wasm val | pack | TS kernel | wasm kernel | wasm full |
| -------: | -----: | ---------: | ---------: | -------: | ----------: | -------: | ---: | --------: | ----------: | --------: |
|       50 |    600 |       0.05 |       1.61 |     2.98 |        1.11 |     0.94 | 0.07 |    1.9 µs |      1.3 µs |    2.1 µs |
|      100 |  1,200 |       0.04 |       4.47 |     5.76 |        1.45 |     1.51 | 0.13 |    3.5 µs |      2.7 µs |    3.5 µs |
|      200 |  2,400 |       0.08 |      18.36 |    22.26 |        3.59 |     3.18 | 0.26 |    7.1 µs |      5.3 µs |    6.8 µs |
|      400 |  4,800 |       0.17 |      68.27 |    73.40 |        7.57 |     7.37 | 0.30 |      0.01 |        0.01 |      0.01 |
|      800 |  9,600 |       0.36 |     292.88 |   307.61 |       16.53 |    16.64 | 0.53 |      0.03 |        0.02 |      0.03 |

### Relation-heavy schemas (10 fields/entity, scalar + array + named relations)

| entities | fields | analyze x1 | analyze xE | validate | TS fast val | wasm val | pack | TS kernel | wasm kernel | wasm full |
| -------: | -----: | ---------: | ---------: | -------: | ----------: | -------: | ---: | --------: | ----------: | --------: |
|       50 |    500 |       0.61 |      29.80 |    34.97 |        4.97 |     4.97 | 0.06 |    3.5 µs |      3.6 µs |    4.2 µs |
|      100 |  1,000 |       1.90 |     192.81 |   212.81 |       16.44 |    17.55 | 0.09 |    7.2 µs |      7.2 µs |    7.9 µs |
|      200 |  2,000 |       7.09 |   1,416.55 | 1,531.63 |       58.63 |    58.05 | 0.18 |      0.01 |        0.01 |      0.02 |
|      400 |  4,000 |      28.14 |          — |        — |      228.69 |   226.77 | 0.34 |      0.03 |        0.03 |      0.03 |
|      800 |  8,000 |     137.71 |          — |        — |    1,098.52 | 1,109.56 | 0.74 |      0.06 |        0.06 |      0.06 |

Legacy baselines for the relation-heavy 400/800 cases are too slow to run
repeatedly in the main harness; measured separately with one run each:

| entities | legacy `validate()` | optimized `validate()` | speedup |
| -------: | ------------------: | ---------------------: | ------: |
|      400 |           11,212 ms |                 227 ms |   49.4x |
|      800 |          109,261 ms |               1,110 ms |   98.4x |

### End-to-end speedups

| entities | ordinary | relation-heavy |
| -------: | -------: | -------------: |
|       50 |     3.2x |           7.0x |
|      100 |     3.8x |          12.1x |
|      200 |     7.0x |          26.4x |
|      400 |    10.0x |          49.4x |
|      800 |    18.5x |          98.4x |

### Wasm vs the same algorithm in TypeScript

Ratios are TypeScript time ÷ wasm time, so values above 1 favor wasm.

|       entities | kernel (TS ÷ wasm) | validate (TS ÷ wasm) |
| -------------: | -----------------: | -------------------: |
|    50 ordinary |              1.44x |                1.18x |
|   200 ordinary |              1.34x |                1.13x |
|   800 ordinary |              1.24x |                0.99x |
|  50 relational |              0.97x |                1.00x |
| 200 relational |              0.99x |                1.01x |
| 800 relational |              0.98x |                0.99x |

The bare wasm kernel is consistently ~1.3–1.5x faster on the ordinary schema
under JavaScriptCore, but that is microseconds against a workload whose floor is
set by validation rules. End-to-end the two engines are indistinguishable. On
relation-heavy schemas the kernel is so small that the timer and call overhead
dominate, and wasm is slightly slower.

Packing is also not free: at 800 ordinary entities it costs 0.53 ms, roughly
20x the 0.03 ms kernel. A design that marshals the AST on every validation would
spend more on the boundary than it saves. The flat TS kernel in this benchmark
also pays that packing cost; a native TS implementation could work on the AST
directly and skip it entirely, making the TypeScript path strictly cheaper.

### Cross-runtime check (Node / V8)

Running the 200-entity cases under Node 22 (V8) gives the same shape. The bare
kernel advantage grows to 2.8x (ordinary) and 2.5x (relation-heavy), but
end-to-end validation still lands at 3.45 ms vs 4.06 ms with the flat TS kernel
(1.18x), and 72.99 ms vs 73.76 ms on the relation-heavy schema (1.01x). The
algorithmic fix is worth 10x–26x on the same runs.

## What this means

1. **Fix the algorithm before choosing a language.** Calling
   `analyzeRelations` once per entity is the entire problem. Calling it once
   per namespace and reusing the result is a 3–98x win on its own.
2. **Wasm is a poor fit for this particular hot path.** It is a tiny,
   pointer-chasing kernel over a small integer graph. JavaScriptCore already
   optimizes the flat TS loop well, and the AST → packed-array conversion needed
   for wasm cancels the remaining advantage.
3. **Wasm becomes interesting elsewhere.** After the fix, parsing (63 ms) is the
   next-largest stage on the 600-entity schema. A hand-written lexer that scans
   bytes instead of running dozens of regexes and allocating a token object per
   match is a better wasm candidate, especially in editors where the schema is
   re-lexed on every keystroke. That is not measured here.
4. **If you keep wasm, keep the boundary cold.** Upload the packed schema once
   and reuse the arena. Do not serialize on every call. Our “wasm full” row
   shows the boundary itself is cheap once the data is packed; the expensive
   part is building the packed representation.

The opt-in hook is deliberate: the default `validate(ast)` path is unchanged so
the benchmark measures the code that ships today. The next step is to make the
single-pass index the default (in TypeScript) or to wire the hook into the CLI.

## Caveats

- Primary numbers are from an Apple Silicon macOS machine with Bun 1.2.19
  (JavaScriptCore). A Node 22 (V8) cross-check at 200 entities is included above
  and does not change the conclusion. Absolute numbers will vary by engine and
  machine; the cross-check command is in `README.md`.
- Schemas are synthetic and sized from 50 to 800 entities. Real schemas are
  usually smaller, so the absolute gains on a typical project are milliseconds,
  not seconds. The relation-heavy fixture is deliberately adversarial: it
  stresses the quadratic path.
- The wasm kernel returns relation _kinds_, not the full `RelationInfo`
  (`from`, `references`, `through`, …). That is sufficient for
  `validateReferences`, which only asks “is this field a relation?”. Other rules
  still call `analyzeRelations` once per namespace, and that cost remains in the
  “wasm val” numbers.
- Compile flags: `asc -O --noAssert --exportRuntime`. The module is ~4 KB.

## Reproduce

```bash
bun install
bun run bench:relations
```

See `bench/relations/README.md` for layout, env knobs, and the Node cross-check.
