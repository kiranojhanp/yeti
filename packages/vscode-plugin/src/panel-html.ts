export interface PanelHtmlOptions {
  cspSource: string;
  nonce: string;
}

/**
 * The Yeti panel is intentionally self-contained: inline CSS and JS, no web
 * fonts, no images, and no external resources. It should feel like part of
 * VS Code while staying strictly black, white, grey, and one rule per section.
 */
export function getPanelHtml({ cspSource, nonce }: PanelHtmlOptions): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <title>Yeti</title>
  <style>
    :root {
      --bg: var(--vscode-editor-background, #ffffff);
      --fg: var(--vscode-editor-foreground, #111111);
      --muted: var(--vscode-descriptionForeground, #6b6b6b);
      --line: var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
      --hover: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.12));
      --focus: var(--vscode-focusBorder, #111111);
      --error: var(--vscode-errorForeground, #b00020);
      --warning: var(--vscode-editorWarning-foreground, #8a5a00);
      --ui: var(--vscode-font-family, ui-sans-serif, system-ui, sans-serif);
      --mono: var(--vscode-editor-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
      --code-size: var(--vscode-editor-font-size, 12px);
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
      font-size: 13px;
      -webkit-font-smoothing: antialiased;
    }

    ::selection {
      background: var(--vscode-editor-selectionBackground, rgba(0, 0, 0, 0.14));
    }

    button {
      font: inherit;
      color: inherit;
      background: transparent;
      border: 0;
      border-radius: 0;
      cursor: pointer;
    }

    button:focus-visible {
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
      gap: 10px;
      height: 42px;
      flex: 0 0 42px;
      padding: 0 14px;
      border-bottom: 1px solid var(--line);
    }

    .brand {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.22em;
    }

    .divider {
      width: 1px;
      height: 14px;
      background: var(--line);
    }

    .file {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
    }

    .spacer {
      flex: 1;
    }

    .primary {
      padding: 4px 10px;
      border: 1px solid var(--fg);
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      line-height: 18px;
    }

    .primary:hover:not(:disabled) {
      background: var(--fg);
      color: var(--bg);
    }

    .dialects {
      display: flex;
      align-items: center;
      gap: 18px;
      height: 34px;
      flex: 0 0 34px;
      padding: 0 14px;
      border-bottom: 1px solid var(--line);
      overflow-x: auto;
      scrollbar-width: none;
    }

    .dialects::-webkit-scrollbar {
      display: none;
    }

    .dialect {
      flex: 0 0 auto;
      height: 34px;
      padding: 0;
      border-bottom: 1px solid transparent;
      font-family: var(--mono);
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .dialect:hover {
      color: var(--fg);
    }

    .dialect[aria-selected="true"] {
      color: var(--fg);
      border-bottom-color: var(--fg);
    }

    .quiet {
      padding: 3px 0;
      font-family: var(--mono);
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .quiet:hover:not(:disabled) {
      color: var(--fg);
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .surface {
      display: flex;
      flex: 1;
      min-height: 0;
      flex-direction: column;
      overflow: hidden;
    }

    .empty {
      display: flex;
      flex: 1;
      min-height: 0;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 32px;
      text-align: center;
    }

    .eyebrow {
      margin: 0;
      font-family: var(--mono);
      font-size: 10px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .hint {
      margin: 0;
      max-width: 38ch;
      font-size: 12px;
      line-height: 1.6;
      color: var(--muted);
    }

    .code {
      display: grid;
      grid-template-columns: max-content minmax(0, 1fr);
      align-content: start;
      flex: 1;
      min-height: 0;
      overflow: auto;
      font-family: var(--mono);
      font-size: var(--code-size);
      line-height: 1.65;
      tab-size: 2;
    }

    .gutter,
    .source {
      margin: 0;
      padding-top: 12px;
      padding-bottom: 12px;
    }

    .gutter {
      position: sticky;
      left: 0;
      z-index: 1;
      padding-right: 12px;
      padding-left: 14px;
      text-align: right;
      color: var(--vscode-editorLineNumber-foreground, var(--muted));
      background: var(--bg);
      border-right: 1px solid var(--line);
      user-select: none;
    }

    .source {
      padding-right: 18px;
      padding-left: 16px;
      white-space: pre;
      color: var(--fg);
    }

    .source:focus-visible {
      outline: 1px solid var(--focus);
      outline-offset: -3px;
    }

    .problems {
      flex: 1;
      min-height: 0;
      overflow: auto;
      padding: 10px 14px 10px;
      border-top: 1px solid var(--line);
    }

    .problems-note {
      margin: 0;
      font-family: var(--mono);
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .problems-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 6px;
    }

    .problems ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .problem {
      display: grid;
      grid-template-columns: 54px minmax(0, 1fr);
      gap: 10px;
      width: 100%;
      padding: 7px 0;
      text-align: left;
      border-bottom: 1px solid transparent;
    }

    .problem:hover {
      border-bottom-color: var(--line);
    }

    .problem:last-child {
      border-bottom: 0;
    }

    .severity {
      font-family: var(--mono);
      font-size: 9px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .severity[data-severity="error"] {
      color: var(--error);
    }

    .severity[data-severity="warning"] {
      color: var(--warning);
    }

    .problem-body {
      min-width: 0;
    }

    .problem-message {
      display: block;
      font-size: 12px;
      line-height: 1.5;
      color: var(--fg);
    }

    .problem-where {
      display: block;
      margin-top: 2px;
      font-family: var(--mono);
      font-size: 10px;
      color: var(--muted);
    }

    .foot {
      display: flex;
      align-items: center;
      gap: 16px;
      height: 36px;
      flex: 0 0 36px;
      padding: 0 14px;
      border-top: 1px solid var(--line);
      font-family: var(--mono);
      font-size: 10px;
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

    .status {
      color: var(--fg);
      opacity: 0;
      transition: opacity 120ms ease;
    }

    .status[data-visible="true"] {
      opacity: 1;
    }
  </style>
</head>
<body>
  <div class="app">
    <header class="bar">
      <span class="brand">YETI</span>
      <span class="divider" aria-hidden="true"></span>
      <span class="file" id="file">No .yeti file</span>
      <span class="spacer"></span>
      <button class="primary" id="generate" type="button" title="Generate SQL (Ctrl/Cmd+Enter)">
        Generate
      </button>
    </header>

    <div class="dialects" role="tablist" aria-label="SQL dialect">
      <button class="dialect" type="button" role="tab" data-dialect="postgres" aria-selected="true">Postgres</button>
      <button class="dialect" type="button" role="tab" data-dialect="mysql" aria-selected="false">MySQL</button>
      <button class="dialect" type="button" role="tab" data-dialect="sqlite" aria-selected="false">SQLite</button>
      <button class="dialect" type="button" role="tab" data-dialect="mssql" aria-selected="false">SQL Server</button>
      <span class="spacer"></span>
      <button class="quiet" type="button" id="problemToggle" aria-expanded="false" aria-controls="problems" hidden>
        Problems <span id="problemCount">0</span>
      </button>
    </div>

    <main class="surface">
      <section class="empty" id="empty">
        <p class="eyebrow" id="emptyLabel">No output</p>
        <p class="hint" id="emptyHint">Open a .yeti file, then generate SQL.</p>
      </section>

      <div class="code" id="code" hidden>
        <pre class="gutter" id="gutter" aria-hidden="true"></pre>
        <pre class="source" id="source" tabindex="0" aria-label="Generated SQL"></pre>
      </div>

      <section class="problems" id="problems" aria-label="Problems" hidden>
        <div class="problems-head">
          <p class="problems-note" id="problemsNote">Fix these before generating SQL.</p>
          <button class="quiet" type="button" data-action="showProblems">Open Problems</button>
        </div>
        <ul id="problemList"></ul>
      </section>
    </main>

    <footer class="foot">
      <span id="meta">&mdash;</span>
      <span class="spacer"></span>
      <span class="status" id="status" role="status" aria-live="polite"></span>
      <button class="quiet" type="button" id="copy" data-action="copy" disabled>Copy</button>
      <button class="quiet" type="button" id="save" data-action="save" disabled>Save&hellip;</button>
      <button class="quiet" type="button" id="open" data-action="open" disabled>Open in editor</button>
    </footer>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();

    const state = {
      dialect: "postgres",
      fileName: null,
      filePath: null,
      dirty: false,
      hasEditor: false,
      sql: null,
      errors: [],
      generating: false,
      generationError: null
    };

    let problemsExpanded = false;
    let statusTimer = null;

    const $ = function (id) {
      return document.getElementById(id);
    };

    const tabs = Array.prototype.slice.call(
      document.querySelectorAll("[data-dialect]")
    );

    window.addEventListener("message", function (event) {
      const message = event.data;
      if (!message || typeof message.type !== "string") return;

      if (message.type === "state") {
        const next = message.state || {};
        if (
          Array.isArray(next.errors) &&
          next.errors.length > 0 &&
          state.errors.length === 0
        ) {
          problemsExpanded = true;
        }
        Object.assign(state, next);
        render();
        return;
      }

      if (message.type === "toast") {
        flash(message.message);
      }
    });

    window.addEventListener("keydown", function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        generate();
      }
    });

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        if (tab.dataset.dialect === state.dialect) return;
        state.generating = true;
        render();
        vscode.postMessage({
          type: "selectDialect",
          dialect: tab.dataset.dialect
        });
      });
    });

    $("generate").addEventListener("click", generate);
    $("problemToggle").addEventListener("click", function () {
      problemsExpanded = !problemsExpanded;
      render();
    });

    document.querySelectorAll("[data-action]").forEach(function (button) {
      button.addEventListener("click", function () {
        vscode.postMessage({ type: button.dataset.action });
      });
    });

    function generate() {
      if (state.generating) return;
      state.generating = true;
      render();
      vscode.postMessage({ type: "generate" });
    }

    function render() {
      const hasErrors = state.errors.length > 0;
      const hasSql = typeof state.sql === "string";
      const fileLabel = state.fileName
        ? state.fileName + (state.dirty ? " *" : "")
        : "No .yeti file";

      $("file").textContent = fileLabel;
      $("file").title = state.filePath || "";
      $("file").classList.toggle("dirty", Boolean(state.dirty));

      tabs.forEach(function (tab) {
        tab.setAttribute(
          "aria-selected",
          String(tab.dataset.dialect === state.dialect)
        );
      });

      $("generate").disabled = state.generating;
      $("generate").textContent = state.generating
        ? "Generating"
        : "Generate";

      $("code").hidden = !hasSql;
      $("source").textContent = hasSql ? state.sql : "";
      $("gutter").textContent = hasSql
        ? Array.from({ length: countLines(state.sql) }, function (_, index) {
            return String(index + 1);
          }).join("\\n")
        : "";

      $("empty").hidden = hasSql || (hasErrors && problemsExpanded);
      if (!hasSql && !(hasErrors && problemsExpanded)) {
        $("emptyLabel").textContent = state.generating
          ? "Generating"
          : state.generationError
            ? "Generation failed"
            : hasErrors
              ? "Generation blocked"
              : state.hasEditor
                ? "No output yet"
                : "No schema open";
        $("emptyHint").textContent = state.generating
          ? "Compiling the active schema."
          : state.generationError
            ? state.generationError
            : hasErrors
              ? state.errors.length +
                (state.errors.length === 1
                  ? " problem must be fixed"
                  : " problems must be fixed") +
                " before SQL can be generated."
              : state.hasEditor
                ? "Press Generate to compile the active schema."
                : "Open a .yeti file, then generate SQL.";
      }

      $("problemCount").textContent = String(state.errors.length);
      $("problemsNote").textContent =
        state.errors.length === 1
          ? "Fix 1 problem before generating SQL."
          : "Fix " +
            state.errors.length +
            " problems before generating SQL.";
      $("problemToggle").hidden = !hasErrors;
      $("problemToggle").setAttribute(
        "aria-expanded",
        String(problemsExpanded)
      );
      $("problems").hidden = !hasErrors || !problemsExpanded;
      renderProblems();

      const lines = hasSql ? countLines(state.sql) : 0;
      const bytes = hasSql ? byteLength(state.sql) : 0;
      $("meta").textContent = hasSql
        ? lines + (lines === 1 ? " line" : " lines") + " \\u00b7 " + formatBytes(bytes)
        : state.dirty
          ? "Unsaved changes"
          : "\\u2014";

      ["copy", "save", "open"].forEach(function (id) {
        $(id).disabled = !hasSql;
      });
    }

    function renderProblems() {
      const list = $("problemList");
      list.textContent = "";

      state.errors.forEach(function (error) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "problem";
        button.disabled = !error.line;

        const severity = document.createElement("span");
        severity.className = "severity";
        severity.dataset.severity = error.severity || "error";
        severity.textContent = error.severity || "error";

        const body = document.createElement("span");
        body.className = "problem-body";

        const message = document.createElement("span");
        message.className = "problem-message";
        message.textContent = error.message;

        const where = document.createElement("span");
        where.className = "problem-where";
        const location = error.file
          ? error.line
            ? error.file + ":" + error.line + ":" + error.column
            : error.file
          : error.line
            ? "line " + error.line + ":" + error.column
            : "generator";
        where.textContent = error.code
          ? location + " \\u00b7 " + error.code
          : location;

        body.appendChild(message);
        body.appendChild(where);
        button.appendChild(severity);
        button.appendChild(body);

        if (error.line) {
          button.title = "Reveal in editor";
          button.addEventListener("click", function () {
            vscode.postMessage({
              type: "reveal",
              line: error.line,
              column: error.column || 1
            });
          });
        }

        item.appendChild(button);
        list.appendChild(item);
      });
    }

    function flash(text) {
      const element = $("status");
      element.textContent = text;
      element.dataset.visible = "true";
      if (statusTimer) window.clearTimeout(statusTimer);
      statusTimer = window.setTimeout(function () {
        element.dataset.visible = "false";
      }, 1600);
    }

    function countLines(value) {
      if (!value) return 0;
      return value.split("\\n").length;
    }

    function byteLength(value) {
      return new TextEncoder().encode(value).length;
    }

    function formatBytes(value) {
      if (value < 1024) return value + " B";
      return (value / 1024).toFixed(1) + " KB";
    }

    render();
    vscode.postMessage({ type: "ready" });
  </script>
</body>
</html>`;
}
