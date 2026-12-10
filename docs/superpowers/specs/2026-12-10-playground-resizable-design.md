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
  - `useDefaultLayout` keyed per orientation (`react-resizable-panels:yeti-playground-horizontal`
    and `…-vertical`), saving only after a user interaction.
  - each panel `defaultSize="50%"`, `minSize="20%"`.
- The server and first client render use the old CSS grid, which is already
  correct at first paint; the resizable group takes over after hydration so a
  direct load never paints the wrong orientation.
- The output header adapts to its own width: a container query hides the Copy
  label below 380px and switches to the short dialect select below 400px, and
  the header wraps as a last resort, so no control is clipped at the 20% floor.
- Handle: 8px visual gutter with a 1px hairline and a grip on hover/focus
  (visible at 60% on coarse pointers), plus the library's 20px/10px hit target
  and arrow-key resizing.
- The separator is labelled "Resize editor and output panels".
- Orientation comes from a small `matchMedia` hook (`useSyncExternalStore`) so
  the server and first client render agree.
- Crossing the breakpoint remounts the group; controlled source, tab, dialect
  and example selection survive; editor undo/scroll reset.

## Constraints

- Static export, client component; the server renders the CSS grid, so no
  storage or `matchMedia` access happens during render.
- Existing token classes (`border-line-soft`, `bg-surface-*`) own the look.
- Monaco `automaticLayout: true` handles resize.

## Settled while building

- Handle styling: 8px gutter, hairline, grip on hover/focus, 60% on coarse.
- The group is keyed by orientation to force a clean remount.
- Mobile drag feel still wants a check on a real phone.
