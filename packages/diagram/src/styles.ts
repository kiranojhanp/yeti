/**
 * Styles for the reusable diagram UI. Every selector is scoped under
 * `.yeti-diagram` so the UI can be embedded in any host page.
 */
export const DIAGRAM_STYLES = `
  .yeti-diagram {
        --ui-scale: 1;
        --bg: var(--vscode-sideBar-background, var(--vscode-editor-background, #ffffff));
        --fg: var(--vscode-sideBar-foreground, var(--vscode-editor-foreground, #111111));
        --muted: var(--vscode-descriptionForeground, #6b6b6b);
        --line: var(--vscode-panel-border, rgba(128, 128, 128, 0.35));
        --hover: var(--vscode-list-hoverBackground, rgba(128, 128, 128, 0.12));
        --focus: var(--vscode-focusBorder, #111111);
        --node-bg: var(--vscode-editor-background, #ffffff);
        --node-accent: var(--vscode-charts-blue, #6b7cff);
        --edge: color-mix(in srgb, var(--vscode-charts-blue, #6b7cff) 70%,
            var(--fg));
        --mono: var(--yeti-mono-font, var(--vscode-editor-font-family, ui-monospace, SFMono-Regular, Menlo, monospace));
        --ui: var(--yeti-ui-font, var(--vscode-font-family, ui-sans-serif, system-ui, sans-serif));
        color-scheme: light dark;
      }

  .yeti-diagram * {
        box-sizing: border-box;
      }

  .yeti-diagram [hidden] {
        display: none !important;
      }

  .yeti-diagram {
        height: 100%;
        margin: 0;
        background: var(--bg);
        color: var(--fg);
        font-family: var(--ui);
        font-size: calc(12px * var(--ui-scale));
        -webkit-font-smoothing: antialiased;
        overflow: hidden;
      }

  .yeti-diagram button, .yeti-diagram select {
        font: inherit;
        color: inherit;
        border-radius: 0;
      }

  .yeti-diagram button {
        background: transparent;
        border: 0;
        cursor: pointer;
      }

  .yeti-diagram button:focus-visible, .yeti-diagram select:focus-visible {
        outline: 1px solid var(--focus);
        outline-offset: 2px;
      }

  .yeti-diagram button:disabled {
        cursor: default;
        opacity: 0.4;
      }

  .yeti-diagram [data-icon] {
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

  .yeti-diagram [data-icon] svg {
        width: 1em;
        height: 1em;
      }

  .yeti-diagram .icon-label {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }

  .yeti-diagram .icon-label svg {
        width: 12px;
        height: 12px;
      }

  .yeti-diagram .app {
        display: flex;
        position: relative;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
      }

  .yeti-diagram .tools {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        height: calc(28px * var(--ui-scale));
        flex: 0 0 calc(28px * var(--ui-scale));
        padding: 0 12px;
        border-bottom: 1px solid var(--line);
      }

  .yeti-diagram .tools-toggle {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

  .yeti-diagram .tools-toggle svg {
        width: 12px;
        height: 12px;
      }

  .yeti-diagram .tools-caret svg {
        width: 9px;
        height: 9px;
      }

  .yeti-diagram .tools-toggle:hover {
        color: var(--fg);
      }

  .yeti-diagram .tools-toggle[data-filtered="true"]::after {
        content: "";
        display: inline-block;
        width: 4px;
        height: 4px;
        margin-left: 5px;
        border-radius: 50%;
        background: var(--fg);
        vertical-align: middle;
      }

  .yeti-diagram .tools-dialect {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
      }

  .yeti-diagram .toolbar {
        border-bottom: 1px solid var(--line);
      }

  .yeti-diagram .controls {
        display: flex;
        align-items: flex-end;
        flex-wrap: wrap;
        gap: 8px;
        padding: 8px 12px 6px;
      }

  .yeti-diagram .filter {
        padding: 0 12px 8px;
      }

  .yeti-diagram .filter input {
        width: 100%;
        padding: calc(4px * var(--ui-scale)) calc(6px * var(--ui-scale));
        border: 1px solid var(--line);
        background: transparent;
        color: var(--fg);
        font-family: var(--mono);
        font-size: calc(11px * var(--ui-scale));
      }

  .yeti-diagram .filter input::placeholder {
        color: var(--muted);
      }

  .yeti-diagram .filter input:disabled {
        opacity: 0.45;
      }

  .yeti-diagram .select {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        flex: 1 1 110px;
      }

  .yeti-diagram .select span {
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
        letter-spacing: 0.16em;
        color: var(--muted);
      }

  .yeti-diagram .select select {
        width: 100%;
        padding: calc(4px * var(--ui-scale)) calc(6px * var(--ui-scale));
        border: 1px solid var(--line);
        background: transparent;
        color: var(--fg);
        font-family: var(--mono);
        font-size: calc(11px * var(--ui-scale));
        cursor: pointer;
      }

  .yeti-diagram .primary {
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

  .yeti-diagram .primary:hover:not(:disabled) {
        opacity: 0.86;
      }

  .yeti-diagram .canvas {
        position: relative;
        flex: 1;
        min-height: 0;
        overflow: hidden;
        cursor: grab;
        background-image: radial-gradient(
          circle,
          color-mix(in srgb, var(--fg) 10%, transparent) 0.6px,
          transparent 0.6px
        );
        background-size: 22px 22px;
      }

  .yeti-diagram .canvas.grabbing {
        cursor: grabbing;
      }

  .yeti-diagram .world {
        position: absolute;
        top: 0;
        left: 0;
        transform-origin: 0 0;
      }

  .yeti-diagram .edges {
        position: absolute;
        top: 0;
        left: 0;
        overflow: visible;
        pointer-events: none;
      }

  .yeti-diagram .nodes {
        position: absolute;
        top: 0;
        left: 0;
      }

  .yeti-diagram .node {
        position: absolute;
        overflow: hidden;
        border: 1px solid color-mix(in srgb, var(--node-accent) 38%, var(--line));
        border-radius: 6px;
        background: var(--node-bg);
        color: var(--fg);
        cursor: pointer;
        user-select: none;
        box-shadow:
          0 1px 2px rgba(0, 0, 0, 0.08),
          0 8px 22px rgba(0, 0, 0, 0.07);
      }

  .yeti-diagram .node:hover, .yeti-diagram .node.is-active {
        border-color: color-mix(in srgb, var(--node-accent) 75%, var(--fg));
      }

  .yeti-diagram .node.is-active {
        box-shadow:
          0 0 0 1px color-mix(in srgb, var(--node-accent) 65%, transparent),
          0 10px 26px rgba(0, 0, 0, 0.12);
      }

  .yeti-diagram .node.is-dim {
        opacity: 0.32;
      }

  .yeti-diagram .node:focus-visible {
        outline: 1px solid var(--focus);
        outline-offset: 2px;
      }

  .yeti-diagram .node header {
        display: flex;
        align-items: center;
        gap: calc(5px * var(--ui-scale));
        height: calc(36px * var(--ui-scale));
        padding: 0 calc(10px * var(--ui-scale)) 0 calc(8px * var(--ui-scale));
        border-bottom: 1px solid
          color-mix(in srgb, var(--node-accent) 30%, var(--line));
        background: color-mix(in srgb, var(--node-accent) 28%, var(--node-bg));
      }

  .yeti-diagram .node-toggle, .yeti-diagram .node-open {
        width: calc(16px * var(--ui-scale));
        height: calc(18px * var(--ui-scale));
        flex: 0 0 calc(16px * var(--ui-scale));
        padding: 0;
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(11px * var(--ui-scale));
        line-height: 1;
      }

  .yeti-diagram .node-toggle:hover, .yeti-diagram .node-open:hover {
        color: var(--fg);
      }

  .yeti-diagram .node-color {
        width: calc(12px * var(--ui-scale));
        height: calc(12px * var(--ui-scale));
        flex: 0 0 calc(12px * var(--ui-scale));
        padding: 0;
        border: 1px solid color-mix(in srgb, var(--fg) 25%, transparent);
        border-radius: 50%;
        background: var(--node-accent);
      }

  .yeti-diagram .node-color:hover,
  .yeti-diagram .node-color:focus-visible {
        outline: 1px solid var(--focus);
        outline-offset: 2px;
      }

  .yeti-diagram .node.is-collapsed .fields {
        display: none;
      }

  .yeti-diagram .node.is-filtered {
        opacity: 0.18;
      }

  .yeti-diagram .node.is-active {
        opacity: 1;
      }

  .yeti-diagram .node .ns {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: var(--mono);
        font-size: calc(9.5px * var(--ui-scale));
        letter-spacing: 0.06em;
        color: color-mix(in srgb, var(--fg) 55%, transparent);
      }

  .yeti-diagram .node .name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: var(--ui);
        font-size: calc(14px * var(--ui-scale));
        font-weight: 600;
        letter-spacing: 0.01em;
      }

  .yeti-diagram .node .kind {
        font-family: var(--mono);
        font-size: calc(9.5px * var(--ui-scale));
        letter-spacing: 0.12em;
        color: var(--muted);
      }

  .yeti-diagram .fields {
        margin: 0;
        padding: 0;
        list-style: none;
      }

  .yeti-diagram .field {
        display: grid;
        grid-template-columns:
          calc(22px * var(--ui-scale)) minmax(0, 1fr) auto;
        gap: calc(6px * var(--ui-scale));
        align-items: center;
        height: calc(24px * var(--ui-scale));
        padding: 0 calc(9px * var(--ui-scale));
        border-bottom: 1px solid
          color-mix(in srgb, var(--line) 55%, transparent);
        font-family: var(--mono);
        font-size: calc(12px * var(--ui-scale));
        line-height: calc(18px * var(--ui-scale));
        cursor: pointer;
      }

  .yeti-diagram .field:last-child {
        border-bottom: 0;
      }

  .yeti-diagram .field:hover {
        background: var(--hover);
      }

  .yeti-diagram .field:focus-visible {
        outline: 1px solid var(--focus);
        outline-offset: -1px;
      }

  .yeti-diagram .ficon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: calc(18px * var(--ui-scale));
        color: color-mix(in srgb, var(--fg) 45%, transparent);
      }

  .yeti-diagram .ficon svg {
        width: calc(14px * var(--ui-scale));
        height: calc(14px * var(--ui-scale));
      }

  .yeti-diagram .ficon.is-pk {
        color: color-mix(in srgb, var(--node-accent) 60%, var(--fg));
      }

  .yeti-diagram .ficon.is-fk {
        color: color-mix(in srgb, var(--fg) 55%, transparent);
      }

  .yeti-diagram .fname-wrap {
        display: flex;
        align-items: center;
        gap: calc(4px * var(--ui-scale));
        min-width: 0;
      }

  .yeti-diagram .fname-wrap .fname {
        min-width: 0;
      }

  .yeti-diagram .key-tag {
        flex: 0 0 auto;
        padding: 0 calc(3px * var(--ui-scale));
        border: 1px solid var(--line);
        border-radius: 3px;
        font-family: var(--mono);
        font-size: calc(7px * var(--ui-scale));
        font-weight: 600;
        line-height: 1.5;
        letter-spacing: 0.04em;
      }

  .yeti-diagram .key-tag.pk {
        color: color-mix(in srgb, var(--node-accent) 65%, var(--fg));
        border-color: color-mix(in srgb, var(--node-accent) 45%, var(--line));
      }

  .yeti-diagram .key-tag.fk {
        color: color-mix(in srgb, var(--fg) 55%, transparent);
        border-color: var(--line);
      }

  .yeti-diagram .field .fname {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

  .yeti-diagram .field .ftype {
        max-width: calc(104px * var(--ui-scale));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: color-mix(in srgb, var(--fg) 50%, transparent);
        font-size: calc(10.5px * var(--ui-scale));
        text-align: right;
      }

  .yeti-diagram .field.is-pk .fname {
        font-weight: 600;
      }

  .yeti-diagram .field.is-traced {
        background: color-mix(in srgb, var(--node-accent) 22%, transparent);
      }

  .yeti-diagram .edge .wire {
        fill: none;
        stroke: var(--edge);
        stroke-width: 1.4;
        stroke-linecap: round;
        stroke-linejoin: round;
        opacity: 0.6;
      }

  .yeti-diagram .edge .hit {
        fill: none;
        stroke: transparent;
        stroke-width: 13;
        pointer-events: stroke;
      }

  .yeti-diagram .edge .cardinalities {
        color: var(--edge);
      }

  .yeti-diagram .edge .cardinalities path,
  .yeti-diagram .edge .cardinalities circle {
        fill: none;
        stroke: currentColor;
      }

  .yeti-diagram .edge .cardinalities circle {
        fill: var(--bg);
      }

  .yeti-diagram .edge .cardinality-label {
        fill: var(--muted);
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
        text-anchor: middle;
        paint-order: stroke;
        stroke: var(--bg);
        stroke-width: calc(3px * var(--ui-scale));
      }

  .yeti-diagram .edge.is-active .wire {
        stroke: color-mix(in srgb, var(--node-accent) 70%, var(--edge));
        stroke-width: 2;
        opacity: 1;
      }

  .yeti-diagram .edge.is-active .cardinalities {
        color: color-mix(in srgb, var(--node-accent) 70%, var(--edge));
      }

  .yeti-diagram .world[data-symbols="hidden"] .edge .cardinalities {
        display: none;
      }

  .yeti-diagram .world[data-symbols="auto"] .edge:not(.is-active) .cardinalities {
        display: none;
      }

  .yeti-diagram .edge:focus,
  .yeti-diagram .edge:focus-visible {
        outline: none;
      }

  .yeti-diagram .edge:focus-visible .wire {
        stroke: color-mix(in srgb, var(--node-accent) 70%, var(--edge));
        stroke-width: 2;
        opacity: 1;
      }

  .yeti-diagram .edge.is-dim {
        opacity: 0.2;
      }

  .yeti-diagram .edge.is-filtered {
        opacity: 0.12;
      }

  .yeti-diagram .edge.is-active {
        opacity: 1;
      }

  .yeti-diagram .empty {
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

  .yeti-diagram .eyebrow {
        margin: 0;
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
        letter-spacing: 0.18em;
        text-transform: uppercase;
        color: var(--muted);
      }

  .yeti-diagram .hint {
        margin: 0;
        max-width: 30ch;
        font-size: calc(12px * var(--ui-scale));
        line-height: 1.6;
        color: var(--muted);
      }

  .yeti-diagram .empty-action {
        margin-top: calc(6px * var(--ui-scale));
        padding: calc(4px * var(--ui-scale)) calc(9px * var(--ui-scale));
        border: 1px solid var(--fg);
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

  .yeti-diagram .empty-action:hover {
        background: var(--fg);
        color: var(--bg);
      }

  .yeti-diagram .foot {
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

  .yeti-diagram .foot::-webkit-scrollbar {
        display: none;
      }

  .yeti-diagram .foot > * {
        white-space: nowrap;
      }

  .yeti-diagram .spacer {
        flex: 1;
      }

  .yeti-diagram .quiet {
        padding: calc(2px * var(--ui-scale)) 0;
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
        letter-spacing: 0.06em;
      }

  .yeti-diagram .quiet:hover:not(:disabled) {
        color: var(--fg);
      }

  .yeti-diagram .layout-menu {
        position: absolute;
        right: 8px;
        bottom: calc(32px * var(--ui-scale) + 8px);
        z-index: 30;
        min-width: calc(174px * var(--ui-scale));
        padding: calc(4px * var(--ui-scale));
        border: 1px solid var(--line);
        background: var(--bg);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
      }

  .yeti-diagram .layout-title {
        margin: 0;
        padding: calc(3px * var(--ui-scale)) calc(8px * var(--ui-scale))
          calc(5px * var(--ui-scale));
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(8px * var(--ui-scale));
        letter-spacing: 0.16em;
      }

  .yeti-diagram .layout-option {
        display: flex;
        align-items: center;
        gap: calc(7px * var(--ui-scale));
        width: 100%;
        padding: calc(5px * var(--ui-scale)) calc(8px * var(--ui-scale));
        color: var(--fg);
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
        text-align: left;
      }

  .yeti-diagram .layout-option-icon {
        display: inline-flex;
        width: calc(16px * var(--ui-scale));
        justify-content: center;
      }

  .yeti-diagram .layout-option-icon svg {
        width: calc(13px * var(--ui-scale));
        height: calc(13px * var(--ui-scale));
      }

  .yeti-diagram .layout-option:hover {
        background: var(--hover);
      }

  .yeti-diagram .layout-option[aria-checked="true"]::after {
        content: "✓";
        margin-left: auto;
        color: var(--fg);
      }

  .yeti-diagram .color-popover {
        position: absolute;
        z-index: 40;
        width: calc(196px * var(--ui-scale));
        padding: calc(4px * var(--ui-scale));
        border: 1px solid var(--line);
        background: var(--bg);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
      }

  .yeti-diagram .color-swatches {
        display: flex;
        flex-wrap: wrap;
        gap: calc(6px * var(--ui-scale));
        padding: calc(4px * var(--ui-scale)) calc(8px * var(--ui-scale))
          calc(8px * var(--ui-scale));
      }

  .yeti-diagram .color-swatch {
        width: calc(18px * var(--ui-scale));
        height: calc(18px * var(--ui-scale));
        padding: 0;
        border: 1px solid color-mix(in srgb, var(--fg) 20%, transparent);
        border-radius: 50%;
      }

  .yeti-diagram .color-swatch[aria-checked="true"] {
        outline: 2px solid var(--focus);
        outline-offset: 1px;
      }

  .yeti-diagram .color-custom {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: calc(4px * var(--ui-scale)) calc(8px * var(--ui-scale));
        color: var(--fg);
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
      }

  .yeti-diagram .color-custom input {
        width: calc(30px * var(--ui-scale));
        height: calc(20px * var(--ui-scale));
        padding: 0;
        border: 1px solid var(--line);
        background: transparent;
      }

  .yeti-diagram .layout-sep {
        height: 1px;
        margin: calc(4px * var(--ui-scale)) 0;
        background: var(--line);
      }

  .yeti-diagram .status {
        color: var(--fg);
        opacity: 0;
        transition: opacity 120ms ease;
      }

  .yeti-diagram .status[data-visible="true"] {
        opacity: 1;
      }

  .yeti-diagram .problems {
        color: var(--vscode-errorForeground, var(--fg));
      }

  .yeti-diagram #yeti-metrics {
        color: var(--muted);
        white-space: nowrap;
      }

  .yeti-diagram .inspector {
        position: absolute;
        top: calc(28px * var(--ui-scale));
        right: 0;
        bottom: calc(32px * var(--ui-scale));
        z-index: 20;
        width: calc(260px * var(--ui-scale));
        overflow: auto;
        padding: calc(8px * var(--ui-scale));
        border-left: 1px solid var(--line);
        background: var(--bg);
        box-shadow: -8px 0 24px rgba(0, 0, 0, 0.12);
      }

  .yeti-diagram .inspector-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-bottom: calc(6px * var(--ui-scale));
        border-bottom: 1px solid var(--line);
      }

  .yeti-diagram .inspector-head strong {
        overflow: hidden;
        font-family: var(--mono);
        font-size: calc(11px * var(--ui-scale));
        text-overflow: ellipsis;
        white-space: nowrap;
      }

  .yeti-diagram .inspector-body h3 {
        margin: calc(10px * var(--ui-scale)) 0 calc(4px * var(--ui-scale));
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
        letter-spacing: 0.12em;
        text-transform: uppercase;
      }

  .yeti-diagram .inspector-sub {
        margin: calc(6px * var(--ui-scale)) 0;
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
        word-break: break-word;
      }

  .yeti-diagram .inspector-item {
        display: flex;
        flex-direction: column;
        gap: 2px;
        width: 100%;
        padding: calc(5px * var(--ui-scale));
        border: 1px solid var(--line);
        margin-bottom: calc(4px * var(--ui-scale));
        text-align: left;
      }

  .yeti-diagram .inspector-item:hover {
        background: var(--hover);
      }

  .yeti-diagram .inspector-item strong {
        font-family: var(--mono);
        font-size: calc(11px * var(--ui-scale));
      }

  .yeti-diagram .inspector-item span,
  .yeti-diagram .inspector-between,
  .yeti-diagram .inspector-field {
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
      }

  .yeti-diagram .inspector-between {
        margin: calc(2px * var(--ui-scale)) 0 calc(4px * var(--ui-scale));
        text-align: center;
      }

  .yeti-diagram .inspector-field {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        padding: calc(2px * var(--ui-scale)) calc(4px * var(--ui-scale));
      }

  .yeti-diagram .inspector-empty {
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(10px * var(--ui-scale));
      }

  .yeti-diagram .notation-menu {
        position: absolute;
        right: 8px;
        bottom: calc(32px * var(--ui-scale) + 8px);
        z-index: 30;
        width: calc(228px * var(--ui-scale));
        padding: calc(4px * var(--ui-scale));
        border: 1px solid var(--line);
        background: var(--bg);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
      }

  .yeti-diagram .spacing-control {
        display: flex;
        flex-direction: column;
        gap: calc(3px * var(--ui-scale));
        padding: calc(5px * var(--ui-scale)) calc(8px * var(--ui-scale));
      }

  .yeti-diagram .spacing-control label {
        display: flex;
        align-items: center;
        justify-content: space-between;
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

  .yeti-diagram .spacing-control input[type="range"] {
        width: 100%;
        accent-color: var(--fg);
      }

  .yeti-diagram .spacing-control input[type="range"]:disabled {
        opacity: 0.4;
      }

  .yeti-diagram .notation-help {
        margin: calc(5px * var(--ui-scale)) calc(8px * var(--ui-scale));
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
        line-height: 1.45;
      }

  .yeti-diagram .notation-legend {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: calc(3px * var(--ui-scale)) calc(8px * var(--ui-scale));
        padding: 0 calc(8px * var(--ui-scale)) calc(4px * var(--ui-scale));
      }

  .yeti-diagram .legend-row {
        display: flex;
        align-items: center;
        gap: calc(4px * var(--ui-scale));
        color: var(--muted);
        font-family: var(--mono);
        font-size: calc(9px * var(--ui-scale));
        white-space: nowrap;
      }

  .yeti-diagram .legend-row svg {
        width: calc(28px * var(--ui-scale));
        height: calc(18px * var(--ui-scale));
      }

  .yeti-diagram .compare-dialog {
        width: min(920px, 92vw);
        max-height: 86vh;
        overflow: auto;
        padding: calc(16px * var(--ui-scale));
        border: 1px solid var(--line);
        background: var(--bg);
        color: var(--fg);
      }

  .yeti-diagram .compare-dialog::backdrop {
        background: rgba(0, 0, 0, 0.45);
      }

  .yeti-diagram .compare-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

  .yeti-diagram .compare-head h2 {
        margin: 0;
        font-size: calc(15px * var(--ui-scale));
      }

  .yeti-diagram .compare-note,
  .yeti-diagram .compare-footnote {
        color: var(--muted);
        font-size: calc(11px * var(--ui-scale));
      }

  .yeti-diagram .compare-grid {
        display: grid;
        grid-template-columns: 118px repeat(3, minmax(0, 1fr));
        gap: 6px;
        align-items: stretch;
        margin: 10px 0;
      }

  .yeti-diagram .compare-grid .cell {
        padding: 6px;
        border: 1px solid var(--line);
        font-size: calc(11px * var(--ui-scale));
      }

  .yeti-diagram .compare-grid .row-title {
        color: var(--muted);
      }

  .yeti-diagram .compare-grid .is-best {
        color: var(--vscode-charts-green, #4ec9b0);
        font-weight: 600;
      }

  .yeti-diagram .compare-grid .preview {
        height: 120px;
        padding: 4px;
        border: 1px solid var(--line);
        background: var(--node-bg);
        cursor: pointer;
      }

  .yeti-diagram .compare-grid .preview svg {
        width: 100%;
        height: 100%;
      }

  .yeti-diagram .compare-grid .apply {
        padding: 6px;
        border: 1px solid var(--fg);
        background: var(--fg);
        color: var(--bg);
        cursor: pointer;
      }

  .yeti-diagram .compare-grid .head {
        font-weight: 600;
        text-align: center;
      }

  .yeti-diagram[data-host="vscode"] .foot,
  .yeti-diagram[data-host="vscode"] .layout-menu,
  .yeti-diagram[data-host="vscode"] .notation-menu {
        display: none !important;
      }

  /* Only chart settings belong in the viewer. Dialect, generation, counts,
     metrics, status, zoom and export live in VS Code commands. */
  .yeti-diagram .tools,
  .yeti-diagram .toolbar,
  .yeti-diagram #yeti-meta,
  .yeti-diagram #yeti-metrics,
  .yeti-diagram #yeti-problems,
  .yeti-diagram #yeti-status,
  .yeti-diagram #yeti-zoom-out,
  .yeti-diagram #yeti-zoom,
  .yeti-diagram #yeti-zoom-in,
  .yeti-diagram #yeti-fit,
  .yeti-diagram #yeti-export,
  .yeti-diagram #yeti-crossingToggle {
        display: none !important;
      }
`;

export function injectDiagramStyles(doc: Document): void {
  if (doc.querySelector("style[data-yeti-diagram]")) return;
  const style = doc.createElement("style");
  style.dataset.yetiDiagram = "";
  style.textContent = DIAGRAM_STYLES;
  doc.head.append(style);
}
