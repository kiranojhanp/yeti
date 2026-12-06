<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/vscode-plugin.png" alt="Yeti for VS Code" width="100%" />

# Yeti for VS Code

Schema-aware editing for `.yeti` files. The extension starts a bundled Yeti
language server and adds a command for generating SQL.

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
- **Generate SQL** from the command palette or the editor title bar

## Commands

| Command              | What it does                                                              |
| -------------------- | ------------------------------------------------------------------------- |
| `Yeti: Generate SQL` | Generate PostgreSQL DDL for the active schema and open it in a new editor |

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
bun run build --filter=yeti-vscode-plugin
```

Then open `packages/vscode-plugin` in VS Code and press `F5` to launch the
Extension Development Host. The build produces `dist/extension.js` and
`dist/server.js`; both are required.

See [`@yeti/lsp`](../lsp) for the server and [Editor setup](../../docs/editor.md)
for the other editor integrations.

## License

MIT
