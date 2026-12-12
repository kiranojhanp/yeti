# @yeti-org/diagram

Reusable entity relationship diagram UI for Yeti schemas. It runs inside the VS
Code webview today and can be mounted in any browser container.

```css
#diagram {
  height: 600px;
}
```

```ts
import { mountDiagram } from "@yeti-org/diagram";

const diagram = mountDiagram({
  container: document.querySelector("#diagram")!,
  postMessage: (message) => {
    // Handle "generate", "selectDialect", "setLayout", "savePositions", …
  },
});

diagram.setData({
  type: "data",
  data: diagramData,
  dialect: "postgres",
  positions: {},
  collapsed: [],
  colors: {},
  layout: "snowflake",
  spacing: 80,
  notation: "crows-foot",
  symbols: "auto",
  fontSize: 0,
});
```

The viewer is only the canvas. It does not render a toolbar, footer, menus, or
an inspector: layout, spacing, notation and export belong to the host. `setData`
still accepts `positions`, `collapsed`, and `colors`; positions are used when
present, collapsed cards render header-only, and colors override header fills.
Clicking a table posts `{ type: "reveal", file, line, column }`.

The UI infers the host font family and editor font size from the container's
computed styles (`--vscode-*` variables when present) so it matches the VS Code
webview or the surrounding web app. Pass `fontSize` in `setData` to override the
inferred size, and `editorFontSize` as a fallback when the host does not expose
the CSS variables. Call `diagram.destroy()` when the container is removed.

## Layout engine

`@yeti-org/diagram/layout` is DOM-free. It is the same engine the webview uses,
and the extension host calls it to export a standalone SVG.

```ts
import {
  toLayoutSchema,
  layout,
  renderSvg,
} from "@yeti-org/diagram/layout";

const schema = toLayoutSchema(diagramData, {
  collapsed: new Set(),
  scale: 1,
});

const diagram = layout(schema, {
  algorithm: "hierarchical", // or "radial", "force-directed"
  orientation: "horizontal", // or "vertical"
  spacing: 80,
});

const svg = renderSvg(diagram, {
  notation: "crows-foot", // or "numeric"
  symbols: "always", // or "auto", "hidden"
});

// The same cards and edges as an interactive SVG group for a pan/zoom canvas.
const group = renderContent(diagram, {
  notation: "crows-foot",
  symbols: "auto",
  interactive: true,
});
```

- **Placement:** Sugiyama-style hierarchical layers (longest-path ranks,
  barycenter ordering, isotonic relaxation), radial elliptical sectors, and a
  deterministic force simulation.
- **Routing:** orthogonal candidates with bend, shared-run and crossing
  penalties, and an A* fallback on a sparse obstacle grid. Ports split when
  several links share a field.
- **Metrics:** proper edge crossings, overlapping card pairs, exact bounds and
  intersection points for the crossing markers.
- **Notation:** crow's-foot or numeric glyphs per endpoint cardinality.

All functions are synchronous, deterministic for the same input, and run
without a DOM.

The package includes inline [Phosphor Icons](https://phosphoricons.com/)
(MIT).
