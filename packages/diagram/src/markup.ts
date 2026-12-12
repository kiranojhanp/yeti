/**
 * The viewer is only the diagram. Layout, spacing, notation and export live in
 * VS Code commands and settings; nothing else is drawn around the canvas.
 */
export function diagramMarkup(): string {
  return `
<div class="yeti-diagram">
  <svg class="canvas" id="yeti-canvas" role="group" aria-label="Entity relationship diagram. Drag to pan and scroll to zoom. Click a table to open its source.">
    <g id="yeti-world" class="world"></g>
  </svg>
</div>
`;
}
