export interface DiagramHtmlOptions {
  cspSource: string;
  scriptUri: string;
}

export function getDiagramHtml({
  cspSource,
  scriptUri,
}: DiagramHtmlOptions): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src ${cspSource}; img-src ${cspSource} data:;"
  />
  <title>Yeti Diagram</title>
  <style>
    :root {
      --ui-scale: 1;
      --bg: var(--vscode-sideBar-background, var(--vscode-editor-background, #ffffff));
      --fg: var(--vscode-sideBar-foreground, var(--vscode-editor-foreground, #111111));
      --muted: var(--vscode-descriptionForeground, #6b6b6b);
      --line: var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
      --hover: var(--vscode-list-hoverBackground, rgba(128, 128, 128, 0.12));
      --focus: var(--vscode-focusBorder, #111111);
      --node-bg: var(--vscode-editor-background, #ffffff);
      --mono: var(--vscode-editor-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
      --ui: var(--vscode-font-family, ui-sans-serif, system-ui, sans-serif);
      color-scheme: light dark;
    }

    * {
      box-sizing: border-box;
    }

    [hidden] {
      display: none !important;
    }

    html,
    body {
      height: 100%;
    }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--ui);
      font-size: calc(12px * var(--ui-scale));
      -webkit-font-smoothing: antialiased;
      overflow: hidden;
    }

    button,
    select {
      font: inherit;
      color: inherit;
      border-radius: 0;
    }

    button {
      background: transparent;
      border: 0;
      cursor: pointer;
    }

    button:focus-visible,
    select:focus-visible {
      outline: 1px solid var(--focus);
      outline-offset: 2px;
    }

    button:disabled {
      cursor: default;
      opacity: 0.4;
    }

    .app {
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
    }

    .tools {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      height: calc(28px * var(--ui-scale));
      flex: 0 0 calc(28px * var(--ui-scale));
      padding: 0 12px;
      border-bottom: 1px solid var(--line);
    }

    .tools-toggle {
      color: var(--muted);
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .tools-toggle:hover {
      color: var(--fg);
    }

    .tools-toggle[data-filtered="true"]::after {
      content: "";
      display: inline-block;
      width: 4px;
      height: 4px;
      margin-left: 5px;
      border-radius: 50%;
      background: var(--fg);
      vertical-align: middle;
    }

    .tools-dialect {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
    }

    .toolbar {
      border-bottom: 1px solid var(--line);
    }

    .controls {
      display: flex;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 8px;
      padding: 8px 12px 6px;
    }

    .filter {
      padding: 0 12px 8px;
    }

    .filter input {
      width: 100%;
      padding: calc(4px * var(--ui-scale)) calc(6px * var(--ui-scale));
      border: 1px solid var(--line);
      background: transparent;
      color: var(--fg);
      font-family: var(--mono);
      font-size: calc(11px * var(--ui-scale));
    }

    .filter input::placeholder {
      color: var(--muted);
    }

    .filter input:disabled {
      opacity: 0.45;
    }

    .select {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1 1 110px;
    }

    .select span {
      font-family: var(--mono);
      font-size: calc(9px * var(--ui-scale));
      letter-spacing: 0.16em;
      color: var(--muted);
    }

    .select select {
      width: 100%;
      padding: calc(4px * var(--ui-scale)) calc(6px * var(--ui-scale));
      border: 1px solid var(--line);
      background: transparent;
      color: var(--fg);
      font-family: var(--mono);
      font-size: calc(11px * var(--ui-scale));
      cursor: pointer;
    }

    .primary {
      height: calc(28px * var(--ui-scale));
      padding: 0 calc(10px * var(--ui-scale));
      border: 1px solid var(--fg);
      background: var(--fg);
      color: var(--bg);
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .primary:hover:not(:disabled) {
      opacity: 0.86;
    }

    .canvas {
      position: relative;
      flex: 1;
      min-height: 0;
      overflow: hidden;
      cursor: grab;
      background-image: radial-gradient(
        circle,
        color-mix(in srgb, var(--fg) 14%, transparent) 0.6px,
        transparent 0.6px
      );
      background-size: 22px 22px;
    }

    .canvas.grabbing {
      cursor: grabbing;
    }

    .world {
      position: absolute;
      top: 0;
      left: 0;
      transform-origin: 0 0;
    }

    .edges {
      position: absolute;
      top: 0;
      left: 0;
      overflow: visible;
      pointer-events: none;
    }

    .nodes {
      position: absolute;
      top: 0;
      left: 0;
    }

    .node {
      position: absolute;
      border: 1px solid var(--line);
      background: var(--node-bg);
      color: var(--fg);
      cursor: pointer;
      user-select: none;
    }

    .node:hover,
    .node.is-active {
      border-color: var(--fg);
    }

    .node.is-dim {
      opacity: 0.35;
    }

    .node:focus-visible {
      outline: 1px solid var(--focus);
      outline-offset: 2px;
    }

    .node header {
      display: flex;
      align-items: center;
      gap: calc(5px * var(--ui-scale));
      height: calc(36px * var(--ui-scale));
      padding: 0 calc(10px * var(--ui-scale)) 0 calc(8px * var(--ui-scale));
      border-bottom: 1px solid var(--line);
    }

    .node-toggle,
    .node-open {
      width: calc(16px * var(--ui-scale));
      height: calc(18px * var(--ui-scale));
      flex: 0 0 calc(16px * var(--ui-scale));
      padding: 0;
      color: var(--muted);
      font-family: var(--mono);
      font-size: calc(11px * var(--ui-scale));
      line-height: 1;
    }

    .node-toggle:hover,
    .node-open:hover {
      color: var(--fg);
    }

    .node.is-collapsed .fields {
      display: none;
    }

    .node.is-filtered {
      opacity: 0.18;
    }

    .node.is-active {
      opacity: 1;
    }

    .node .ns {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      letter-spacing: 0.08em;
      color: var(--muted);
    }

    .node .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--mono);
      font-size: calc(14px * var(--ui-scale));
      font-weight: 600;
      letter-spacing: 0.01em;
    }

    .node .kind {
      font-family: var(--mono);
      font-size: calc(9.5px * var(--ui-scale));
      letter-spacing: 0.12em;
      color: var(--muted);
    }

    .fields {
      margin: 0;
      padding: calc(4px * var(--ui-scale)) 0;
      list-style: none;
    }

    .field {
      display: grid;
      grid-template-columns:
        calc(40px * var(--ui-scale)) minmax(0, 1fr) auto;
      gap: calc(7px * var(--ui-scale));
      align-items: center;
      height: calc(24px * var(--ui-scale));
      padding: 0 calc(10px * var(--ui-scale));
      font-family: var(--mono);
      font-size: calc(12px * var(--ui-scale));
      line-height: calc(18px * var(--ui-scale));
      cursor: pointer;
    }

    .field:hover {
      background: var(--hover);
    }

    .field:focus-visible {
      outline: 1px solid var(--focus);
      outline-offset: -1px;
    }

    .badges {
      display: flex;
      gap: calc(3px * var(--ui-scale));
      font-size: calc(8.5px * var(--ui-scale));
      letter-spacing: 0.06em;
      color: var(--muted);
    }

    .badge-pk {
      color: var(--fg);
      font-weight: 700;
    }

    .badge-fk {
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .field .fname {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .field .ftype {
      max-width: calc(112px * var(--ui-scale));
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
      text-align: right;
    }

    .field.is-pk .fname {
      font-weight: 600;
    }

    .edge path {
      fill: none;
      stroke: var(--muted);
      stroke-width: 1.1;
      opacity: 0.65;
    }

    .edge .arrow {
      fill: var(--muted);
      opacity: 0.65;
    }

    .edge .label {
      fill: var(--muted);
      font-family: var(--mono);
      font-size: calc(9px * var(--ui-scale));
      text-anchor: middle;
      opacity: 0;
      paint-order: stroke;
      stroke: var(--bg);
      stroke-width: calc(3px * var(--ui-scale));
    }

    .edge.is-active path {
      stroke: var(--fg);
      opacity: 1;
    }

    .edge.is-active .arrow {
      fill: var(--fg);
      opacity: 1;
    }

    .edge.is-active .label {
      opacity: 1;
    }

    .edge.is-dim {
      opacity: 0.2;
    }

    .edge.is-filtered {
      opacity: 0.12;
    }

    .edge.is-active {
      opacity: 1;
    }

    .empty {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 24px;
      text-align: center;
    }

    .eyebrow {
      margin: 0;
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .hint {
      margin: 0;
      max-width: 30ch;
      font-size: calc(12px * var(--ui-scale));
      line-height: 1.6;
      color: var(--muted);
    }

    .empty-action {
      margin-top: calc(6px * var(--ui-scale));
      padding: calc(4px * var(--ui-scale)) calc(9px * var(--ui-scale));
      border: 1px solid var(--fg);
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .empty-action:hover {
      background: var(--fg);
      color: var(--bg);
    }

    .foot {
      display: flex;
      align-items: center;
      gap: calc(8px * var(--ui-scale));
      height: calc(32px * var(--ui-scale));
      flex: 0 0 calc(32px * var(--ui-scale));
      padding: 0 12px;
      border-top: 1px solid var(--line);
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      color: var(--muted);
      overflow-x: auto;
      scrollbar-width: none;
    }

    .foot::-webkit-scrollbar {
      display: none;
    }

    .foot > * {
      white-space: nowrap;
    }

    .spacer {
      flex: 1;
    }

    .quiet {
      padding: calc(2px * var(--ui-scale)) 0;
      color: var(--muted);
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      letter-spacing: 0.06em;
    }

    .quiet:hover:not(:disabled) {
      color: var(--fg);
    }

    .layout-menu {
      position: fixed;
      right: 8px;
      bottom: calc(32px * var(--ui-scale) + 8px);
      z-index: 30;
      min-width: calc(174px * var(--ui-scale));
      padding: calc(4px * var(--ui-scale));
      border: 1px solid var(--line);
      background: var(--bg);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
    }

    .layout-title {
      margin: 0;
      padding: calc(3px * var(--ui-scale)) calc(8px * var(--ui-scale))
        calc(5px * var(--ui-scale));
      color: var(--muted);
      font-family: var(--mono);
      font-size: calc(8px * var(--ui-scale));
      letter-spacing: 0.16em;
    }

    .layout-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: calc(5px * var(--ui-scale)) calc(8px * var(--ui-scale));
      color: var(--fg);
      font-family: var(--mono);
      font-size: calc(10px * var(--ui-scale));
      text-align: left;
    }

    .layout-option:hover {
      background: var(--hover);
    }

    .layout-option[aria-checked="true"]::after {
      content: "✓";
      color: var(--fg);
    }

    .layout-sep {
      height: 1px;
      margin: calc(4px * var(--ui-scale)) 0;
      background: var(--line);
    }

    .status {
      color: var(--fg);
      opacity: 0;
      transition: opacity 120ms ease;
    }

    .status[data-visible="true"] {
      opacity: 1;
    }

    .problems {
      color: var(--vscode-errorForeground, var(--fg));
    }
  </style>
</head>
<body>
  <div class="app">
    <div class="tools">
      <button class="tools-toggle" id="toolbarToggle" type="button" title="Diagram tools" aria-expanded="false" aria-controls="toolbar">⚙ Tools ▸</button>
      <span class="tools-dialect" id="dialectMeta">PostgreSQL</span>
    </div>

    <div class="toolbar" id="toolbar" hidden>
      <div class="controls">
        <label class="select" for="dialect">
          <span>DIALECT</span>
          <select id="dialect">
            <option value="postgres">PostgreSQL</option>
            <option value="mysql">MySQL</option>
            <option value="sqlite">SQLite</option>
            <option value="mssql">SQL Server</option>
          </select>
        </label>
        <button class="primary" id="generate" type="button" title="Generate SQL (Ctrl/Cmd+Enter)" disabled>Generate SQL</button>
      </div>

      <div class="filter">
        <input id="filter" type="search" placeholder="Filter tables  /" aria-label="Filter tables" autocomplete="off" spellcheck="false" disabled />
      </div>
    </div>

    <main class="canvas" id="canvas" title="Drag to pan · scroll to zoom · click a table to focus">
      <div class="empty" id="empty">
        <p class="eyebrow">No schema</p>
        <p class="hint" id="emptyHint">Open a .yeti file to see its entities and relationships.</p>
        <button class="empty-action" id="openSchema" type="button">Open a .yeti file…</button>
      </div>
      <div class="world" id="world" hidden>
        <svg class="edges" id="edges" aria-hidden="true"></svg>
        <div class="nodes" id="nodes"></div>
      </div>
    </main>

    <footer class="foot">
      <span id="meta">&mdash;</span>
      <button class="quiet problems" id="problems" type="button" hidden>0 problems</button>
      <span class="status" id="status" role="status" aria-live="polite"></span>
      <span class="spacer"></span>
      <button class="quiet" id="zoom-out" type="button" aria-label="Zoom out">&minus;</button>
      <span id="zoom">100%</span>
      <button class="quiet" id="zoom-in" type="button" aria-label="Zoom in">+</button>
      <button class="quiet" id="fit" type="button">Fit</button>
      <button class="quiet" id="layoutButton" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="layoutMenu" title="Diagram layout">Layout</button>
    </footer>

    <div class="layout-menu" id="layoutMenu" role="menu" aria-label="Diagram layout" hidden>
      <p class="layout-title">LAYOUT</p>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="elk-layered">ELK layered</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="top-down">Top down</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="left-right">Left to right</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="manual">Manual</button>
      <div class="layout-sep" role="separator"></div>
      <button class="layout-option" type="button" role="menuitem" data-action="reset">Re-arrange cards</button>
    </div>
  </div>
  <script type="module" src="${scriptUri}"></script>
</body>
</html>`;
}
