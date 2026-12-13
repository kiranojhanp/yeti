/**
 * Markup for the reusable diagram UI. The `.yeti-diagram` root keeps styles and
 * queries scoped to the component.
 */
export function diagramMarkup(): string {
  return `
<div class="yeti-diagram">
  <div class="app">
    <div class="tools">
      <button class="tools-toggle" id="yeti-toolbarToggle" type="button" title="Diagram tools" aria-expanded="false" aria-controls="yeti-toolbar">
        <span data-icon="gear"></span><span>Tools</span><span class="tools-caret" data-icon="caretRight"></span>
      </button>
      <span class="tools-dialect" id="yeti-dialectMeta">PostgreSQL</span>
    </div>

    <div class="toolbar" id="yeti-toolbar" hidden>
      <div class="controls">
        <label class="select" for="yeti-dialect">
          <span>DIALECT</span>
          <select id="yeti-dialect">
            <option value="postgres">PostgreSQL</option>
            <option value="mysql">MySQL</option>
            <option value="sqlite">SQLite</option>
            <option value="mssql">SQL Server</option>
          </select>
        </label>
        <button class="primary" id="yeti-generate" type="button" title="Generate SQL (Ctrl/Cmd+Enter)" disabled>Generate SQL</button>
      </div>

      <div class="filter">
        <input id="yeti-filter" type="search" placeholder="Filter tables  /" aria-label="Filter tables" autocomplete="off" spellcheck="false" disabled />
      </div>
    </div>

    <main class="canvas" id="yeti-canvas" title="Drag to pan · scroll to zoom · click a table to focus">
      <div class="empty" id="yeti-empty">
        <p class="eyebrow">No schema</p>
        <p class="hint" id="yeti-emptyHint">Open a .yeti file to see its entities and relationships.</p>
        <button class="empty-action icon-label" id="yeti-openSchema" type="button"><span data-icon="folderOpen"></span>Open a .yeti file…</button>
      </div>
      <div class="world" id="yeti-world" hidden>
        <svg class="edges" id="yeti-edges" role="group" aria-label="Relationships"></svg>
        <div class="nodes" id="yeti-nodes"></div>
      </div>
    </main>

    <aside class="inspector" id="yeti-inspector" hidden aria-label="Inspector">
      <div class="inspector-head">
        <strong id="yeti-inspectorTitle">Inspector</strong>
        <button class="quiet" id="yeti-inspectorClose" type="button" aria-label="Close inspector">×</button>
      </div>
      <div class="inspector-body" id="yeti-inspectorBody"></div>
    </aside>

    <footer class="foot">
      <span id="yeti-meta">&mdash;</span>
      <span id="yeti-metrics">&mdash;</span>
      <button class="quiet problems" id="yeti-problems" type="button" hidden>0 problems</button>
      <button class="quiet icon-label" id="yeti-crossingToggle" type="button" hidden aria-pressed="false" title="Highlight edge crossings"><span data-icon="eye"></span>Crossings</button>
      <span class="status" id="yeti-status" role="status" aria-live="polite"></span>
      <span class="spacer"></span>
      <button class="quiet" id="yeti-zoom-out" type="button" aria-label="Zoom out"><span data-icon="minus"></span></button>
      <span id="yeti-zoom">100%</span>
      <button class="quiet" id="yeti-zoom-in" type="button" aria-label="Zoom in"><span data-icon="plus"></span></button>
      <button class="quiet icon-label" id="yeti-fit" type="button"><span data-icon="arrowsOut"></span>Fit</button>
      <button class="quiet icon-label" id="yeti-export" type="button"><span data-icon="download"></span>Export</button>
      <button class="quiet icon-label" id="yeti-notationButton" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="yeti-notationMenu" title="Relationship symbols"><span data-icon="relation"></span>Symbols</button>
      <button class="quiet icon-label" id="yeti-layoutButton" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="yeti-layoutMenu" title="Diagram layout"><span data-icon="treeStructure"></span>Layout</button>
    </footer>

    <div class="layout-menu" id="yeti-layoutMenu" role="menu" aria-label="Diagram layout" hidden>
      <p class="layout-title">LAYOUT</p>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="snowflake"><span class="layout-option-icon" data-icon="treeStructure"></span>Snowflake</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="vertical"><span class="layout-option-icon" data-icon="rows"></span>Vertical</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="horizontal"><span class="layout-option-icon" data-icon="columns"></span>Horizontal</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="force-directed"><span class="layout-option-icon" data-icon="relation"></span>Force-directed</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-layout="manual"><span class="layout-option-icon" data-icon="hand"></span>Manual</button>
      <div class="spacing-control">
        <label for="yeti-spacing"><span>Spacing</span><output id="yeti-spacingValue">80 px</output></label>
        <input id="yeti-spacing" type="range" min="24" max="200" step="4" value="80" />
      </div>
      <div class="layout-sep" role="separator"></div>
      <button class="layout-option" type="button" role="menuitem" data-action="compare"><span class="layout-option-icon" data-icon="columns"></span>Compare layouts…</button>
      <button class="layout-option" type="button" role="menuitem" data-action="reset"><span class="layout-option-icon" data-icon="arrowsClockwise"></span>Re-arrange cards</button>
    </div>

    <div class="notation-menu" id="yeti-notationMenu" role="menu" aria-label="Relationship symbols" hidden>
      <p class="layout-title">NOTATION</p>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="true" data-notation="crows-foot">Crow’s Foot</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-notation="numeric">Numeric</button>
      <div class="layout-sep" role="separator"></div>
      <p class="layout-title">SYMBOLS</p>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-symbols="auto">On demand</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="true" data-symbols="always">Always</button>
      <button class="layout-option" type="button" role="menuitemradio" aria-checked="false" data-symbols="hidden">Hidden</button>
      <p class="notation-help" id="yeti-notationHelp">Hover or select a line to see its symbols.</p>
      <div class="notation-legend" id="yeti-notationLegend"></div>
    </div>

    <dialog class="compare-dialog" id="yeti-compareDialog" aria-labelledby="yeti-compareTitle">
      <div class="compare-head">
        <h2 id="yeti-compareTitle">Compare layouts</h2>
        <button class="quiet" id="yeti-compareClose" type="button">Close</button>
      </div>
      <p class="compare-note" id="yeti-compareNote"></p>
      <div class="compare-grid" id="yeti-compareGrid"></div>
      <p class="compare-footnote">Green marks the lowest count or area when the layouts differ. Dimensions are diagram pixels at 100% zoom.</p>
    </dialog>

    <div class="color-popover" id="yeti-colorPicker" role="dialog" aria-label="Table color" hidden>
      <p class="layout-title">TABLE COLOR</p>
      <div class="color-swatches">
        <button class="color-swatch" type="button" aria-label="Purple" aria-checked="false" data-color="var(--vscode-charts-purple, #b392f0)" style="background: var(--vscode-charts-purple, #b392f0)"></button>
        <button class="color-swatch" type="button" aria-label="Blue" aria-checked="false" data-color="var(--vscode-charts-blue, #6b7cff)" style="background: var(--vscode-charts-blue, #6b7cff)"></button>
        <button class="color-swatch" type="button" aria-label="Green" aria-checked="false" data-color="var(--vscode-charts-green, #4ec9b0)" style="background: var(--vscode-charts-green, #4ec9b0)"></button>
        <button class="color-swatch" type="button" aria-label="Orange" aria-checked="false" data-color="var(--vscode-charts-orange, #ffab70)" style="background: var(--vscode-charts-orange, #ffab70)"></button>
        <button class="color-swatch" type="button" aria-label="Red" aria-checked="false" data-color="var(--vscode-charts-red, #f97583)" style="background: var(--vscode-charts-red, #f97583)"></button>
        <button class="color-swatch" type="button" aria-label="Yellow" aria-checked="false" data-color="var(--vscode-charts-yellow, #e5c07b)" style="background: var(--vscode-charts-yellow, #e5c07b)"></button>
      </div>
      <label class="color-custom" for="yeti-colorInput">
        <span>Custom</span>
        <input id="yeti-colorInput" type="color" value="#6b7cff" />
      </label>
      <button class="layout-option" type="button" data-action="auto-color"><span class="layout-option-icon" data-icon="arrowsClockwise"></span>Auto</button>
    </div>
  </div>
</div>
`;
}
