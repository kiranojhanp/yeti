# Test Suite Completeness Plan

**Date:** 2026-12-13
**Status:** In progress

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

- 100% line and branch coverage for `parse`, `validate`, and `ts`.
- ≥ 95% line and branch coverage for every other package.
- Mutation score ≥ 90% for `parse`, `validate`, `ts`, `format`, and the four SQL generators.
- All tests are deterministic; the suite passes twice in a row with no cache.
- Every CLI command, LSP feature, and playground path has an end-to-end test.
- No known Critical/Important bugs; all remaining Minor findings are recorded.

## Tools

- `@vitest/coverage-v8` for coverage.
- `fast-check` for property-based parser/formatter/generator tests.
- `@stryker-mutator/core` + `@stryker-mutator/vitest-runner` for mutation testing.
- PGlite and better-sqlite3 for real introspection round-trips.
- Existing fake queryables for MySQL and SQL Server.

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

### Phase 6 — Mutation-driven closure

20. Run Stryker per package; triage every surviving mutant.
21. Add the missing assertion/test for each survivor or document why it is
    equivalent.
22. Fix every real bug found; add a regression test for each.
23. Re-run coverage and mutation gates.

### Phase 7 — CI and flake control

24. Add coverage thresholds to CI.
25. Add a mutation job on a schedule or for core packages.
26. Run the suite twice with `--force` and no cache; fail on flakes.
27. Document the remaining known risks.

## Working Rules

- Tests assert behavior, not implementation details.
- Every bug fix starts with a failing test.
- Prefer focused fixtures over giant snapshots; use snapshots only for generated
  SQL and stable output.
- Do not weaken existing assertions to make a test pass.
- Keep test runtime reasonable; split slow DB tests into their own file.
- Do not claim a fixed residual bug count.

## First Task

Add `@vitest/coverage-v8`, run baseline coverage for every package, and record the
lowest-covered files and branches. Start with `parse`, `validate`, `ts`, and the
dialect generators.
