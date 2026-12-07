# Complexity benchmarks

This folder contains the harnesses used by
[`../COMPLEXITY-AUDIT.md`](../COMPLEXITY-AUDIT.md).

## Main harness

```bash
bun bench/complexity/run.ts > out.json          # baseline / uncached behavior
YETI_BENCH_CACHED=1 bun bench/complexity/run.ts > out.json
```

`YETI_BENCH_CACHED=1` tells the LSP cases to reuse a parsed AST / symbol table
and to model a debounced 20-keystroke burst as one parse+validate. It does not
affect any other case.

The output is JSON: `{ runtime, platform, cachedMode, results }`, where each
result has `median`, `min`, and `samples`.

## Targeted harnesses

| Script                         | What it measures                                                           |
| ------------------------------ | -------------------------------------------------------------------------- |
| `analyze-parity.ts`            | 200-schema differential test: new `analyzeRelations` vs the `main` version |
| `parse-bench.ts`               | old vs new parser on plain and comment-heavy schemas (needs `.before`)     |
| `introspect-bench.ts`          | SQLite introspection against a pure-JS fake catalog                        |
| `introspect-postgres-bench.ts` | PostgreSQL introspection against a fake catalog (40 schemas x 40 tables)   |
| `project-bench.ts`             | multi-file project loading (needs `.before` for the old loader)            |
| `project-diamond.ts`           | repeated/diamond imports, to exercise resolution caching                   |
| `cli-startup.ts`               | CLI startup and one-file command latency                                   |

To compare against `main`, extract the old sources once:

```bash
mkdir -p bench/complexity/.before
git archive main packages/parse/src packages/generator/src packages/project/src packages/introspect/src \
  | tar -x -C bench/complexity/.before
```

`.before/` is a local scratch directory and is not committed.
