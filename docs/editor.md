# Editor setup

Yeti ships three editor surfaces: a VS Code extension, a language server for any
LSP client, and Monaco tokens for browser editors. The
[playground](https://kiranojhanp.github.io/yeti/playground/) uses the same parser
and generators in the browser.

## Contents

- [VS Code](#vs-code)
- [Language server](#language-server)
- [Monaco](#monaco)
- [Playground](#playground)
- [What the language server provides](#what-the-language-server-provides)

## VS Code

Install the extension from the
[Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti).

The extension activates when you open a `.yeti` file. It provides:

- Syntax highlighting
- Diagnostics from the parser and validator
- Completion for keywords, types, attributes, entities, enums, and foreign-key
  targets
- Hover information
- Go to definition
- Rename symbol
- Document symbols
- Formatting
- Snippets for namespaces, entities, enums, partials, views, types, refs, and
  fields
- A **diagram preview** with entities, views, keys, and relationships
- A **Generate SQL** command for PostgreSQL, MySQL, SQLite, or SQL Server

Open the preview with **Yeti: Open Diagram** in the editor title bar or the
command palette. It opens beside the active schema, follows it, resolves imports,
and supports pan, zoom, fit, reset, draggable nodes with saved positions, collapse
and search/filter, pinned relationship highlighting, and click-to-source. The
diagram scales with your editor font size; a collapsible **Tools** row holds the
dialect selector, **Generate SQL**, and the filter. The **Layout** button in the
footer opens **Snowflake**, **Vertical**, **Horizontal**, **Force-directed**, and
**Manual** options, plus **Re-arrange cards**. Manual keeps your dragged card positions and
places new tables at the bottom. Click the color dot in a card header to choose a
table color; choices are saved per schema. The preview refits when it is resized. Set
`yeti.diagram.fontSize` to a pixel size for a fixed text size, or leave it at `0`
to follow the editor. Workspace settings override user settings.

The status bar shows the dialect that **Generate SQL** will use. Click it, or run
**Yeti: Select SQL Dialect**, to switch dialects. The choice is remembered per
workspace; set `yeti.defaultDialect` to change the initial value.

**Generate SQL** opens the result in a real VS Code editor beside the schema, so
it gets SQL syntax highlighting, find, folding, and your theme. The generated
document is read-only; use **Yeti: Save SQL As…** to write a `.sql` file.
**Yeti: Regenerate SQL** or `Ctrl+Enter` / `Cmd+Enter` recompiles it. Parse
problems are reported with a link to the Problems panel.

The extension resolves `use * from` and `import` statements when the active file
is saved. The language server uses the same merged project, so completion,
hover, and go-to-definition include imported entities and enums. If a file with
imports has unsaved changes, **Generate SQL** asks whether to save first or
generate from the editor contents alone.

The extension starts a bundled language server. It does not need the CLI on your
`PATH`, and it does not run a separate process for each command.

## Language server

Start the server on stdio:

```bash
yeti lsp
```

Use it from any editor that speaks the Language Server Protocol. Point the
client at the command and use `yeti` as the language ID for `.yeti` files.

The server is also available as a binary from the `@yeti-org/lsp` package:

```bash
yeti-lsp
```

## Monaco

`@yeti-org/monaco` exports plain objects that work with `monaco-editor`,
`@monaco-editor/react`, or any wrapper:

```ts
import * as monaco from "monaco-editor";
import {
  yetiLanguage,
  yetiLanguageConfiguration,
  yetiMonarchLanguage,
} from "@yeti-org/monaco";

monaco.languages.register(yetiLanguage);
monaco.languages.setMonarchTokensProvider(yetiLanguage.id, yetiMonarchLanguage);
monaco.languages.setLanguageConfiguration(
  yetiLanguage.id,
  yetiLanguageConfiguration
);
```

The package has no dependency on Monaco, so it does not add Monaco to your
bundle. The playground registers the same tokens and adds a completion provider
for keywords, types, and attributes.

If you use `@monaco-editor/react`, call the registration in `beforeMount`:

```tsx
<Editor
  language="yeti"
  beforeMount={(monaco) => {
    monaco.languages.register(yetiLanguage);
    monaco.languages.setMonarchTokensProvider(
      yetiLanguage.id,
      yetiMonarchLanguage
    );
  }}
/>
```

## Playground

The [playground](https://kiranojhanp.github.io/yeti/playground/) runs the parser,
validator, and all four generators in the browser. It supports:

- Live SQL for PostgreSQL, MySQL, SQLite, and SQL Server
- Inline diagnostics
- A JSON AST view
- Formatting
- Copy and download
- Shareable links that encode the schema and dialect

The source is in [`apps/web`](../apps/web) under
`src/components/playground`.

## What the language server provides

| Feature          | Details                                                  |
| ---------------- | -------------------------------------------------------- |
| Diagnostics      | Parser and semantic validator                            |
| Formatting       | Canonical formatter with comment preservation            |
| Completion       | Keywords, types, attributes, entities, enums, FK targets |
| Hover            | Entity, enum, field, and enum-value information          |
| Definition       | Jump to a symbol definition, including imported files    |
| Prepare rename   | Check that the symbol can be renamed                     |
| Rename           | Workspace edit for the current document                  |
| Document symbols | Namespaces, entities, fields, enums, and enum values     |
| Project imports  | `use * from` and `import` resolve across files           |

The VS Code extension and the playground both use the same core packages, so a
schema that validates cleanly in one validates cleanly in the other.

See the [`@yeti-org/lsp` README](../packages/lsp/README.md) and
[`@yeti-org/monaco` README](../packages/monaco/README.md) for the package APIs.
