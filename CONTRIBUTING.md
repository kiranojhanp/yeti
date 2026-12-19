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
bun run test:coverage # Coverage gate CI enforces (100% for included files)
bunx turbo run check-types
bun run build
bun run lint          # ESLint for the web app
```

`bun run test` runs with `--concurrency 1` because the integration tests use
shared resources. The CLI tests spawn the built `dist/index.js`, so build first
if you changed the CLI.

For the VS Code extension, also run the extension-host smoke tests after a
build:

```bash
cd packages/vscode-plugin
bun run test:integration
```

On headless Linux, run them under Xvfb:

```bash
xvfb-run -a bun run test:integration
```

CI runs the extension tests on Ubuntu, macOS, and Windows, and uploads the
packaged VSIX as a build artifact.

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
- `packages/diagram` — reusable ER diagram UI for the VS Code preview and web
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

Releases go through a pull request so `main` stays protected and CI owns the
npm publish.

1. Make sure `main` is up to date and the working tree is clean.
2. Run `bun run release`. This runs `bumpp` with the pull-request flow from
   `bump.config.ts`: it bumps the root and every workspace package to the same
   version, updates `bun.lock`, commits `chore: release v<version>`, pushes a
   `release/v<version>` branch, and opens a pull request against `main`.
3. Review the release PR (CI still runs the full lint, type, test, and build
   checks) and merge it.

Merging triggers `.github/workflows/release.yml`, which:

- builds the publishable packages,
- publishes the public `@yeti-org/*` packages to npm in dependency order,
- builds and packages the VS Code extension,
- publishes the VSIX to the VS Code Marketplace,
- creates and pushes the `v<version>` tag,
- opens a GitHub release with generated notes.

Publishing needs an `NPM_TOKEN` repository secret: an npm automation token with
publish access to the `@yeti-org` scope. Marketplace publishing uses GitHub OIDC
Trusted Publishing, so no PAT is stored. Create a policy on the publisher's
**Trusted Publishing** page in the Marketplace for:

- Repository owner: `kiranojhanp`
- Repository: `yeti`
- Workflow: `release.yml`
- Environment: leave empty

The publish job has `id-token: write`; the first successful publish activates the
policy. The old `VSCE_PAT` secret can be removed after the OIDC publish succeeds.
`bun run deploy` in `packages/vscode-plugin` uses OIDC, so it is intended for
GitHub Actions; use `bunx vsce publish` with your own credentials for a local
publish. Packages declare
`publishConfig.access: "public"`. `@yeti-org/typescript-config` and the VS Code
extension are not published to npm; `@yeti-org/diagram` is currently consumed
from source by the workspace and is not in the npm publish list yet. The
workflow skips versions that already exist, so it is safe to re-run. If a
release run fails or never fires, you can retry it from `main` with
`gh workflow run release.yml`. A manual run publishes the version currently on
`main`; use `bun run release` for normal version bumps.
