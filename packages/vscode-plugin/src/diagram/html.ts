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
      font-size: 12px;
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

    .bar {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 36px;
      flex: 0 0 36px;
      padding: 0 12px;
      border-bottom: 1px solid var(--line);
    }

    .brand {
      font-family: var(--mono);
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.22em;
    }

    .divider {
      width: 1px;
      height: 12px;
      background: var(--line);
    }

    .file {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--mono);
      font-size: 10px;
      color: var(--muted);
    }

    .controls {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      padding: 8px 12px 6px;
    }

    .filter {
      padding: 0 12px 8px;
      border-bottom: 1px solid var(--line);
    }

    .filter input {
      width: 100%;
      padding: 4px 6px;
      border: 1px solid var(--line);
      background: transparent;
      color: var(--fg);
      font-family: var(--mono);
      font-size: 10px;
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
      flex: 1;
    }

    .select span {
      font-family: var(--mono);
      font-size: 8px;
      letter-spacing: 0.16em;
      color: var(--muted);
    }

    .select select {
      width: 100%;
      padding: 4px 6px;
      border: 1px solid var(--line);
      background: transparent;
      color: var(--fg);
      font-family: var(--mono);
      font-size: 10px;
      cursor: pointer;
    }

    .primary {
      height: 26px;
      padding: 0 10px;
      border: 1px solid var(--fg);
      background: var(--fg);
      color: var(--bg);
      font-family: var(--mono);
      font-size: 9px;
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
      width: 236px;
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
      gap: 5px;
      padding: 7px 8px 7px 6px;
      border-bottom: 1px solid var(--line);
    }

    .node-toggle,
    .node-open {
      width: 14px;
      height: 16px;
      flex: 0 0 14px;
      padding: 0;
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10px;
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
      font-size: 8px;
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
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.01em;
    }

    .node .kind {
      font-family: var(--mono);
      font-size: 8px;
      letter-spacing: 0.12em;
      color: var(--muted);
    }

    .fields {
      margin: 0;
      padding: 3px 0;
      list-style: none;
    }

    .field {
      display: grid;
      grid-template-columns: 34px minmax(0, 1fr) auto;
      gap: 6px;
      align-items: baseline;
      padding: 2px 9px;
      font-family: var(--mono);
      font-size: 9.5px;
      line-height: 15px;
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
      gap: 3px;
      font-size: 7px;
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
      max-width: 92px;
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
      font-size: 8px;
      text-anchor: middle;
      opacity: 0;
      paint-order: stroke;
      stroke: var(--bg);
      stroke-width: 3px;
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
      font-size: 9px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .hint {
      margin: 0;
      max-width: 30ch;
      font-size: 11px;
      line-height: 1.6;
      color: var(--muted);
    }

    .empty-action {
      margin-top: 6px;
      padding: 4px 9px;
      border: 1px solid var(--fg);
      font-family: var(--mono);
      font-size: 9px;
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
      gap: 8px;
      height: 30px;
      flex: 0 0 30px;
      padding: 0 12px;
      border-top: 1px solid var(--line);
      font-family: var(--mono);
      font-size: 9px;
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
      padding: 2px 0;
      color: var(--muted);
      font-family: var(--mono);
      font-size: 9px;
      letter-spacing: 0.06em;
    }

    .quiet:hover:not(:disabled) {
      color: var(--fg);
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
    <header class="bar">
      <span class="brand">YETI</span>
      <span class="divider" aria-hidden="true"></span>
      <span class="file" id="file">No schema</span>
    </header>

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
      <button class="quiet" id="reset" type="button">Reset</button>
    </footer>
  </div>
  <script type="module" src="${scriptUri}"></script>
</body>
</html>`;
}
