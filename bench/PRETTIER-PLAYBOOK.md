# What Yeti can borrow from Prettier's CLI and Biome's formatter

I read:

- [Biome formatter wins the Prettier challenge](https://biomejs.dev/blog/biome-wins-prettier-challenge/)
- [Prettier's CLI: A Performance Deep Dive](https://prettier.io/blog/2023/11/30/cli-deep-dive.html)
- [Improving Prettier performance with the new CLI](https://e18e.dev/blog/prettier-speed-up)

The short version: **most of Prettier's win came from the CLI, not the formatter.** Yeti has the same shape of problem. On a 300-entity schema, the formatter work is milliseconds, but every CLI invocation paid ~220 ms of module loading.

## Applicability

| Idea from the articles                                                         | Applies to Yeti?               | What we did                                                                                                                         |
| ------------------------------------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Lean dependency tree / lazy-load commands** (Prettier CLI, e18e)             | **Yes, strongly**              | `src/index.ts` now dynamically imports only the selected command. `pull` dynamically imports only the selected driver.              |
| **Load only the selected backend**                                             | **Yes**                        | `generators.ts` now dynamically imports the chosen dialect package instead of all four.                                             |
| **Cache resolution by folder/path** (Prettier config resolution)               | **Yes, in the project loader** | Import resolution is cached per requested path; repeated edges hit the cache instead of `existsSync`.                               |
| **Cheap string/indent construction** (Biome's formatter architecture, adapted) | **Small but free**             | The formatter caches indentation strings instead of allocating `" ".repeat(n)` per line.                                            |
| **Default-on content cache** (Prettier CLI)                                    | Not yet                        | Yeti commands operate on one file. A content cache only pays off with batch `format`/`check`.                                       |
| **Parallel workers** (Prettier CLI)                                            | Not yet                        | Same: needs a multi-file mode.                                                                                                      |
| **Fast glob discovery** (Prettier CLI)                                         | Not yet                        | `yeti format <file>` does not accept globs/directories today.                                                                       |
| **Config-file resolution** (`.prettierrc`, `.editorconfig`)                    | No                             | Yeti has no per-directory configuration files.                                                                                      |
| **Batch terminal output** (Prettier CLI)                                       | No                             | One file per command, one output write.                                                                                             |
| **Hashing faster** (Prettier CLI)                                              | No                             | No cache to hash yet.                                                                                                               |
| **Formatter IR / CST-first printing** (Biome)                                  | Not the bottleneck             | At 800 entities, ~61 ms of the 72 ms `formatSource` run is parsing; layout/printing is a small fraction.                            |
| **Compatibility test infrastructure** (Biome)                                  | Already partly                 | The formatter already has idempotence tests. A larger fixture corpus would be the next step, but it is quality work, not a speedup. |
| **`lineEnding`, `bracketSpacing`, `bracketSameLine`** (Biome)                  | No                             | Those are JS/TS formatter options; Yeti's DSL layout is fixed.                                                                      |

## Implemented changes

### 1. Lazy CLI commands (the big one)

`packages/cli/src/index.ts` previously imported every command eagerly. Because
`pull.ts` statically imported `better-sqlite3`, `pg`, `mysql2`, and `mssql`,
**every** invocation — including `yeti --version` — loaded all database
drivers.

Now each Commander action awaits its command module:

```ts
.action(async (file, options) => {
  const { runGenerate } = await import("./commands/generate");
  process.exitCode = await runGenerate(file, options);
});
```

The same applies to `pull`, so only the selected driver is loaded.

| Command (shell `time`, 10 runs) |  Before |  After |
| ------------------------------- | ------: | -----: |
| `yeti --version`                | ~230 ms | ~50 ms |
| `yeti validate` (300 entities)  | ~230 ms | ~55 ms |
| `yeti generate` (300 entities)  | ~220 ms | ~55 ms |
| `yeti format` (300 entities)    | ~230 ms | ~50 ms |

That is a **~4x** reduction in wall-clock time for small commands, where the
actual work is a few milliseconds.

`bench/complexity/cli-startup.ts` measures the child process directly and
currently reports ~23 ms for `--version` and 61–75 ms for the one-file commands
on this machine.

### 2. Lazy dialect generators

`packages/cli/src/generators.ts` used to import PostgreSQL, SQLite, MySQL, and
MSSQL generators up front. `generateSQL` is now async and imports only the
selected dialect:

```ts
case "postgres": {
  const { PostgresGenerator } = await import("@yeti-org/pg-generator");
  return new PostgresGenerator().generateSQL(ast);
}
```

### 3. Import resolution cache

Prettier's deepest CLI win was caching configuration resolution by folder rather
than by file. Yeti's closest equivalent is the project loader: a diamond import
graph resolves the same path once per edge, then checks `visited`.

`packages/project/src/loader.ts` now caches `resolveFile` results per requested
path. A synthetic graph with 50 shared files imported by each of 100 modules
(5,000 import edges) went from **26.03 ms to 9.06 ms** — about **2.9x**.

```bash
bun bench/complexity/project-diamond.ts
```

### 4. Load only the selected diff engine

`@yeti-org/diff` now publishes `@yeti-org/diff/postgres` and `@yeti-org/diff/sqlite`
subpaths. `yeti diff` dynamically imports only the engine for `--dialect`
instead of loading both. `bench/complexity/cli-startup.ts` reports ~59 ms for a
small diff.

### 5. Lazy-load the VS Code generate command

The extension used to import `YetiParser` and `PostgresGenerator` at activation.
The `yeti.generateSql` command now dynamically imports its implementation, so
extension startup does not pay for code that may never run.

### 6. Split analysis from generation in the playground

`compile()` used to parse + validate + generate SQL + TypeScript + Zod on every
source **and dialect** change. It is now two steps:

- `analyze(source)` — parse and validate once per source.
- `compileFromAnalysis(analysis, dialect)` — generate outputs for that analysis,
  cached per analysis/dialect in a `WeakMap`.

Dialect changes reuse the parse/validate result; switching back to a dialect
reuses its generated output. Measured at 800 entities:

| Step                                     |     Time |
| ---------------------------------------- | -------: |
| `analyze` (parse + validate)             | 18.99 ms |
| `compile` (analyze + postgres)           | 30.32 ms |
| dialect switch (cached analysis → mysql) |  8.35 ms |

That makes a dialect switch **~3.6x** cheaper, and a tab or dialect toggle back
to a previously generated output effectively free.

The playground also no longer re-renders the whole page when the cursor moves:
the cursor readout is now a small `CursorStatus` component with its own
subscription. `JSON.stringify(ast)` and output line counting stay memoized on
`[result, outputTab]`.

### 7. Indentation cache in the formatter

The formatter emitted `" ".repeat(indent)` for every indented line. It now uses
a small cache:

```ts
function indentation(width: number): string {
  let cached = indentationCache[width];
  if (cached === undefined) {
    cached = " ".repeat(width);
    indentationCache[width] = cached;
  }
  return cached;
}
```

This is the transferable part of Biome's “cheap document building” idea without
a full IR rewrite. At 800 entities: **72.5 ms → 71.6 ms** (~1.3%), and it removes
thousands of tiny allocations per format.

## What is not worth copying yet

- **A full document IR or CST-first formatter.** Yeti's layout has no line-width
  decisions; it is a canonical line-per-field format. At 800 entities, parsing
  is ~61 ms of the 72 ms format time. An IR would add work to the small printing
  slice and leave the bottleneck untouched.
- **Batch mode with globs, caching, and worker threads.** This is the natural
  next step if `yeti format`/`yeti validate` are extended to directories. The
  Prettier playbook then applies directly:
  - discover files once with a static-suffix-aware glob,
  - cache results by file content + formatter version,
  - enable the cache by default, opt out with `--no-cache`,
  - run files in a worker pool,
  - batch terminal output.
- **Configuration resolution.** Yeti has no `.yetiignore`/config hierarchy. If
  one is added, resolve it by folder and parse each file once.
- **Biome-compatible formatting options.** Not relevant to a database schema DSL.

## Reproduce

```bash
bun run build
bun bench/complexity/cli-startup.ts
bun bench/complexity/project-diamond.ts
```

For the before/after CLI numbers, build the parent commit and run the same
commands; the only differences are command/driver loading.
