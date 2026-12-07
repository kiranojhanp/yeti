<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/vscode-plugin.png" alt="Yeti for VS Code" width="100%" />

The extension starts a bundled Yeti language server and adds commands for
generating SQL in any of the four dialects.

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
- **Generate SQL** for PostgreSQL, MySQL, SQLite, or SQL Server in a native,
  syntax-highlighted SQL editor
- **Editor actions** in the generated SQL tab: Regenerate, Save SQL As…, and
  Select Dialect
- **Multi-file schemas** — `use * from './base'` and `import './base'` resolve
  in the language server and the generator
- **Dialect status bar** — click it to switch the SQL target; the choice is
  remembered per workspace

## Commands

| Command                    | What it does                                                       |
| -------------------------- | ------------------------------------------------------------------ |
| `Yeti: Generate SQL`       | Generate DDL and open it in a native SQL editor beside the schema  |
| `Yeti: Regenerate SQL`     | Recompile the open generated SQL tab                               |
| `Yeti: Save SQL As…`       | Write the generated SQL to a `.sql` file                           |
| `Yeti: Select SQL Dialect` | Choose PostgreSQL, MySQL, SQLite, or SQL Server for this workspace |

## Settings

| Setting               | Default    | What it does                                        |
| --------------------- | ---------- | --------------------------------------------------- |
| `yeti.defaultDialect` | `postgres` | Dialect used until you pick one from the status bar |

## Generated SQL

`Yeti: Generate SQL` opens a real VS Code editor beside the schema. The result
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
