<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/vscode-plugin.png" alt="Yeti for VS Code" width="100%" />

The extension starts a bundled Yeti language server, draws your schema as an
entity relationship diagram, and generates SQL for all four dialects from the
diagram panel.

## Install

Install **Yeti Language** from the
[Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti-vscode-plugin).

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
- **Diagram panel** in the Activity Bar: entities and views as cards, foreign
  keys and relations as edges, automatic layout, pan/zoom, and draggable nodes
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
| `Yeti: Open Diagram`       | Open the diagram panel in the Activity Bar                         |
| `Yeti: Generate SQL`       | Generate DDL from the panel and open a native SQL editor           |
| `Yeti: Regenerate SQL`     | Recompile the open generated SQL tab                               |
| `Yeti: Save SQL As…`       | Write the generated SQL to a `.sql` file                           |
| `Yeti: Select SQL Dialect` | Choose PostgreSQL, MySQL, SQLite, or SQL Server for this workspace |

## Settings

| Setting                 | Default       | What it does                                                         |
| ----------------------- | ------------- | -------------------------------------------------------------------- |
| `yeti.defaultDialect`   | `postgres`    | Dialect used until you pick one from the status bar                  |
| `yeti.diagram.fontSize` | `0` (auto)    | Diagram table text size in pixels. `0` follows the editor font size  |
| `yeti.diagram.layout`   | `elk-layered` | Diagram layout: `elk-layered`, `top-down`, `left-right`, or `manual` |

## Diagram

Open the diagram with **Yeti: Open Diagram** from the editor title bar, the
command palette, or the Yeti icon in the Activity Bar. The panel follows the
active `.yeti` file and resolves imports.

- Entity and view cards show fields and `PK`, `FK`, `UQ` markers
- Foreign keys, entity-typed relations, composite keys, and top-level refs draw
  as edges with cardinality
- Auto-layout on open. The **Layout** button in the footer offers **ELK layered**
  (Snowflake-style), **Top down**, **Left to right**, and **Manual**; use
  **Re-arrange cards** in the same menu to reset the layout. Views are grouped
  after entities; pan, zoom, and fit are in the footer
- **Manual** keeps your arranged cards and puts newly added tables at the bottom;
  drag any card to fine-tune its position and it is remembered per schema
- Click a card to pin its relationships; press Escape or click the canvas to
  clear. Hover also highlights relationships and shows cardinality
- Double-click a card header, click its `↗` action, or activate a column to jump
  to its source
- Collapse a card with the chevron to save vertical space; the state is saved
- Filter tables and fields with the search box (`/` focuses it)
- `Ctrl+Enter` / `Cmd+Enter` generates from the panel
- With no schema open, the panel offers an **Open a .yeti file…** action
- The **Tools** row collapses the dialect, Generate, and filter controls so the
  diagram gets the full panel height. The current dialect and layout stay visible
  in the top bar
- The diagram scales with your editor font size, or set `yeti.diagram.fontSize`
  to a fixed pixel size. Fit keeps a readable minimum; drag to pan or use the
  zoom controls for schemas larger than the panel. Workspace settings override
  user settings, so each project can choose its own size and layout

The dialect selector and **Generate SQL** live in the panel's **Tools** row. The
generated SQL opens in a native editor beside the schema, so it keeps syntax
highlighting, find, folding, and your theme. **ELK layered** is powered by
[Eclipse Layout Kernel](https://eclipse.dev/elk/) via `elkjs` (EPL-2.0).

## Generated SQL

`Yeti: Generate SQL` (or the panel button) opens a real VS Code editor beside the schema. The result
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
bunx turbo run build --filter=yeti-vscode-plugin
bunx turbo run test --filter=yeti-vscode-plugin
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
