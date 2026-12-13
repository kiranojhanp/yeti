# Yeti diagram: port the Schema Orbit layout engine

Date: 2026-12-12
Status: approved
Reference: `~/Downloads/schema-orbit` (Schema Orbit v4 and `schema-orbit-layout` 1.0.0)

## Intent

The Yeti VS Code extension already renders an interactive entity-relationship
diagram, but its layout is delegated to `elkjs` and its edges are simple
center-to-center orthogonal lines. We want the diagram to inherit the layout,
routing, measurement and notation engine that Schema Orbit ships, plus the UX
that engine was built for, while keeping Yeti's existing interactive cards
(open file, colors, collapse, filter, persisted positions).

"Basically everything" means: the three placement algorithms, the collision and
component packing, the orthogonal router with obstacle avoidance, the crossing
and overlap metrics, the crow's-foot/numeric notation, the layout comparison
view, and the surrounding UX ideas (spacing control, crossing markers, symbol
modes, tracing, inspector, export).

## Goals

- Replace `elkjs` with a deterministic, DOM-free layout engine in
  `@yeti-org/diagram`.
- Support hierarchical (both axes), radial and force-directed placement.
- Route orthogonal connectors around table obstacles with rounded corners, and
  attach them to the referenced field row.
- Measure proper edge crossings, overlapping table pairs and diagram bounds.
- Render crow's-foot or numeric relationship symbols, on demand, always, or
  never.
- Add the UX that makes the engine legible: spacing control, metrics, crossing
  markers, layout comparison, relationship/column inspector, tracing, find,
  export SVG.
- Keep every current interaction: pan, zoom, fit, drag cards, collapse, colors,
  filter, open in editor, persisted positions, font scaling.
- Keep the extension host and the webview on one implementation. The same
  engine powers the webview and an exported SVG.

## Non-goals

- Replacing the Yeti parser or language server.
- Editing schemas inside the diagram (the `.yeti` editor stays the source of
  truth).
- Reproducing Schema Orbit's DBML editor, sample picker, or browser
  `localStorage` persistence.
- Pixel-for-pixel parity with Schema Orbit's visual design. Yeti keeps its own
  tokens, cards and typography.
- Migrations, SQL generation, or LSP behavior.

## Anti-goals

- A diagram that silently falls back to a different layout when the engine
  throws. If a layout fails we keep manual positions and say so.
- Copying the unlicensed `schema-orbit-layout` source verbatim. The algorithms
  are a behavioral specification; the implementation is Yeti's own.
- A second data model that drifts from `DiagramData`. One adapter, tested.
- Removing manual placement, persisted positions, or per-table colors.

## Constraints

- TypeScript, ESM source, Vitest tests, tsup bundles.
- `@yeti-org/diagram` has `sideEffects: false` and currently depends on
  `@yeti-org/parse` and `elkjs`.
- The webview runs in a VS Code iframe with a strict CSP; no external assets.
- Layout and SVG functions must run without a DOM, because the extension host
  will call them to export SVGs.
- Positions are persisted in workspace state in unscaled units and multiplied
  by `--ui-scale` at render time.
- Yeti cards have a fixed width (`BASE_NODE_WIDTH`) and a height derived from
  header + visible field rows. The engine must accept those sizes rather than
  impose its own. Card geometry is header 36 px, field row 24 px, bottom padding
  6 px, width 260 px, all multiplied by `--ui-scale`.
- The reference's content-based table width measurement is not ported: Yeti
  cards keep their fixed width so the DOM and the router always agree.

## Approaches considered

- **A — Port the engine into `packages/diagram/src/layout/`, keep the DOM cards
  and the SVG edge overlay.** Self-contained, no new dependency, all existing
  interactions survive, and the extension host can reuse the same DOM-free
  modules for export. **Chosen.**
- **B — Vendor the `schema-orbit-layout` tarball.** Fastest to wire up, but the
  package is private/`UNLICENSED`, bundles a DBML parser Yeti does not need, and
  its renderer is not aware of Yeti's card interactions. Rejected.
- **C — Replace the diagram with Schema Orbit's SVG viewer.** Closest visual
  parity, but loses open-in-editor, colors, collapse, filtering and saved
  positions, and duplicates data extraction. Rejected.

## Architecture

```
packages/diagram/src/
  data.ts                     (existing) DiagramData from the Yeti AST
  view.ts                     (existing) DOM cards, interactions, pan/zoom
  layout/
    model.ts                  types, card constants, cardinality table, depth palette
    adapter.ts                DiagramData + sizes -> LayoutSchema
    hierarchy.ts              Sugiyama-style layered placement
    radial.ts                 breadth-first rings and sectors
    force.ts                  deterministic force-directed placement
    separate.ts               collision separation and perimeter fallback
    layout.ts                 layout() / compareLayouts() / algorithm registry
    route.ts                  orthogonal router, A*, port offsets
    measure.ts                crossings, overlaps, bounds
    symbols.ts                crow's-foot glyph, numeric marks, depth colors
    svg.ts                    standalone SVG export
    index.ts                  public exports (also `@yeti-org/diagram/layout`)
  __tests__/
    layout.test.ts
    route.test.ts
    adapter.test.ts
    symbols.test.ts
```

`packages/diagram/package.json` gains a `./layout` export. The extension host
imports only `@yeti-org/diagram/layout`; the webview imports both `layout` and
`mountDiagram`.

### Coordinates

The engine uses center coordinates (`x`, `y`) plus `w`, `h`. Yeti uses
top-left positions. The adapter converts:

```
box.x = position.x + width / 2
box.y = position.y + height / 2
box.w = width
box.h = height
position = { x: box.x - box.w / 2, y: box.y - box.h / 2 }
```

All engine sizes are already multiplied by `--ui-scale`, and `spacing` is
multiplied by the same scale, so the engine works in the same pixel space as
the DOM. Persisted positions are divided by the scale exactly as today.

### Data adapter

`toLayoutSchema(data, sizes)` in `adapter.ts`:

- One `LayoutTable` per `DiagramNode`, in `data.nodes` order. `id` is the array
  index; keep a map from `DiagramNode.id` to index.
- `fields` from `DiagramNode.fields`, with `pk`, `fk`, `required`, `unique`.
- `w`/`h` from a `sizes` callback so collapsed cards and font scaling are
  respected. Collapsed cards report header height, keep their field list for
  port lookup, and set a `collapsed` flag.
- One `LayoutLink` per `DiagramEdge`, preserving order so `data-edge` indices
  match `data.edges`.
- Endpoints: `a` is `edge.from`, `b` is `edge.to`, with the first referenced
  field as `fields[0]` and the full list in `fields` for the inspector.

### Cardinality mapping

Yeti stores one of `1:1`, `1:N`, `N:1`, `N:N`. The engine needs a cardinality
per end, read as "possible rows at this end for one row at the other".

| Yeti | End `a` (`from`) | End `b` (`to`) |
| --- | --- | --- |
| `N:1` | `0..*` | `1`, or `0..1` when the FK field is nullable |
| `1:N` | `1`, or `0..1` when the FK field is nullable | `0..*` |
| `1:1` | `1`, or `0..1` when nullable | `1`, or `0..1` when nullable |
| `N:N` | `0..*` | `0..*` |

`many` is `cardinality.endsWith("*")`. `DiagramField` gains
`required?: boolean`, derived from `field.nullability === "not_null"`. The
mapping lives in one tested function; a wrong guess changes which glyphs appear
at each end, not the geometry.

Rule for the nullable case: an end becomes `0..1` when the field that carries
the relationship's nullability is explicitly nullable (`required === false`).
For `N:1` that is `fromField` (the FK on the child); for `1:N` it is `toField`;
for `1:1` each end uses its own field. A missing nullability annotation is
treated as required, so `1:1` defaults to `1`/`1`. We never infer `1..*` at a
many-end because Yeti cannot express "at least one child"; many-ends default to
`0..*`.

## Algorithms to port

The implementation is a clean reimplementation of the documented behavior, not
a copy of the reference source.

### Tabular placement (hierarchical)

- Build an undirected adjacency list for every component.
- Orient one-to-many links from the referenced key to the foreign key.
- Remove feedback edges with a DFS colour pass; record them so they still route
  and measure.
- Longest-path ranks over the resulting DAG.
- If any table name matches `/(^|\.)(fact|fct)(_|$)/i`, use the breadth-first
  depth from the most connected fact table instead of longest paths.
- Place shared leaves whose parents are three or more ranks apart in the
  intervening column.
- Order within each layer with alternating barycenter sweeps (six passes),
  weighted 65% barycenter / 35% initial order, with field-port offsets.
- Relax cross-axis positions with an isotonic regression (ten passes) that
  preserves rank order and minimum clearance.
- On wide diagrams, let terminal nodes use empty neighboring space without
  creating collisions.
- Support a vertical orientation by swapping the main and cross axes
  everywhere the reference uses `x`/`w` and `y`/`h`.

### Radial

- Choose the most connected fact table, else the highest-degree table, as the
  root of each component.
- Breadth-first depth gives the ring.
- Split each parent's angular sector among its children; two children get a
  wider spread.
- Use ellipses sized from the widest card and tallest card so rectangular cards
  do not overlap at the ring radius.

### Force-directed

- Deterministic golden-angle initial placement.
- Rectangular repulsion between every pair, spring attraction along links.
- Velocity damping and a cooling schedule.
- Fewer iterations above 150 tables.
- No randomness, so the same schema and spacing always produce the same
  diagram.

### Separation and packing

- Iterative pairwise separation with a positive clearance target.
- Perimeter fallback for residual conflicts in dense graphs.
- Shelf-pack disconnected components with a limit derived from total component
  area, rather than inventing links between unrelated tables.
- Isolated tables go above the first rank when there are at most four and the
  main component is non-trivial.

### Orthogonal routing

- Sort links by endpoint distance so short links route first.
- Candidate routes: straight mid-span, fractional lanes, column-boundary lanes,
  side loops, above/below detours.
- Penalize bends, shared runs, crossings with existing tracks, and short
  terminal leads.
- Only when the candidates are blocked, run A* on a sparse grid built from
  obstacle boundaries; a direction change costs extra.
- Remove obstacles for the card touching the terminal segment so a line can
  leave its own table.
- Choose the facing side pair from the dominant axis: left/right for horizontal
  layouts, top/bottom for vertical ones. Field-port offsets run along the
  chosen side, so a vertical layout spreads rows across the card's top or
  bottom edge.
- Round corners by sampling quarter arcs, reserving straight leads for
  cardinality glyphs.
- Port offsets: when several links share a field, split the row pitch between
  them and scale the glyph.

### Metrics

- Crossings: proper intersections between displayed polylines, counted once per
  pair. Exclude endpoint contacts, tangencies, coincident segments and
  crossings at shared vertices where the incident rays do not alternate.
- Overlaps: pairs of table rectangles with positive shared area.
- Bounds: ceiling of the union of table boxes and routed centerlines, before
  zoom, padding or stroke width.
- Expose `intersections` so the UI can draw crossing markers.

## Rendering and notation

### Webview edges

The existing SVG edge overlay keeps one `<g class="edge">` per link. Its
contents become:

- a routed `<path>` built from the engine polyline;
- a `<g class="cardinalities">` with one glyph per end, positioned at the
  polyline tip and scaled by the available lead length and the port split;
- a transparent wide hit path for hover/focus;
- an optional `<text class="label">` used only by the numeric notation.

Markers use `currentColor` so Yeti's theme tokens apply. The engine's fixed
`#2267a3` is not carried over.

### Notation controls

- `crow's-foot`: the engine's four glyphs (`1`, `0..1`, `1..*`, `0..*`).
- `numeric`: `1` or `*` at each end, with collision avoidance for shared
  terminal points.
- Symbol modes: `auto` (hover or selection), `always`, `hidden`.
  Default `auto`.
- A legend lists the four cardinalities with their glyph and label.

### Standalone SVG export

`renderSvg(diagram, { notation })` returns a complete document with 32 px of
padding per side, table cards, routed polylines and all symbols. The export
uses the engine's card renderer with Yeti's header accent palette and
contrast-safe title text. `symbols: hidden` removes glyphs and numeric labels.
The export is generated in the extension host from `DiagramData`, not scraped
from the webview DOM.

Export inputs are explicit, never the live webview's transient view:

- schema: the open diagram's schema, else the active `.yeti` document;
- settings: current `layout`, `spacing`, `notation`, `symbols`;
- per-schema state: saved positions, collapsed set and colors;
- excluded: zoom, pan, selection, filter, hover and crossing markers;
- size: computed at `--ui-scale` 1, independent of the panel's font size.

The card is a faithful data rendering (namespace, field names, types, PK/FK/
unique markers, collapsed headers, header colors) but not a DOM clone: no
hover controls, icons, or CSS-variable effects. Header colors stored as
`var(--vscode-charts-*, #fallback)` resolve to their fallback hex; custom hex
is used as-is; unset colors use the depth palette. Filtered tables are still
exported; exports are complete. If no diagram panel is open the command
compiles the active `.yeti` file; if there is no active Yeti file it errors
with "Open a Yeti schema or diagram first."

## UX ideas carried over

1. **Layout picker.** Algorithm buttons with icons: Radial (snowflake), Vertical,
   Horizontal, Force-directed, Manual. Reset returns to the configured default.
2. **Spacing slider.** Target gap from 24 to 200 px, step 4, default 80. Re-runs
   layout on change; persist as a workspace setting.
3. **Metrics in the footer.** Edge crossings, node overlaps, dimensions. The
   crossing count has an eye toggle that overlays red markers at every
   intersection.
4. **Compare layouts.** A dialog runs the three engine algorithms at the current
   spacing (hierarchical uses the current vertical/horizontal orientation, else
   horizontal), shows miniatures, crossings, overlaps, dimensions and area,
   marks the best value in green when layouts differ, and lets the user apply
   one. Applying writes the matching workspace setting (`snowflake` for radial,
   `vertical`/`horizontal` for hierarchical, `force-directed` for force), which
   is the same workspace-wide behavior as the existing layout picker. Compare is
   disabled with a notice above 250 tables.
5. **Relationship symbols menu.** Notation (Crow's Foot / Numeric), symbol mode
   (On demand / Always / Hidden), help copy, and a legend.
6. **Selection model.** Hover previews a line without losing a pinned selection;
   click pins; selecting a table reveals all of its direct links; unrelated
   tables and lines dim.
7. **Tracing.** Active links highlight the linked field rows, not just the card.
8. **Inspector.** Selecting a table lists its relationships and columns with key
   icons; selecting a line shows both endpoints, their cardinality, the relation
   name and the linked columns. Clicking an endpoint or relationship navigates
   the selection.
9. **Find.** Ctrl/Cmd+K focuses the filter; Enter fits the first match. `/`
   keeps working. Results are tables whose name, namespace or field matches.
10. **Keyboard.** `f` fits, `+`/`-`/`0` zoom, Escape clears selection/menus.
11. **Export.** Toolbar button and `yeti.exportDiagram` command. Save dialog,
    default file name `<schema>-<layout>.svg`, all symbols unless hidden.
12. **Status toasts.** Reuse the existing `flash` for export, layout failures and
    spacing resets.
13. **Accessibility.** `aria-pressed` on layout/notation choices, labels on
    edges, focus rings, Enter/Space activation on focused edges, Escape closes
    popovers.

Not carried over: DBML editing, sample schemas, browser-only local storage,
focus mode (the panel is already a dedicated editor), and mobile pinch gestures.

## Integration

### Layout modes

| Setting value | Engine |
| --- | --- |
| `snowflake` | `radial` |
| `vertical` | `hierarchical` with vertical axis |
| `horizontal` | `hierarchical` with horizontal axis |
| `force-directed` | `force-directed` (new) |
| `manual` | no placement; route the dragged positions |

Existing aliases in `DiagramPanel.layout()` (`top-down`, `left-right`,
`elk-layered`) keep working. Add `force-directed` to the VS Code enum and labels.

### New and changed settings

- `yeti.diagram.spacing` (number, 24–200, default 80).
- `yeti.diagram.notation` (`crows-foot` | `numeric`, default `crows-foot`).
- `yeti.diagram.symbols` (`auto` | `always` | `hidden`, default `auto`).
- `yeti.diagram.layout` gains `force-directed`.

Notation and symbol preferences are user/workspace settings, not per-schema
state. Positions, collapsed rows and colors remain per-schema workspace state.

### Webview messages

Add to the existing protocol:

- host → webview: `spacing`, `notation`, `symbols` values (or include them in
  `data`);
- webview → host: `setSpacing`, `setNotation`, `setSymbols`, `exportSvg`;
- webview → host: `savePositions` continues to carry unscaled positions.

The panel validates every message the same way it does today.

### Commands and menus

- `yeti.exportDiagram` — "Export Diagram as SVG".
- Existing `yeti.openDiagram` stays.
- The webview toolbar gets Export and Compare buttons; the footer gets the
  metrics and crossing toggle.

## State and lifecycle

Placement is a seed; the user's edits are the source of truth.

- Auto modes compute placement only when a node has no stored position, the
  layout mode changed, the spacing changed, or the schema structure changed.
  If every node already has a stored position and those inputs are unchanged,
  the stored positions win and only routing + measurement run.
- Dragging a card persists that node's position. Those positions survive editor
  reloads. They are discarded when the user changes layout mode or spacing, or
  presses Reset, because those actions request a fresh placement.
- Adding or removing a table is a schema-structure change: auto modes recompute
  the whole placement (matching today's behavior when any node lacks a
  position); manual mode keeps existing positions and appends new cards at the
  bottom.
- Collapsing a table and changing the editor/font size are card-size changes,
  not placement changes: positions are preserved, lower cards shift to close the
  gap (existing behavior), and routing + measurement re-run.
- Spacing applies to auto modes only. Manual mode ignores it; the slider is
  disabled there.
- Reset clears positions and collapsed rows, then re-seeds the current auto mode
  (or restores manual defaults).

Workspace state gains a `yeti.diagram.stateVersion.<uri>` key. On first open
after upgrade, a missing/older version drops the ELK-era positions for that
schema once and re-seeds the new layout, so old `snowflake` coordinates are
never mistaken for a radial result. Colors and collapsed rows are kept.

Layout cache key: `{ stateVersion, node ids, field counts, collapsed ids,
card size scale, layout mode, orientation, spacing }`. Positions are inputs for
routing, not part of the placement key. If only positions changed, route and
measure; if only card sizes changed, route and measure; otherwise place, route
and measure.

## Performance

- Placement is cached; it re-runs only when the schema, spacing or mode change.
  Card-size changes skip placement and only re-route and re-measure.
- During a drag, route with the fast candidate set and skip A*; on pointer-up,
  run the full router and measurement once. Throttle with `requestAnimationFrame`.
- Target: 100-table schema layout + routing under 250 ms on a normal laptop;
  drag re-route under 16 ms for the same schema.
- Keep the engine O(n²) on pairs, as the reference is; no global optimization is
  promised.

## Failure handling

- If layout throws, keep the current positions, log the error, and show
  "Layout failed; keeping positions".
- If routing returns no A* path, fall back to the simple candidate route (the
  reference's default).
- If the schema has no nodes, show the existing empty state.
- If a link references a missing node or field, skip it and keep the rest.

## Provenance and license

`schema-orbit-layout` is marked `UNLICENSED`/private in the reference download.
The port must be a clean reimplementation of documented algorithms and behavior,
with Yeti's own code, names and tests. Standard techniques (Sugiyama layered
layout, barycenter ordering, isotonic regression, radial sectors, force
simulation, A*) are not copied from the reference. If the user confirms they own
the reference and prefer a verbatim port, that decision belongs in the design
before implementation.

## Testing

- **Adapter:** every Yeti cardinality maps to the expected pair of engine
  cardinalities; nullable FKs produce `0..1`; field rows and node sizes line up.
- **Layout:** all three algorithms are deterministic across repeated runs on
  seven fixtures; no two cards overlap after separation; isolated components are
  packed, not linked.
- **Routing:** every path starts and ends on the expected card edge; segments
  are axis-aligned before rounding; endpoints use the referenced row; shared
  fields get split ports.
- **Metrics:** a fixture with a known crossing counts it once; touching borders
  do not count as overlaps; bounds include paths.
- **Symbols:** the four glyphs match the cardinality table; numeric mode dedupes
  shared labels.
- **Scale:** a generated 100-table schema lays out, routes and measures within
  the performance target.
- **Regression:** the existing `data.test.ts` suite passes unchanged (the new
  optional `required` field is additive).

## Resolved decisions (from the builder check)

1. **Positions vs. placement.** Stored positions win until the user changes
   mode, spacing or schema structure; those actions re-seed. Collapse and font
   size only re-route and re-measure. One-time `stateVersion` migration drops
   ELK-era positions. See "State and lifecycle".
2. **Export.** Deterministic from schema + current settings + saved state at
   scale 1; excludes transient view state. Reduced-card SVG, not a DOM clone.
   Falls back to the active `.yeti` file when no panel is open. See "Standalone
   SVG export".
3. **Card-size changes.** Never re-run placement; preserve positions, shift
   lower cards on collapse, then re-route and re-measure.
4. **`1:1` optionality.** Per-end nullability; default `1`/`1` when unknown;
   never infer `1..*`. See "Cardinality mapping".
5. **Compare.** Three engine algorithms; hierarchical uses the current
   orientation; applying maps to the existing workspace-wide layout setting;
   disabled above 250 tables. See UX item 4.

## What is left to the builder

- Choose exact module names and function signatures inside `layout/`.
- Decide whether to keep `DiagramLayout` as a string union or derive it from the
  engine registry.
- Pick the CSS structure for the inspector and comparison dialog so they fit the
  existing toolbar/footer rhythm.
- Tune spacing defaults and the fast-route threshold against real panels.
- Write the plan and sequence the work (engine first, then webview, then UX).
