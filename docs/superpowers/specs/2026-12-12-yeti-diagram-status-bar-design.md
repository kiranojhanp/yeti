# Yeti diagram status bar — design

**Date:** 2026-12-12
**Status:** approved and implemented

## Intent

The VS Code diagram webview still renders a 32 px footer. Most of it is hidden by
CSS; only **Layout** and **Symbols** remain, along with their popover menus. Move
those settings into the VS Code status bar and give the canvas the reclaimed
height.

## Goals

- Remove the webview footer and its popovers from the VS Code experience.
- Two status-bar items, visible while the diagram panel is visible:
  - `$(type-hierarchy-sub) <Layout>` — opens a layout QuickPick.
  - `$(symbol-structure) <Notation>` — opens a notation/symbols QuickPick.
- Layout QuickPick: Snowflake, Vertical, Horizontal, Force-directed, Manual,
  Spacing…, Compare layouts…, Re-arrange cards.
- Symbols QuickPick: Crow’s Foot, Numeric, On demand, Always, Hidden.
- Preserve the existing behaviour: switching notation while symbols are
  `On demand` turns symbols back to `Always`; choosing a non-manual layout
  clears saved positions.
- Keep the zoom, fit, export, metrics and problem controls out of the status
  bar; they are already hidden in VS Code. Canvas zoom stays mouse/keyboard.

## Non-goals

- Live zoom percentage or zoom in/out in the status bar.
- Changing the component for non-VS Code hosts.
- Reworking the diagram routing or layout algorithms.

## Approaches considered

1. **Two status-bar items with QuickPicks (chosen).** Shows the current layout
   and notation at a glance, keeps the status bar compact, and mirrors what is
   visible in the footer today.
2. **One combined Diagram item.** Cleaner status bar, but every action takes an
   extra click and the current layout is not visible.
3. **Every control as its own item.** Most discoverable, but clutters the status
   bar and requires round-tripping live zoom state from the webview.

## Design

- `mountDiagram` gains `host?: "vscode" | "web"` (default `web`). The VS Code
  webview passes `host: "vscode"`, which sets `data-host="vscode"` on the
  `.yeti-diagram` root. CSS hides the footer, layout menu and notation menu in
  that host only, so the reusable component keeps its full chrome elsewhere.
- `DiagramPanel` owns two `StatusBarItem`s (Right alignment). They are shown
  when the panel is visible (`onDidChangeViewState`), hidden when it is in the
  background or disposed, and their text/tooltip refresh from current settings.
- `DiagramPanel` gets public actions for the status-bar QuickPicks:
  `setLayout`, `setSpacing`, `setNotation`, `setSymbols`, `resetLayout`, and
  `compare`. Existing private message handling reuses them.
- “Compare layouts…” posts a `compare` message; `DiagramInstance` gains a
  `compare()` method that opens the existing compare dialog.
- QuickPick selection writes the same workspace configuration keys as the old
  menus (`yeti.diagram.layout`, `.spacing`, `.notation`, `.symbols`) and then
  updates the webview, so settings stay in sync with the Settings UI.
- Pure choice-list helpers live in a small module and get unit tests; the
  webview/extension behaviour is covered by typecheck, build and a manual pass.

## Left to the builder

- Exact codicon and tooltip wording for the two items.
- Whether “Spacing…” uses an input box or a numeric QuickPick (input box is the
  plan).
- Visual check that removing the footer truly yields the full canvas height.
