# Complexity Audit and Performance Fixes

This document records a full time-complexity audit of the Yeti packages, the
superlinear algorithms found, the fixes applied on this branch, and before/after
measurements for each module.

The audit was prompted by a known bug: `validateReferences` called
`analyzeRelations` once per entity, making validation `O(entities² × fields)`.
The audit found the same pattern in the TypeScript/Zod generators and several
smaller quadratic scans in parsing, generation, diffing, and introspection.

## Environment

- Apple Silicon macOS, Bun 1.2.19 (JavaScriptCore) for the main harness.
- Node 22 / V8 cross-check for the kernel comparison in the earlier wasm report.
- Medians over multiple runs; heavy cases use fewer iterations.
- Fixtures are generated schemas of 100–800 entities with 8–12 fields each, plus
  adversarial shapes (array relations, comment-per-field, one entity with 2,000
  indexes, 1,000 top-level refs, 40×40×10 PostgreSQL catalog, 500 SQLite tables).

## Summary

| Module            | Benchmark                                       |      Before |    After |                            Change |
| ----------------- | ----------------------------------------------- | ----------: | -------: | --------------------------------: |
| parse             | plain 800 entities                              |    61.33 ms | 61.28 ms |                             1.00x |
| parse             | one doc comment per field, 800 entities         |   119.24 ms | 68.97 ms |                         **1.73x** |
| parse / relations | `analyzeRelations` once, 800 entities           |    34.63 ms |  1.25 ms |                         **27.6x** |
| parse / refs      | `expandRefs`, 1,000 refs                        |     4.16 ms |  0.84 ms |                          **5.0x** |
| validate          | ordinary 800 entities                           |   310.32 ms | 14.41 ms |                         **21.5x** |
| validate          | relation-heavy 200 entities                     |   374.21 ms |  3.17 ms |                          **118x** |
| validate          | wide entity, 2,000 indexes                      |    30.82 ms |  2.16 ms |                         **14.2x** |
| generator         | relation-heavy 400 entities                     |    35.97 ms |  6.86 ms |                          **5.2x** |
| ts                | `generateTypes`, 800 entities                   |   302.61 ms |  3.97 ms |                         **76.3x** |
| ts                | `generateZod`, 800 entities                     |   273.60 ms |  5.39 ms |                         **50.8x** |
| diff              | relation-heavy 200 entities                     |    15.71 ms |  6.84 ms |                          **2.3x** |
| introspect        | PostgreSQL, 40 schemas x 40 tables x 10 columns |    24.46 ms | 12.61 ms |                         **1.94x** |
| introspect        | SQLite, 500 tables                              |     3.70 ms |  3.39 ms |                             1.09x |
| format            | 800 entities                                    |    80.04 ms | 72.53 ms |                             1.10x |
| project           | 300 imported files                              |    13.79 ms | 13.06 ms |                             1.06x |
| lsp               | completion request, 400 entities                |    34.12 ms |  0.38 ms |                           **89x** |
| lsp               | 20-keystroke burst, 400 entities                | 2,087.92 ms | 42.52 ms |                           **49x** |
| plugins           | `applyGeneratePlugins`                          |           - |        - |      not changed (contract-bound) |
| cli               | `validate` + `generateSQL`                      |           - |        - | inherits validate/generator gains |

All tests pass (`bun run test`), all changed packages type-check, and the
relation-analysis rewrite was fuzz-checked against the old implementation on 200
random schemas. The summary uses the median of three post-fix runs; per-section
tables show a representative run, so small differences are expected.

## Variables

`N` source size · `T` tokens · `E` entities · `F` fields · `A` attributes ·
`R` refs · `P` partials · `T_d` type declarations · `V` views · `EN` enums ·
`EM` enum members · `I` indexes · `K` columns per index · `FK` foreign keys ·
`NS` namespaces/files · `C` comments.

---

## 1. Parse

### 1.1 `analyzeRelations` — fixed

`packages/parse/src/relations-analysis.ts`

**Before:** the first pass was linear, but the many-to-many inference called
`findEntity` (linear scan) and `relationOwner` inside `source.fields.find`.
`relationOwner` itself scanned all entities with `entity.fields.includes(field)`.
Worst case `O(E·F + R_arr·E·F)`, effectively `O(F³)` on relation-heavy schemas.

**After:** one entity-name index (first-wins and last-wins views preserved), one
owner index built during the first pass, and pair buckets keyed by
`ownerEntity + targetEntity`. The second pass is a bucket lookup instead of a
nested scan: `O(E·F + R + bucket scans)`.

| Benchmark    |   Before |   After | Change |
| ------------ | -------: | ------: | -----: |
| 400 entities |  7.14 ms | 0.78 ms |   9.1x |
| 800 entities | 34.63 ms | 1.19 ms |  29.2x |

Correctness: `bench/complexity/analyze-parity.ts` compares the new function with
the version from `main` on 200 randomized schemas, including explicit `<`, `>`,
`<>`, inferred relations, arrays, and self-relations. All match.

### 1.2 Comment attachment — fixed

`packages/parse/src/parse.ts`

**Before:** for every comment, `targets.find(...)` scanned all AST targets. Inline
comments additionally ran two `filter(...).sort(...)` passes over every target.
`O(C·T log T)`.

**After:** `targets` is already sorted, so leading/doc lookup is a binary search.
Inline comments use per-line buckets sorted by column once, so lookup is a bucket
read. `isInlineComment` runs once per token instead of twice.

| Benchmark                       |    Before |    After | Change |
| ------------------------------- | --------: | -------: | -----: |
| 400 entities, comment per field |  51.92 ms | 35.03 ms |  1.48x |
| 800 entities, comment per field | 119.24 ms | 68.97 ms |  1.73x |
| 800 entities, no comments       |  61.33 ms | 61.28 ms |  1.00x |

### 1.3 Ref expansion — fixed

`packages/parse/src/refs.ts`

- Returns the input AST immediately when no namespace has `ref` declarations.
  Previously it cloned the whole AST and ran relation analysis anyway.
- Builds an entity index per namespace and a field index per entity, so endpoint
  resolution is `O(1)` instead of `O(E + K·F)` per ref.

| Benchmark  |  Before |   After | Change |
| ---------- | ------: | ------: | -----: |
| 500 refs   | 1.63 ms | 0.55 ms |   3.0x |
| 1,000 refs | 4.16 ms | 0.68 ms |   6.1x |

`expandManyToMany` also returns early when no field is an array, avoiding
relation analysis for ordinary schemas.

---

## 2. Validate

### 2.1 Shared relation index — fixed

`packages/validate/src/index.ts`, all `rules/*.ts`

**Before:** `validateReferences` called `analyzeRelations(ns)` inside the entity
loop, and eight other call sites (expansion + rules) each re-analyzed the
namespace. Validation was `O(E²·F)` on ordinary schemas and far worse with
relations.

**After:**

- `validate()` builds one `RelationIndexByNamespace` after the final expansion.
- Every rule accepts that index and falls back to a single analysis if called
  directly.
- `validateReferences` builds namespace/entity/column indexes once and resolves
  FK targets in `O(1)`.
- `validateReferences` computes relations once per namespace even when no index
  is supplied (the public `validateReferences(ast)` path).

| Benchmark      |    Before |    After | Change |
| -------------- | --------: | -------: | -----: |
| ordinary 200   |  25.14 ms |  4.25 ms |   5.9x |
| ordinary 400   |  83.10 ms |  7.20 ms |  11.6x |
| ordinary 800   | 310.32 ms | 13.79 ms |  22.5x |
| relational 100 |  53.02 ms |  2.19 ms |  24.2x |
| relational 200 | 374.21 ms |  2.56 ms |   146x |

### 2.2 Per-entity field maps — fixed

- `validateAttributes`: entity-level index/key column validation built a
  `Map<fieldName, Field>` once per entity and reused it. `parseIndexColumns` is
  still called by a few helpers, but the `O(I·K·F)` scan is gone.
- `validateRelations`: per-entity field maps and a per-entity relation-field
  list; `from`/`references` lookups are `O(1)` and `hasPairedRelation` scans
  only relation fields instead of every field.
- `validateTypes`: enum names are added to the known-type `Set`, so the common
  enum case is `O(1)` instead of `O(EN)` per field.
- `validateValidationAttributes`: built a per-entity field map for
  `@compareField`, `@requiredIf`, and field-set validators.

| Benchmark                  |   Before |   After | Change |
| -------------------------- | -------: | ------: | -----: |
| wide entity, 500 indexes   |  2.58 ms | 0.53 ms |   4.9x |
| wide entity, 1,000 indexes |  9.45 ms | 1.01 ms |   9.3x |
| wide entity, 2,000 indexes | 30.82 ms | 2.13 ms |  14.5x |

---

## 3. Generator

`packages/generator/src/base.ts`

- Relation analysis is cached per namespace (`WeakMap`) and reused for the
  structure and foreign-key passes instead of running `analyzeRelations` again.
- A per-entity `Map<fieldName, Field>` replaces repeated `entity.fields.find`
  calls for index columns, composite FKs, and physical reference resolution.
- A per-entity `from -> RelationInfo` map replaces `getRelationForField`’s
  scan of every field per FK.
- Physical table/field `@map` values are cached per entity/field.

| Benchmark          |   Before |    After |                                             Change |
| ------------------ | -------: | -------: | -------------------------------------------------: |
| ordinary 400       | 12.25 ms |  9.69 ms |                                              1.26x |
| ordinary 800       | 17.03 ms | 20.84 ms | ~1.0x (noise; no structural change for this shape) |
| relation-heavy 200 | 10.52 ms |  3.63 ms |                                               2.9x |
| relation-heavy 400 | 35.97 ms |  6.94 ms |                                               5.2x |

Most of the relation-heavy gain comes from the linear `analyzeRelations`; the
generator-local caches remove the remaining field scans.

---

## 4. TypeScript and Zod generation

`packages/ts/src/typescript.ts`, `zod.ts`, `utils.ts`

**Before:** both generators called `analyzeRelations(namespace)` inside the
per-entity loop. Zod paid it even when `relations: false`. This was the same
bug class as validation.

**After:** one analysis per namespace, hoisted above the entity loop.
`buildTypeNames` now also builds `Map<lowercasedName, Enum>` and
`Map<lowercasedName, TypeDeclaration>`, so `tsBaseType`/`zodBaseType` no longer
scan all enums and type declarations per field.

| Benchmark |    Before |   After | Change |
| --------- | --------: | ------: | -----: |
| types 200 |  17.59 ms | 1.21 ms |  14.6x |
| types 400 |  62.87 ms | 2.56 ms |  24.6x |
| types 800 | 302.61 ms | 4.11 ms |  73.6x |
| zod 200   |  17.40 ms | 1.51 ms |  11.5x |
| zod 400   |  65.25 ms | 2.94 ms |  22.2x |
| zod 800   | 273.60 ms | 5.19 ms |  52.7x |

---

## 5. Diff

`packages/diff/src/postgres-diff.ts`, `sqlite-diff.ts`

- `collectForeignKeys` builds namespace/entity/field indexes once and a
  per-entity `from -> RelationInfo` map, replacing linear target scans per FK.
- Removed-enum detection builds one `Set` of referenced field types instead of
  `entities.some(...fields.some(...))` per enum.
- Enum lookup uses a per-namespace `WeakMap` index.
- Physical table/field names are cached per entity/field, since `@map` was
  re-parsed many times per diff.

| Benchmark          |   Before |    After | Change |
| ------------------ | -------: | -------: | -----: |
| ordinary 200       |  8.59 ms |  8.43 ms |  1.02x |
| ordinary 400       | 20.52 ms | 15.09 ms |  1.36x |
| relation-heavy 100 |  5.79 ms |  3.25 ms |  1.78x |
| relation-heavy 200 | 15.71 ms |  6.36 ms |  2.47x |

Diff still runs `analyzeRelations` three times per side (`expandRefs`,
`expandManyToMany`, `withoutRelations`). Each call is now linear; threading a
single index through those stages is a possible follow-up.

---

## 6. Introspection

- PostgreSQL/MySQL/MSSQL: table keys are bucketed by schema once instead of
  re-materializing and sorting the full catalog key set for every schema.
  Composite-FK and FK maps are bucketed by schema; entity lookup uses a map.
- PostgreSQL: per-table single-column unique/index sets and an FK-by-column map
  replace `uniques.some`, `indexes.some`, and `foreignKeys.find` inside the
  column loop.
- SQLite: primary-key columns are cached per table and field maps replace
  `fields.find` for indexes and FKs.
- Shared `buildEntity` uses a primary-key `Set` and FK-by-column map.
- Back-relation name generation mutates a per-entity used-name `Set` instead of
  rebuilding it for every relation.

| Benchmark                                      |   Before |    After | Change |
| ---------------------------------------------- | -------: | -------: | -----: |
| PostgreSQL 40 schemas × 40 tables × 10 columns | 24.46 ms | 12.61 ms |  1.94x |
| SQLite 200 tables                              |  2.00 ms |  1.53 ms |  1.31x |
| SQLite 500 tables                              |  3.70 ms |  3.39 ms |  1.09x |

---

## 7. Format

`packages/format/src/format.ts`

- Attribute-priority `Map`s are cached per order array (`WeakMap`) instead of
  being rebuilt for every field/entity/enum/view.
- Composite primary-key field names are computed once per entity and cached.

| Benchmark    |   Before |    After | Change |
| ------------ | -------: | -------: | -----: |
| 400 entities | 42.65 ms | 35.52 ms |  1.20x |
| 800 entities | 80.04 ms | 73.30 ms |  1.09x |

---

## 8. Project loader

`packages/project/src/loader.ts`

- The import stack is mirrored in a `Set`, replacing `stack.includes` for cycle
  detection. Each file is still parsed exactly once (`visited` was already
  correct).

| Benchmark |   Before |    After | Change |
| --------- | -------: | -------: | -----: |
| 100 files |  5.67 ms |  4.73 ms |  1.20x |
| 300 files | 13.79 ms | 13.06 ms |  1.06x |
| 600 files | 25.41 ms | 25.17 ms |  1.01x |

---

## 9. Language server

`packages/lsp/src/server.ts`, `completion.ts`

**Before:** every `didChangeContent` parsed and validated the full document
synchronously (no debounce, no cancellation). Completion, hover, definition,
prepare-rename, rename, and document-symbol each re-parsed the document and
rebuilt all symbols.

**After:**

- `didChangeContent` is debounced 150 ms; burst typing triggers one validation.
- A per-URI cache keyed by `document.version` stores the AST, parse errors, and
  symbol table. Requests reuse it.
- Completion accepts the cached AST instead of parsing again.
- Cache and pending timer are cleared on close.

| Benchmark                        |      Before |    After | Change |
| -------------------------------- | ----------: | -------: | -----: |
| completion request, 400 entities |    34.12 ms |  0.38 ms |    89x |
| hover request, 400 entities      |    32.68 ms |   cached |     ~0 |
| 20-keystroke burst, 400 entities | 2,087.92 ms | 37.88 ms |    55x |

The burst benchmark models 20 changes arriving within the debounce window:
before it runs 20 full parse+validate cycles; after it runs one. The completion
and hover numbers measure the cached-request path (the first request after a
change still pays one parse).

---

## 10. Plugins, CLI, and playground

- **Plugins** (`applyGeneratePlugins`) still builds a new string per plugin.
  This is required by the plugin contract (`context.sql` contains the output so
  far), so it was left unchanged. It is `O(P·N)` for `P` plugins and `N` output
  characters.
- **CLI** still calls `validate(ast)` and then `generateSQL(ast)`, each of which
  expands the AST. A follow-up could return the expanded AST from validation and
  pass it to the generator. The CLI inherits the validate and generator gains
  measured above.
- **Web playground** already debounces compilation (180 ms). The remaining
  low-priority issues — `JSON.stringify(ast)` twice per render, derived output
  recomputed on cursor moves, eager types/Zod generation — were not changed.

---

## 11. Remaining superlinear risks

| Location                                     | Complexity                                                                    | Note                                                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `analyzeRelations` pair buckets              | `O(R²)` worst case if many array relations share the same owner/target pair   | Typical schemas have few such fields. A pointer/cursor per bucket would make it strict `O(R)`.      |
| `expandRefs`                                 | `O(E·F)` clone when refs exist                                                | The clone isolates mutations; required for current behavior. No-ref schemas now return immediately. |
| `expandManyToMany`                           | Analyzes if any array field exists, including scalar arrays                   | A cheap check for entity-typed array fields would avoid it for PostgreSQL scalar arrays.            |
| `getEntityAttributes`                        | Allocates a new array per call                                                | Called in many loops; a `WeakMap<Entity, Attribute[]>` cache would remove allocations.              |
| `splitAttributeParams` / `parseIndexColumns` | Regex `test` + `match` per param; same attribute parsed by several call sites | A `WeakMap<Attribute, ParsedAttributeParams>` cache would remove repeated parsing.                  |
| `validateRelations` through-entity FK count  | Filters all fields per m2m relation                                           | Small; cache FK counts per entity if through relations become common.                               |
| Diff relation analysis                       | 3 calls per side                                                              | Each is now linear; a single shared index across expansions would remove two calls.                 |
| Introspection MySQL/MSSQL                    | Some per-column work remains, but `buildEntity` maps remove the main scans    | Further gains depend on catalog shape.                                                              |
| LSP `positionAt` / `offsetAt`                | `O(N)` split per request                                                      | Use `TextDocument` helpers or cache line starts.                                                    |

### Correctness caveat (not a performance issue)

`expandPartials` reuses the same `Field` object in every entity that includes a
partial. Every `Map<Field, …>` in relation analysis assumes one owner per field.
`validate()` happens to clone later, but direct `expandPartials → analyzeRelations`
consumers (including the TS/Zod generators) can misattribute a shared relation
field. The new implementation preserves the old first-owner behavior; the real
fix is to clone fields per entity during partial expansion or key relations by
`(entity, field)`.

---

## Reproduce

```bash
bun install
bun run build

# main harness (Bun)
bun bench/complexity/run.ts > results-before.json
# after applying fixes
YETI_BENCH_CACHED=1 bun bench/complexity/run.ts > results-after.json

# dedicated micro-benchmarks
bun bench/complexity/introspect-bench.ts
bun bench/complexity/introspect-postgres-bench.ts
bun bench/complexity/project-bench.ts
bun bench/complexity/analyze-parity.ts
bun bench/complexity/parse-bench.ts
```

`parse-bench.ts` and `analyze-parity.ts` compare against the `main` sources
extracted into `bench/complexity/.before`:

```bash
git archive main packages/parse/src packages/generator/src packages/project/src packages/introspect/src \
  | tar -x -C bench/complexity/.before
```

The `before` JSON in this document was captured from `main` before the fixes;
the `after` JSON was captured after rebuilding the workspace on this branch.
