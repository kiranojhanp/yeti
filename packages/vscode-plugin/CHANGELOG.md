# Change Log

All notable changes to the Yeti VS Code extension are documented here.

## [Unreleased]

- `Yeti: Generate SQL` opens the result in a native, syntax-highlighted SQL
  editor beside the schema. The generated document is read-only; use
  `Yeti: Save SQL As…` to write a file.
- Added `Yeti: Regenerate SQL` and `Yeti: Save SQL As…` to the generated SQL
  editor title, context menu, and command palette.
- `Ctrl+Enter` / `Cmd+Enter` generates from a schema and regenerates from a
  generated SQL tab.
- `Yeti: Generate SQL` now supports PostgreSQL, MySQL, SQLite, and SQL Server.
  The selected dialect is shown in the status bar and remembered per workspace.
- Added the `yeti.defaultDialect` setting.
- Multi-file schemas resolve `use * from` and `import` when the active file is
  saved; unsaved imports prompt to save before generating. The language server
  now loads the merged project, so imports do not produce false errors and
  completion, hover, and go-to-definition include imported symbols.
- Added command palette, editor context menu, and editor title entries.
- Added snippets for namespaces, entities, enums, partials, views, composite
  types, refs, fields, doc comments, and imports.
- Improved language configuration: block auto-indent, doc-comment continuation,
  single-quote auto-closing, and indentation-based folding.
- Expanded syntax highlighting for declarations, imports, doc comments, quoted
  identifiers, multiline strings, numbers, and nullability.
- Added tests for dialect generation and a reproducible `package:vsix` script.
- Adopt the `@yeti-org/lsp` language server through `vscode-languageclient`; the
  extension now ships bundled client and server entry points.
- Initial release
