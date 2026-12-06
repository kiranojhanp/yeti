# Contributing

Thanks for taking the time to contribute. Yeti is a small project, so clear
issues and focused pull requests help a lot.

## Contents

- [Setup](#setup)
- [Checks](#checks)
- [Repository layout](#repository-layout)
- [Guidelines](#guidelines)
- [Adding or changing docs](#adding-or-changing-docs)
- [Release](#release)

## Setup

```bash
git clone https://github.com/kiranojhanp/yeti.git
cd yeti
bun install
bun run build
```

The workspace uses Bun 1.2 or newer. Node.js 18 or newer is needed to run the
built CLI and language server.

Run the built CLI with the root shortcut:

```bash
bun run yeti --version
bun run yeti generate schema.yeti
```

If you change a package, rebuild before using the CLI:

```bash
bun run build
```

## Checks

Run these before you open a pull request:

```bash
bun run test          # Vitest across the workspace
bunx turbo run check-types
bun run build
bun run lint          # ESLint for the web app
```

`bun run test` runs with `--concurrency 1` because the integration tests use
shared resources. The CLI tests spawn the built `dist/index.js`, so build first
if you changed the CLI.

Format Markdown and package manifests:

```bash
bun run format
```

## Repository layout

The repo is a Bun workspace:

- `packages/parse` — lexer, parser, AST, comments, source locations
- `packages/validate` — semantic checks
- `packages/generator` — base generator and dialect interfaces
- `packages/{pg,mysql,sqlite,mssql}-generator` — dialect implementations
- `packages/introspect` — database catalogs to AST
- `packages/diff` — PostgreSQL and SQLite schema diffing
- `packages/ts` — TypeScript and Zod generation
- `packages/project` — multi-file imports
- `packages/format` — canonical formatter
- `packages/plugins` — plugin hooks
- `packages/lsp` — language server
- `packages/monaco` — Monarch tokens
- `packages/cli` — the `yeti` command
- `packages/vscode-plugin` — VS Code extension
- `apps/web` — marketing site and playground

See [Architecture](docs/architecture.md) for how the packages fit together.

## Guidelines

- **Add a regression test for every bug fix.** A fix without a test tends to
  come back.
- **Keep the public surface documented.** If you add a command, option,
  attribute, or API, update `docs/` and the package README.
- **Prefer the smallest change.** Yeti is a set of small packages on purpose.
- **Do not add a runtime dependency without a reason.** The parser and
  generators should stay usable in the browser and in plain Node.
- **Keep generated output stable.** If a generator change alters SQL, update the
  tests and explain why the output changed.
- **Do not commit `dist/` output.** The build produces it.
- **Plugins run with full process access.** Treat plugin examples as trusted
  code and document that clearly.

### Adding a dialect

Follow the steps in
[Architecture: adding a dialect](docs/architecture.md#adding-a-dialect). At a
minimum, add generation tests for types, defaults, keys, indexes, foreign keys,
enums, comments, and arrays if the dialect supports them.

### Changing the language

A language change touches the parser, validator, formatter, generators, and
TypeScript/Zod output. Update all of them, then add a test that covers the new
syntax and a formatting round trip.

## Adding or changing docs

The docs are task-oriented:

- `docs/README.md` is the index. Add new guides there.
- `docs/getting-started.md` is the first-run path.
- `docs/language.md` is the syntax reference.
- `docs/cli.md` is the command reference.
- `docs/architecture.md` is for maintainers.
- Package READMEs describe the API next to the code.

Write for a reader who wants to finish a task. Lead with what the feature does,
then show the smallest example that works. Put limitations next to the code they
affect. Use the same example schema across guides so readers can follow the
thread.

## Release

The packages are pre-1.0 and not published to npm yet. When they are, the
release flow is:

1. Update the version in `package.json` files.
2. Update `README.md` and the guides for any behavior changes.
3. Run the full checks.
4. Tag the release with `bun run release`.

`bun run release` uses `bumpp` to bump versions, commit, tag, and push. Do not
publish from a dirty working tree.
