# Yeti Diagram Status Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the diagram Layout and Symbols controls into the VS Code status bar and remove the webview footer so the diagram gets the full canvas height.

**Architecture:** The reusable diagram component gains a `host` option that hides its footer chrome only in VS Code. The extension owns two status-bar items and QuickPicks, writes the existing `yeti.diagram.*` settings, and the webview receives the normal `data` updates. The compare dialog stays in the webview and is opened through a new `compare` message.

**Tech Stack:** TypeScript, VS Code extension API, tsup, vitest, Turbo, bun.

**Spec:** `docs/superpowers/specs/2026-12-12-yeti-diagram-status-bar-design.md`

## Global Constraints

- Status-bar items are shown only while the diagram panel is visible.
- Move only Layout and Symbols; do not add zoom, fit or export status items.
- Keep the existing configuration keys: `yeti.diagram.layout`, `yeti.diagram.spacing`, `yeti.diagram.notation`, `yeti.diagram.symbols`.
- Other hosts keep the existing footer; only `host: "vscode"` hides it.
- Switching notation while symbols are `auto` must switch symbols back to `always`.
- Choosing a non-manual layout must clear saved positions; choosing manual keeps them.
- Work happens in the `feat/yeti-diagram-schema-orbit` worktree.

## Review Focus

- Status items left visible after the diagram panel is closed or in the background.
- QuickPick choices that write settings but do not refresh the webview.
- A hidden footer still occupying height because only the inner items were hidden.
- Selecting “Re-arrange cards” while no schema is open.
- Compare opening with no schema or with more than 250 tables.

---

### Task 1: Host-aware footer

**Files:**
- Modify: `packages/diagram/src/view.ts` (`DiagramMountOptions`, `mountDiagram`)
- Modify: `packages/diagram/src/styles.ts` (end of `DIAGRAM_STYLES`)
- Modify: `packages/vscode-plugin/src/diagram/webview.ts`

**Interfaces:**
- Produces: `DiagramMountOptions.host?: "vscode" | "web"`; root element gets `data-host` equal to that value, default `"web"`.

- [x] **Step 1: Add the option**

In `DiagramMountOptions`:

```ts
/** Host that renders the component; VS Code hides its own footer chrome. */
host?: "vscode" | "web";
```

After `const root = rootElement;`, set:

```ts
root.dataset.host = options.host ?? "web";
```

- [x] **Step 2: Hide the footer chrome for VS Code**

Append to `DIAGRAM_STYLES`:

```css
.yeti-diagram[data-host="vscode"] .foot,
.yeti-diagram[data-host="vscode"] .layout-menu,
.yeti-diagram[data-host="vscode"] .notation-menu {
  display: none !important;
}
```

- [x] **Step 3: Pass the host from the webview**

In `packages/vscode-plugin/src/diagram/webview.ts`, add `host: "vscode"` to the `mountDiagram` options.

- [x] **Step 4: Verify**

Run: `cd packages/diagram && ../../node_modules/.bin/tsc --noEmit -p tsconfig.json`
Expected: exit 0.

- [x] **Step 5: Commit if requested**

Do not commit unless the human partner asked for commits. The change is
verified by the typecheck in Step 4.

---

### Task 2: Status picker helpers

**Files:**
- Create: `packages/vscode-plugin/src/diagram/status.ts`
- Create: `packages/vscode-plugin/src/__tests__/status.test.ts`

**Interfaces:**
- Produces:
  - `type DiagramLayout = "snowflake" | "vertical" | "horizontal" | "force-directed" | "manual"` (import from `@yeti-org/diagram`)
  - `layoutStatusText(layout: DiagramLayout): string`
  - `symbolsStatusText(notation: Notation, symbols: SymbolsMode): string`
  - `layoutItems(state: { layout: DiagramLayout; spacing: number }): StatusItem[]`
  - `symbolItems(state: { notation: Notation; symbols: SymbolsMode }): StatusItem[]`
  - `StatusItem = { label: string; description?: string; action: "layout" | "spacing" | "compare" | "reset" | "notation" | "symbols"; value?: string }`

- [x] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import {
  layoutItems,
  layoutStatusText,
  symbolItems,
  symbolsStatusText,
} from "../diagram/status";

describe("diagram status", () => {
  it("shows the current layout and notation", () => {
    expect(layoutStatusText("snowflake")).toBe("$(type-hierarchy-sub) Snowflake");
    expect(symbolsStatusText("crows-foot", "always")).toBe(
      "$(symbol-structure) Crow’s Foot"
    );
  });

  it("marks the current layout and offers spacing, compare and reset", () => {
    const items = layoutItems({ layout: "vertical", spacing: 80 });
    expect(items.map((item) => item.action)).toEqual([
      "layout",
      "layout",
      "layout",
      "layout",
      "layout",
      "spacing",
      "compare",
      "reset",
    ]);
    expect(items[1]).toMatchObject({
      label: "Vertical",
      description: "Current",
      action: "layout",
      value: "vertical",
    });
    expect(items[5]!.label).toContain("Spacing");
  });

  it("groups notation and symbol choices with the current ones marked", () => {
    const items = symbolItems({ notation: "numeric", symbols: "auto" });
    expect(items[0]).toMatchObject({ label: "Crow’s Foot", value: "crows-foot" });
    expect(items[1]).toMatchObject({
      label: "Numeric",
      description: "Current",
      value: "numeric",
    });
    expect(items[2]).toMatchObject({
      label: "On demand",
      description: "Current",
      value: "auto",
    });
    expect(items.map((item) => item.action)).toEqual([
      "notation",
      "notation",
      "symbols",
      "symbols",
      "symbols",
    ]);
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `cd packages/vscode-plugin && ../../node_modules/.bin/vitest run src/__tests__/status.test.ts`
Expected: FAIL because `../diagram/status` does not exist.

- [x] **Step 3: Implement `status.ts`**

Use these labels:

```ts
const LAYOUT_LABELS = {
  snowflake: "Snowflake",
  vertical: "Vertical",
  horizontal: "Horizontal",
  "force-directed": "Force-directed",
  manual: "Manual",
} as const;

const NOTATION_LABELS = {
  "crows-foot": "Crow’s Foot",
  numeric: "Numeric",
} as const;

const SYMBOL_LABELS = {
  auto: "On demand",
  always: "Always",
  hidden: "Hidden",
} as const;
```

`layoutItems` returns the five layouts in that order, then `Spacing…` (`description: "<n> px"`), `Compare layouts…`, and `Re-arrange cards`. Mark the current layout with `description: "Current"`.

`symbolItems` returns both notations followed by the three symbol modes. Mark the current notation and current symbol mode with `description: "Current"`.

- [x] **Step 4: Run the test to verify it passes**

Run: `cd packages/vscode-plugin && ../../node_modules/.bin/vitest run src/__tests__/status.test.ts`
Expected: PASS, 3 tests.

- [x] **Step 5: Commit if requested**

Do not commit unless the human partner asked for commits.

---

### Task 3: Status bar items and QuickPicks

**Files:**
- Modify: `packages/vscode-plugin/src/diagram/panel.ts`
- Modify: `packages/vscode-plugin/src/extension.ts`

**Interfaces:**
- Consumes: `layoutItems`, `symbolItems`, `layoutStatusText`, `symbolsStatusText` from Task 2.
- Produces on `DiagramPanel`:
  - `pickLayout(): Promise<void>`
  - `pickSymbols(): Promise<void>`

- [x] **Step 1: Create the status items**

In the `DiagramPanel` constructor, create:

```ts
this.layoutStatus = vscode.window.createStatusBarItem(
  vscode.StatusBarAlignment.Right,
  99
);
this.layoutStatus.name = "Yeti diagram layout";
this.layoutStatus.command = "yeti.selectDiagramLayout";

this.symbolsStatus = vscode.window.createStatusBarItem(
  vscode.StatusBarAlignment.Right,
  98
);
this.symbolsStatus.name = "Yeti relationship symbols";
this.symbolsStatus.command = "yeti.selectDiagramSymbols";
```

Push both items into `context.subscriptions`. Add a private `refreshStatus()` that sets text and tooltip from `this.layout()`, `this.notation()` and `this.symbols()`, and a private `refreshStatusVisibility()` that shows both only when `this.panel?.visible` is true.

Call `refreshStatus()` from `update()`, `handleConfigurationChange()`, and after every setting change. Call `refreshStatusVisibility()` from `open()`, `disposePanel()`, and a new `panel.onDidChangeViewState` listener.

- [x] **Step 2: Add the QuickPicks**

Implement `pickLayout()`:

```ts
if (!this.panel) return;

const items = layoutItems({ layout: this.layout(), spacing: this.spacing() });
const picked = await vscode.window.showQuickPick(items, {
  placeHolder: "Diagram layout",
  matchOnDescription: true,
});
if (!picked) return;

switch (picked.action) {
  case "layout":
    await this.setLayout(picked.value as DiagramLayout);
    break;
  case "spacing":
    await this.pickSpacing();
    break;
  case "compare":
    this.post({ type: "compare" });
    break;
  case "reset":
    await this.resetLayout();
    break;
}
```

Implement `pickSpacing()` with `showInputBox` (`value: String(this.spacing())`, prompt `Spacing in pixels (24–200)`, `validateInput` rejecting non-finite or out-of-range values) and call a new private `setSpacingSetting(value)` that updates `diagram.spacing`, clears saved positions when the layout is not manual, calls `update()` and `refreshStatus()`.

Extract the existing `setSpacing` message branch into `setSpacingSetting`, and extract the `resetLayout` message branch into a private `resetLayout()` used by both paths.

Implement `pickSymbols()` with a `if (!this.panel) return;` guard and
`symbolItems({ notation: this.notation(), symbols: this.symbols() })`. For a
notation choice, update `diagram.notation`; when the current symbols mode is
`auto`, also update `diagram.symbols` to `always` (matching the old menu). For a
symbols choice, update `diagram.symbols`. Refresh the webview and status after
either change.

- [x] **Step 3: Register commands**

In `extension.ts`, inside the existing `context.subscriptions.push(...)`:

```ts
vscode.commands.registerCommand("yeti.selectDiagramLayout", () =>
  diagram.pickLayout()
),
vscode.commands.registerCommand("yeti.selectDiagramSymbols", () =>
  diagram.pickSymbols()
),
```

- [x] **Step 4: Verify types**

Run: `cd packages/vscode-plugin && ../../node_modules/.bin/tsc -p ./ --noEmit`
Expected: exit 0.

- [x] **Step 5: Run tests**

Run: `cd packages/vscode-plugin && ../../node_modules/.bin/vitest run`
Expected: PASS.

- [x] **Step 6: Commit if requested**

Do not commit unless the human partner asked for commits.

---

### Task 4: Open compare from the extension

**Files:**
- Modify: `packages/diagram/src/view.ts` (`DiagramInstance`, returned object)
- Modify: `packages/vscode-plugin/src/diagram/webview.ts`

**Interfaces:**
- Produces: `DiagramInstance.compare(): void`.
- Consumes: `openCompare()` already in `view.ts`.

- [x] **Step 1: Expose `compare` on the instance**

Add `compare(): void;` to `DiagramInstance`, and include `compare: openCompare` in the object returned by `mountDiagram`.

- [x] **Step 2: Handle the webview message**

In `webview.ts`, add:

```ts
case "compare":
  diagram.compare();
  break;
```

- [x] **Step 3: Verify build and types**

Run: `cd packages/diagram && ../../node_modules/.bin/tsc --noEmit -p tsconfig.json`
Expected: exit 0.

Run: `cd packages/vscode-plugin && ../../node_modules/.bin/tsc -p ./ --noEmit`
Expected: exit 0.

- [x] **Step 4: Commit if requested**

Do not commit unless the human partner asked for commits.

---

### Task 5: Build, test and package

**Files:**
- Modify: generated `packages/vscode-plugin/dist/*` and a new `.vsix`

- [x] **Step 1: Run both test suites**

Run: `cd packages/diagram && ../../node_modules/.bin/vitest run`
Expected: PASS.

Run: `cd packages/vscode-plugin && ../../node_modules/.bin/vitest run`
Expected: PASS.

- [x] **Step 2: Build the extension**

Run: `cd packages/vscode-plugin && CI=1 bunx turbo run build --filter=yeti`
Expected: all tasks successful.

- [x] **Step 3: Verify the host flag reached the bundle**

Run: `grep -o 'host:"vscode"' packages/vscode-plugin/dist/diagram.js | head -1`
Expected: `host:"vscode"`.

- [x] **Step 4: Package the VSIX**

Run: `cd packages/vscode-plugin && CI=1 bunx vsce package --no-dependencies --out yeti-status-bar-0.0.4.vsix`
Expected: `DONE Packaged: yeti-status-bar-0.0.4.vsix`.

- [x] **Step 5: Report install command**

```bash
code --install-extension \
  "/Users/kiranojha/.local/share/opencode/worktree/7e0423/yeti-diagram-schema-orbit/packages/vscode-plugin/yeti-status-bar-0.0.4.vsix" \
  --force
```

- [x] **Step 6: Note ignored artifacts**

`dist/` and `*.vsix` are git-ignored, so there is nothing to commit for the
build output.
