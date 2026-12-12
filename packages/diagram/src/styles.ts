/**
 * Styles for the viewer. Every selector is scoped under `.yeti-diagram` so the
 * canvas can be embedded in the VS Code webview or any browser container.
 */
export const DIAGRAM_STYLES = `
  .yeti-diagram {
        --bg: var(--vscode-editor-background, #fbfbfb);
        height: 100%;
        margin: 0;
        overflow: hidden;
        background: var(--bg);
        color: var(--vscode-editor-foreground, #111111);
        color-scheme: light dark;
      }

  .yeti-diagram .canvas {
        display: block;
        width: 100%;
        height: 100%;
        cursor: grab;
        user-select: none;
        -webkit-user-select: none;
      }

  .yeti-diagram .canvas.grabbing {
        cursor: grabbing;
      }

  .yeti-diagram .node {
        cursor: pointer;
      }

  .yeti-diagram .node text,
  .yeti-diagram .edge text {
        user-select: none;
        -webkit-user-select: none;
      }

  .yeti-diagram .edge .wire {
        fill: none;
        stroke: #569fdc;
        stroke-width: 3;
        stroke-linejoin: round;
        opacity: 0.85;
      }

  .yeti-diagram .edge .hit {
        fill: none;
        stroke: transparent;
        stroke-width: 13;
        pointer-events: stroke;
      }

  .yeti-diagram .edge .cardinality {
        color: #2267a3;
      }

  .yeti-diagram .edge .cardinality path,
  .yeti-diagram .edge .cardinality circle {
        fill: none;
        stroke: currentColor;
      }

  .yeti-diagram .edge .cardinality circle {
        fill: var(--bg, #fbfbfb);
      }

  .yeti-diagram .world[data-symbols="hidden"] .edge .cardinality {
        display: none;
      }

  .yeti-diagram .world[data-symbols="auto"] .edge:not(.is-active):not(:focus) .cardinality {
        display: none;
      }

  .yeti-diagram .edge.is-active .wire {
        stroke: #2f80c8;
        opacity: 1;
      }

  .yeti-diagram .node:focus-visible,
  .yeti-diagram .edge:focus-visible {
        outline: 2px solid var(--vscode-focusBorder, #2267a3);
        outline-offset: 2px;
      }
`;

export function injectDiagramStyles(doc: Document): void {
  if (doc.querySelector("style[data-yeti-diagram]")) return;
  const style = doc.createElement("style");
  style.dataset.yetiDiagram = "";
  style.textContent = DIAGRAM_STYLES;
  doc.head.append(style);
}
