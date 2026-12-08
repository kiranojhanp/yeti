# Change Log

All notable changes to the Yeti VS Code extension are documented here.

## [Unreleased]

- Added a Yeti diagram view in the Activity Bar: entity and view cards, FK and
  relation edges, automatic layout with dagre, pan/zoom/fit, draggable nodes
  with saved positions, hover highlighting, and click-to-source.
- Added search/filter (`/` to focus), collapsible cards, pinned selection with
  Escape/click-away clearing, double-click or `↗` to open a card, keyboard card
  actions, and an open-schema action in the empty state.
- Views are grouped after entities, and edges use offset lanes when several
  relationships share a side.
- The diagram scales with the editor font size, fits with a readable minimum
  (pan for larger schemas), and refits when the panel is resized.
- Added a collapsible **Tools** row so the dialect, Generate, and filter controls
  can be hidden; the current dialect and layout stay visible. Removed the
  redundant brand/file header.
- Added `yeti.diagram.fontSize` and larger default table text. Set it to `0` to
  follow the editor font size, or to a pixel size for a fixed, larger diagram.
  Workspace settings override user settings.
- Added `yeti.diagram.layout` and a **Layout** button in the footer:
  **ELK layered** (Snowflake-style, powered by `elkjs` under EPL-2.0),
  **Top down**, **Left to right**, or **Manual**. **Re-arrange cards** resets the
  current layout. Manual keeps your dragged card positions and places new tables
  at the bottom.
- Added `Yeti: Open Diagram` to the editor title, context menu, and command
  palette. The diagram follows the active schema and resolves imports.
- The diagram panel owns the dialect selector and **Generate SQL** action. The
  SQL still opens in a native, syntax-highlighted editor.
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
  completion, hover, and go-to-definition include imported symbols. An
  unqualified foreign key can target a unique entity from an imported
  namespace; ambiguous names report the qualified candidates.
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
