# Change Log

All notable changes to the Yeti VS Code extension are documented here.

## [Unreleased]

- The diagram preview is now only the diagram. The in-panel tools row, toolbar,
  footer, layout/notation menus, inspector, compare dialog, color picker, and
  filter are gone. Layout, spacing, notation, symbols, comparison, and export
  are native VS Code commands in the editor title, context menu, and command
  palette, with values in VS Code settings. The live canvas now uses the Schema
  Orbit SVG card renderer, the same design the SVG export uses.
- Replaced the ELK diagram layout with the Schema Orbit engine. The diagram now
  uses deterministic hierarchical, radial and force-directed placement,
  collision separation, orthogonal routing with an A* fallback and shared-field
  port splitting, proper crossing and overlap metrics, crow’s-foot or numeric
  relationship symbols, a spacing control, a compare-layouts dialog, a
  relationship/column inspector, row tracing, and standalone SVG export.
  `elkjs` is no longer a dependency.
- Added `yeti.diagram.spacing`, `yeti.diagram.notation`,
  `yeti.diagram.symbols`, and the `force-directed` layout value. Exports are
  available from the diagram footer and the `Yeti: Export Diagram as SVG`
  command.
- Added a Yeti diagram preview in an editor tab beside the schema: entity and
  view cards, FK and relation edges, automatic layout with ELK, pan/zoom/fit,
  draggable nodes with saved positions, hover highlighting, and click-to-source.
- Added search/filter (`/` to focus), collapsible cards, pinned selection with
  Escape/click-away clearing, double-click or `↗` to open a card, keyboard card
  actions, and an open-schema action in the empty state.
- Edges use rounded orthogonal routing, and views are grouped after entities.
- The diagram scales with the editor font size, fits with a readable minimum
  (pan for larger schemas), and refits when the panel is resized.
- Added a collapsible **Tools** row so the dialect, Generate, and filter controls
  can be hidden; the current dialect and layout stay visible. Removed the
  redundant brand/file header.
- Added `yeti.diagram.fontSize` and larger default table text. Set it to `0` to
  follow the editor font size, or to a pixel size for a fixed, larger diagram.
  Workspace settings override user settings.
- Replaced dagre with ELK for every diagram layout. The **Layout** button in the
  footer offers **Snowflake**, **Vertical**, **Horizontal**, and **Manual**, plus
  **Re-arrange cards**. Manual keeps your dragged card positions. ELK layouts use
  `elkjs` under EPL-2.0.
- Extracted the diagram into the reusable `@yeti-org/diagram` package. It uses
  Phosphor icons, infers the host font family and editor font size, and reuses
  DOM nodes and edge paths between renders for smoother updates.
- Primary keys now use a filled key icon and `PK` tag; foreign keys use an
  outlined key and `FK` tag. Enums use a list icon and entity-typed relations
  use a table icon instead of a link.
- Added a per-table color picker in the card header, with preset swatches, a
  custom color input, and an Auto reset. Colors are saved per schema.
- The diagram opens in an editor preview tab beside the schema instead of the
  Activity Bar, and the Activity Bar view contribution is removed.
- Added `Yeti: Open Diagram` to the editor title, context menu, and command
  palette. The diagram follows the active schema and resolves imports.
- The diagram preview owns the dialect selector and **Generate SQL** action. The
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
- Incomplete, half-typed documents no longer crash the language server. Incomplete
  `ref` declarations become diagnostics, symbol collection skips incomplete
  declarations, and request handlers report internal errors without terminating
  the server process.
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
