# Playground resizable split — design

Date: 2026-12-10
Status: approved — approach A chosen by the user.

## Intent

The playground shows the schema editor and generated output as a fixed 50/50
CSS grid (`grid-cols-2` at `lg`, stacked otherwise). A long schema or wide DDL
cannot be given more room. Make the split draggable.

## Goals

- Editor and output resizable by drag, with a keyboard-accessible separator.
- Side-by-side on ≥1024px, stacked vertically below that; both draggable.
- Default 50/50, each pane at least 20%, split saved per orientation.
- Keep both panels' existing card borders, toolbars and behaviour.

## Non-goals

- No change to compile, diagnostics, examples, share links, copy or download.
- No new layout chrome (no collapse buttons, no presets this round).
- No change to Monaco options or theme.

## Approaches considered

- **A — shadcn Resizable (chosen).** `react-resizable-panels@4` behind a
  `components/ui/resizable.tsx` wrapper. Drag, keyboard, persistence and
  accessibility come from the library.
- **B — Hand-rolled drag.** No dependency, but reimplements pointer capture,
  keyboard support and persistence; more code and more ways to get a11y wrong.
- **C — Preset ratio buttons.** Simplest, but not what the user asked for.

## Design

- Add `components/ui/resizable.tsx` (PanelGroup, Panel, Handle with grip).
- Replace the `grid grid-rows-2 lg:grid-cols-2` wrapper in `Playground` with
  `ResizablePanelGroup`:
  - orientation `horizontal` at ≥1024px, `vertical` below.
  - `autoSaveId` per orientation so each remembers its own split.
  - each panel `defaultSize="50%"`, `minSize="20%"`.
- Handle: 1px hairline with a grip on hover/focus, a 12px touch target, and the
  library's arrow-key resizing.
- Orientation comes from a small `matchMedia` hook (`useSyncExternalStore`) so
  the server and first client render agree.
- Crossing the breakpoint remounts the group; controlled source, tab, dialect
  and example selection survive; editor undo/scroll reset.

## Constraints

- Static export, client component; no SSR layout dependency.
- Existing token classes (`border-line-soft`, `bg-surface-*`) own the look.
- Monaco `automaticLayout: true` handles resize.

## Left to the builder

- Exact handle styling and grip visibility.
- Whether to key the group by orientation to force a clean remount.
- Mobile drag feel on a real phone.
