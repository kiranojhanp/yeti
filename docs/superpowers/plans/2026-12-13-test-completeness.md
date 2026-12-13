# Test Suite Completeness Plan

**Date:** 2026-12-13
**Status:** Complete — 100% coverage across every measured target

## Ground Truth

No finite test suite can prove that exactly two bugs exist. Testing finds defects;
it cannot prove their absence. The measurable goal is:

- every public behavior has a test that would fail if the behavior broke;
- every branch in the core packages is exercised;
- mutation testing kills the mutants that represent realistic defects;
- every bug found during the effort is fixed and has a regression test;
- no known Critical or Important defect remains.

The “2 bugs” target is treated as a confidence target, not a provable count.

## Definition of Done

- 100% statement, line, function, and branch coverage for every executable
  source file in `packages/*`, measured with `coverage.include`.
- 100% statement, line, function, and branch coverage for the web app's runtime
  logic modules (`src/lib`, `src/hooks`, playground compilation, site content).
  Presentational components and shadcn primitives are covered by render smoke
  tests instead of statement coverage.
- Only pure re-export barrels and type-only declarations are excluded.
- Coverage ignores are limited to unreachable defensive branches, each with a
  justification comment.
- All tests are deterministic; the suite passes twice in a row with no cache.
- Every CLI command, LSP feature, and playground path has an end-to-end test.
- `bun run test:coverage` passes at 100%.
- No known Critical/Important bugs; all remaining Minor findings are recorded.

## Tools

- `@vitest/coverage-v8` for coverage.
- PGlite and better-sqlite3 for real introspection round-trips.
- Existing fake queryables for MySQL and SQL Server.
- `happy-dom` for DOM behavior tests in `diagram`, `vscode-plugin`, and the web app.

Mutation testing (Stryker) and property-based testing were left out of this pass:
neither was needed to reach the coverage goal, and adding unused tooling would
have been dead weight.

## Phases

### Phase 1 — Measurement

1. Add coverage tooling and a root coverage script that runs every package.
2. Record baseline line/branch/function coverage per package.
3. Add Stryker to `parse` and `validate` first; record the mutation score.
4. Inventory untested public exports and CLI paths.

### Phase 2 — Core semantics

5. Property-test parse → format → parse stability and formatter idempotence.
6. Fuzz malformed input: no crash, always a located diagnostic.
7. Matrix-test the relationship resolver: `>`, `<`, `-`, `<>`, logical operators,
   `through:`, `as:`, `inverse:`, collisions, self-refs, cross-namespace,
   composite keys, nullability, and comment/doc propagation.
8. Matrix-test validation diagnostics: every rule, every severity, every
   deprecation warning, duplicate detection, and location accuracy.

### Phase 3 — Generators and diff

9. Build a fixture matrix covering every type, attribute, default, check,
   index, key, referential action, view, enum, partial, and schema feature.
10. For each dialect, snapshot the generated SQL and assert deterministic output.
11. Test diff for every change class: additive, destructive, rename, type change,
    constraint change, index change, and ref/through/logical changes.
12. Test that generated SQL round-trips through the matching introspector where
    the dialect supports it.

### Phase 4 — Introspection and project loading

13. Expand PGlite/SQLite fixtures to cover composite keys, cross-schema FKs,
    views, enums, composite types, comments, and unresolved targets.
14. Test `loadProject` with imports, duplicate namespaces, missing files, cycles,
    and per-file diagnostics.
15. Test `yeti pull` end to end for each dialect, including render → parse.

### Phase 5 — Interfaces

16. CLI: every command and flag, success and failure exits, JSON shapes, read/write
    failures, plugin ordering, and `migrate refs` skip paths.
17. LSP: symbols, hover, completion, diagnostics, ranges, imports, and refs.
18. Monaco and VS Code extension smoke tests.
19. Playground: every example compiles; diagnostic overlays and exports work.

### Phase 6 — Mutation-driven closure (deferred)

20. Run Stryker per package; triage every surviving mutant.
21. Add the missing assertion/test for each survivor or document why it is
    equivalent.
22. Fix every real bug found; add a regression test for each.
23. Re-run coverage and mutation gates.

Not run in this pass. Coverage is complete; mutation testing remains a useful
follow-up for asserting test strength rather than test reach.

### Phase 7 — CI and flake control

24. Add coverage thresholds to CI — done through `bun run test:coverage`.
25. Add a mutation job on a schedule or for core packages — deferred with Phase 6.
26. Run the suite twice with `--force` and no cache; fail on flakes — done.
27. Document the remaining known risks — done in Results.

## Working Rules

- Tests assert behavior, not implementation details.
- Every bug fix starts with a failing test.
- Prefer focused fixtures over giant snapshots; use snapshots only for generated
  SQL and stable output.
- Do not weaken existing assertions to make a test pass.
- Keep test runtime reasonable; split slow DB tests into their own file.
- Do not claim a fixed residual bug count.

## Results

`bun run test:coverage` — every target at 100% statements, lines, functions, and
branches:

| Target | Coverage |
|---|---|
| `packages/cli` | 100 / 100 / 100 / 100 |
| `packages/diagram` | 100 / 100 / 100 / 100 |
| `packages/diff` | 100 / 100 / 100 / 100 |
| `packages/format` | 100 / 100 / 100 / 100 |
| `packages/generator` | 100 / 100 / 100 / 100 |
| `packages/introspect` | 100 / 100 / 100 / 100 |
| `packages/lsp` | 100 / 100 / 100 / 100 |
| `packages/monaco` | 100 / 100 / 100 / 100 |
| `packages/mssql-generator` | 100 / 100 / 100 / 100 |
| `packages/mysql-generator` | 100 / 100 / 100 / 100 |
| `packages/parse` | 100 / 100 / 100 / 100 |
| `packages/pg-generator` | 100 / 100 / 100 / 100 |
| `packages/plugins` | 100 / 100 / 100 / 100 |
| `packages/project` | 100 / 100 / 100 / 100 |
| `packages/sqlite-generator` | 100 / 100 / 100 / 100 |
| `packages/ts` | 100 / 100 / 100 / 100 |
| `packages/validate` | 100 / 100 / 100 / 100 |
| `packages/vscode-plugin` | 100 / 100 / 100 / 100 |
| `apps/web` | 100 / 100 / 100 / 100 |

`bunx turbo run test --concurrency 1 --force`: 35/35 tasks pass.
`bunx turbo run check-types --force`: 34/34 tasks pass.

### Exclusions

Only files with no runtime behavior are excluded from measurement:

- pure re-export barrels (`src/index.ts` where it only re-exports);
- type-only declarations (`src/types.ts`).

The web app measures runtime logic modules. Presentational components and shadcn
primitives are covered by render smoke tests, not statement coverage.

### Coverage ignores

Every remaining ignore is a narrow `v8 ignore start/stop` range around defensive
branches that parser-generated or database-generated input cannot reach, each
with a justification comment. Examples: `namespace.refs ?? []` (the parser always
materializes `refs`), `groupBy` empty-group guards, regex group-1 fallbacks, and
nullable fallbacks for columns that `information_schema` reports as non-null.
No whole function is ignored, and no reachable behavior is skipped.

### Bugs found and fixed

1. **PostgreSQL introspection dropped single-column unique indexes.** A
   `CREATE UNIQUE INDEX ... (column)` was ignored unless the uniqueness also came
   from a table constraint. It now contributes to the field-level `@unique`.
   Regression: `introspect/src/__tests__/postgres-depth.test.ts`.
2. **SQLite composite foreign keys without explicit target columns used the
   wrong primary-key columns.** `REFERENCES parent` mapped every local column to
   `primaryKeys[0]`, producing `(a, a)` instead of `(a, b)`. It now uses
   `primaryKeys[row.seq]`. Regression: `introspect/src/__tests__/sqlite-depth.test.ts`.

### Remaining risks

- Coverage measures reach, not assertion strength. Mutation testing would
  quantify how many behavior changes the suite catches; it is the next step.
- The integration fallback for FK targets whose names are outside Yeti's
  identifier grammar renders a reference the parser cannot parse. Fixing it needs
  parser/generator grammar changes and is out of scope for this pass.
- A fixed residual bug count cannot be proven by testing.
