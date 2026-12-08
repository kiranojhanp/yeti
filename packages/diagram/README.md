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
  fontSize: 0,
});
```

The UI infers the host font family and editor font size from the container's
computed styles (`--vscode-*` variables when present) so it matches the VS Code
webview or the surrounding web app. Pass `fontSize` in `setData` to override the
inferred size, and `editorFontSize` as a fallback when the host does not expose
the CSS variables.

Pass `colors` (node id to CSS color) to restore per-table header colors. The UI
posts `{ type: "saveColors", colors }` when a user picks a color. Call
`diagram.destroy()` when the container is removed; the package disconnects its
observers and removes its global listeners.

The package includes inline [Phosphor Icons](https://phosphoricons.com/)
(MIT) and uses [Eclipse Layout Kernel](https://eclipse.dev/elk/) through
`elkjs` (EPL-2.0 OR GPL-3.0-or-later).
