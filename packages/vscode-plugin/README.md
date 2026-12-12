<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/vscode-plugin.png" alt="Yeti for VS Code" width="100%" />

The extension starts a bundled Yeti language server, draws your schema as an
entity relationship diagram, and generates SQL for all four dialects from the
diagram preview.

## Install

Install **Yeti Language** from the
[Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti).

The extension activates when you open a `.yeti` file. It does not require the
CLI on your `PATH`.

## Features

- **Diagnostics** from the parser and semantic validator
- **Completion** for keywords, types, attributes, entities, enums, and
  foreign-key targets
- **Hover** for entities, enums, fields, and enum values
- **Go to definition**
- **Rename symbol**
- **Document symbols**
- **Formatting** with the canonical formatter
- **Snippets** for namespaces, entities, enums, partials, views, types, refs,
  and fields
- **Diagram preview** in an editor tab beside the schema: entities and views as
  cards, hierarchical/radial/force-directed layouts, routed crow's-foot edges,
  crossing metrics, an inspector, layout comparison, pan/zoom, draggable nodes,
  and SVG export
- **Generate SQL** for PostgreSQL, MySQL, SQLite, or SQL Server from inside the
  diagram panel, opened in a native syntax-highlighted SQL editor
- **Editor actions** in the generated SQL tab: Regenerate, Save SQL As…, and
  Select Dialect
- **Multi-file schemas** — `use * from './base'` and `import './base'` resolve
  in the language server, diagram, and generator. Unqualified foreign keys can
  target a unique entity from an imported namespace
- **Dialect status bar** — click it to switch the SQL target; the choice is
  remembered per workspace

## Commands

| Command                    | What it does                                                       |
| -------------------------- | ------------------------------------------------------------------ |
| `Yeti: Open Diagram`       | Open the diagram preview beside the schema                         |
| `Yeti: Generate SQL`       | Generate DDL from the preview and open a native SQL editor         |
| `Yeti: Regenerate SQL`     | Recompile the open generated SQL tab                               |
| `Yeti: Save SQL As…`       | Write the generated SQL to a `.sql` file                           |
| `Yeti: Select SQL Dialect` | Choose PostgreSQL, MySQL, SQLite, or SQL Server for this workspace |
| `Yeti: Export Diagram as SVG` | Save the current diagram as a standalone SVG |
| `Yeti: Diagram Layout` | Choose Snowflake, Vertical, Horizontal, or Force-directed |
| `Yeti: Diagram Spacing` | Set the target gap between tables |
| `Yeti: Diagram Notation` | Choose Crow’s Foot or Numeric symbols |
| `Yeti: Diagram Symbols` | Show symbols on demand, always, or never |
| `Yeti: Compare Diagram Layouts` | Compare metrics and apply a layout |

## Settings

| Setting                 | Default     | What it does                                                        |
| ----------------------- | ----------- | ------------------------------------------------------------------- |
| `yeti.defaultDialect`   | `postgres`  | Dialect used until you pick one from the status bar                 |
| `yeti.diagram.fontSize` | `0` (auto)  | Diagram table text size in pixels. `0` follows the editor font size |
| `yeti.diagram.layout`   | `snowflake` | Layout: `snowflake`, `vertical`, `horizontal`, `force-directed`, or `manual` |
| `yeti.diagram.spacing`  | `80`        | Target gap between tables in pixels (24–200)                        |
| `yeti.diagram.notation` | `crows-foot`| Relationship symbols: `crows-foot` or `numeric`                    |
| `yeti.diagram.symbols`  | `auto`      | Show symbols `auto` (on demand), `always`, or `hidden`             |

## Diagram

Open the preview with **Yeti: Open Diagram** from the editor title bar or the
command palette. It opens in a tab beside the active `.yeti` file, follows that
file, and resolves imports.

The preview contains only the diagram. Layout, spacing, notation, symbols and
export are VS Code commands in the editor title bar, context menu, and command
palette; their values live in VS Code settings.

- The canvas uses the Schema Orbit card design: depth-colored headers,
  namespace, compact name/type rows, and `PK`/`FK`/`U` markers
- Foreign keys, entity-typed relations, composite keys, and top-level refs draw
  as routed orthogonal edges with crow’s-foot or numeric endpoint symbols
- Drag to pan and scroll to zoom. The diagram fits when it first opens
- Click a table to open its source. Hover a line to preview its symbols in
  **On demand** mode
- **Yeti: Diagram Layout** switches between Snowflake (radial), Vertical,
  Horizontal, and Force-directed
- **Yeti: Diagram Spacing** sets the target gap (40–200 px)
- **Yeti: Diagram Notation** switches between Crow’s Foot and Numeric;
  **Yeti: Diagram Symbols** switches between On demand, Always, and Hidden
- **Yeti: Compare Diagram Layouts** runs all three algorithms and shows their
  crossings, overlaps, and dimensions in a native quick pick; choosing one
  applies it
- **Yeti: Export Diagram as SVG** writes a complete standalone SVG at 100%
  scale, including all symbols unless **Hidden** is selected
- `Ctrl+Enter` / `Cmd+Enter` generates SQL from the preview
- The diagram scales with your editor font size, or set
  `yeti.diagram.fontSize` to a fixed pixel size. Workspace settings override
  user settings, so each project can choose its own size and layout

The generated SQL opens in a native editor beside the schema, so it keeps syntax
highlighting, find, folding, and your theme. Diagram placement, routing and SVG
export come from the DOM-free `@yeti-org/diagram/layout` engine.

## Generated SQL

`Yeti: Generate SQL` (or the preview button) opens a real VS Code editor beside the schema. The result
uses SQL syntax highlighting, find, folding, and your current theme.

- The generated document is read-only; use **Save SQL As…** to write a `.sql`
  file, or copy normally from the editor
- **Regenerate** from the SQL tab's refresh icon, the command palette, or
  `Ctrl+Enter` / `Cmd+Enter`
- Parse problems open the Problems panel with a link
- The status bar selects the dialect; changing it regenerates an open SQL tab
- Imports resolve when the schema is saved

## Example

```yeti
namespace todo_app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    created_at: timestamp! @default(now())

  entity tasks:
    id: serial @pk
    user_id: integer! @fk(> users.id, onDelete: cascade)
    title: varchar(200)!
    status: task_status! @default('pending')

  enum task_status:
    pending
    in_progress
    completed
```

## Requirements

- VS Code 1.96 or newer.
- No separate server install. The language server is bundled in the extension.

## Development

From the repository root:

```bash
bun install
bunx turbo run build --filter=./packages/vscode-plugin
bunx turbo run test --filter=./packages/vscode-plugin
```

Then open `packages/vscode-plugin` in VS Code and press `F5` to launch the
Extension Development Host. The build produces `dist/extension.js` and
`dist/server.js`; both are required.

Build a VSIX locally with:

```bash
cd packages/vscode-plugin
bun run package:vsix
```

See [`@yeti-org/lsp`](../lsp) for the server and [Editor setup](../../docs/editor.md)
for the other editor integrations.

## License

MIT
