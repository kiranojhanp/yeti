import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as vscode from "vscode";
import {
  makeDocument,
  resetVscodeMock,
  state,
  Uri,
} from "./helpers/vscode";
import { DiagramPanel } from "../diagram/panel";
import {
  collapsedKey,
  positionsKey,
} from "../diagram/state";

const mocks = vi.hoisted(() => ({
  exportDiagram: vi.fn(async () => true),
}));

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

vi.mock("../export-diagram", () => ({
  exportDiagram: mocks.exportDiagram,
}));

const untitled = Uri.from({ scheme: "untitled", path: "/schema.yeti" });

function context() {
  const values = new Map<string, unknown>();
  return {
    extensionUri: Uri.file("/extension"),
    subscriptions: [] as { dispose(): void }[],
    workspaceState: {
      get: vi.fn((key: string) => values.get(key)),
      update: vi.fn(async (key: string, value: unknown) => {
        values.set(key, value);
      }),
    },
    values,
  } as any;
}

function yetiDocument(uri = untitled) {
  return makeDocument(
    `namespace app:\n  entity users:\n    id: serial @pk\n`,
    { uri, fileName: "schema.yeti", isDirty: true }
  );
}

function activateDocument(uri = untitled) {
  const document = yetiDocument(uri);
  state.textDocuments.push(document);
  state.activeTextEditor = { document };
  return document;
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

function lastPosted() {
  const panel = state.webviewPanels.at(-1) as any;
  return panel.webview.postMessage.mock.calls.at(-1)![0];
}

function postedStatus(message: string) {
  const panel = state.webviewPanels.at(-1) as any;
  return panel.webview.postMessage.mock.calls.some(
    ([posted]: any[]) => posted?.type === "status" && posted.message === message
  );
}

function postedStatusCount(message: string) {
  const panel = state.webviewPanels.at(-1) as any;
  return panel.webview.postMessage.mock.calls.filter(
    ([posted]: any[]) => posted?.type === "status" && posted.message === message
  ).length;
}

beforeEach(() => {
  resetVscodeMock();
  mocks.exportDiagram.mockReset();
  mocks.exportDiagram.mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DiagramPanel status bar", () => {
  it("creates status items and reflects the open panel settings", async () => {
    state.configuration.yeti = {
      "diagram.layout": "vertical",
      "diagram.notation": "numeric",
      "diagram.symbols": "auto",
    };
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    const [layoutStatus, symbolsStatus] = state.statusBarItems;
    expect(layoutStatus.name).toBe("Yeti diagram layout");
    expect(layoutStatus.command).toBe("yeti.selectDiagramLayout");
    expect(symbolsStatus.name).toBe("Yeti relationship symbols");
    expect(symbolsStatus.command).toBe("yeti.selectDiagramSymbols");

    panel.open();
    await flush();

    expect(layoutStatus.text).toBe("$(type-hierarchy-sub) Vertical");
    expect(layoutStatus.tooltip).toBe(
      "Yeti diagram layout. Click to change."
    );
    expect(symbolsStatus.text).toBe("$(symbol-structure) Numeric");
    expect(symbolsStatus.tooltip).toBe(
      "Yeti relationship notation and symbols. Click to change."
    );
    expect(layoutStatus.show).toHaveBeenCalled();
    expect(symbolsStatus.show).toHaveBeenCalled();

    panel.dispose();
    expect(layoutStatus.hide).toHaveBeenCalled();
    expect(symbolsStatus.hide).toHaveBeenCalled();
  });

  it("hides the status items while the panel is not visible", async () => {
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    await flush();
    const webview = state.webviewPanels[0]!;
    const [layoutStatus, symbolsStatus] = state.statusBarItems;

    webview.visible = false;
    webview.viewState();
    expect(layoutStatus.hide).toHaveBeenCalledTimes(1);
    expect(symbolsStatus.hide).toHaveBeenCalledTimes(1);

    webview.visible = true;
    webview.viewState();
    expect(layoutStatus.show).toHaveBeenCalledTimes(2);
    expect(symbolsStatus.show).toHaveBeenCalledTimes(2);
  });

  it("applies the layout picked from the status bar", async () => {
    activateDocument();
    state.workspaceFolders = [
      { uri: Uri.file("/workspace"), name: "workspace" },
    ];
    state.configuration.yeti = {
      "diagram.layout": "snowflake",
      "diagram.spacing": 80,
    };
    state.quickPickResult = {
      label: "Vertical",
      description: undefined,
      action: "layout",
      value: "vertical",
    };
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    await flush();

    await panel.pickLayout();

    const [items, options] = (vscode.window.showQuickPick as any).mock.calls.at(
      -1
    )!;
    expect(options).toEqual({
      placeHolder: "Diagram layout",
      matchOnDescription: true,
    });
    expect(items).toHaveLength(8);
    expect(items.find((item: any) => item.value === "snowflake")).toMatchObject({
      description: "Current",
    });
    expect(items.at(-1)).toMatchObject({
      label: "Re-arrange cards",
      action: "reset",
    });
    expect(state.configuration.yeti["diagram.layout"]).toBe("vertical");
    expect(state.configurationUpdates).toContainEqual({
      section: "yeti",
      key: "diagram.layout",
      value: "vertical",
      target: vscode.ConfigurationTarget.Workspace,
    });
    expect(lastPosted()).toMatchObject({ type: "data", layout: "vertical" });
    expect(state.statusBarItems[0]!.text).toBe(
      "$(type-hierarchy-sub) Vertical"
    );
  });

  it("edits and clamps spacing from the status bar", async () => {
    activateDocument();
    state.configuration.yeti = {
      "diagram.layout": "horizontal",
      "diagram.spacing": 60,
    };
    state.quickPickResult = { action: "spacing" };
    state.inputBoxResult = "150";
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();
    (ctx.workspaceState.update as any).mockClear();

    await panel.pickLayout();

    const options = state.inputBoxOptions;
    expect(options.value).toBe("60");
    expect(options.prompt).toBe("Spacing in pixels (24–200)");
    expect(options.validateInput("24")).toBeUndefined();
    expect(options.validateInput("200")).toBeUndefined();
    expect(options.validateInput("23")).toBe("Enter a number from 24 to 200.");
    expect(options.validateInput("201")).toBe("Enter a number from 24 to 200.");
    expect(options.validateInput("abc")).toBe("Enter a number from 24 to 200.");
    expect(state.configuration.yeti["diagram.spacing"]).toBe(150);
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("yeti.diagram.positions"),
      undefined
    );
    expect(lastPosted()).toMatchObject({ type: "data", spacing: 150 });
    expect(state.statusBarItems[0]!.text).toBe(
      "$(type-hierarchy-sub) Horizontal"
    );

    state.inputBoxResult = "500";
    await panel.pickLayout();
    expect(state.configuration.yeti["diagram.spacing"]).toBe(200);

    state.inputBoxResult = "1";
    await panel.pickLayout();
    expect(state.configuration.yeti["diagram.spacing"]).toBe(24);

    state.inputBoxResult = undefined;
    await panel.pickLayout();
    expect(state.configuration.yeti["diagram.spacing"]).toBe(24);
  });

  it("keeps manual positions when spacing changes", async () => {
    activateDocument();
    state.configuration.yeti = {
      "diagram.layout": "manual",
      "diagram.spacing": 80,
    };
    state.quickPickResult = { action: "spacing" };
    state.inputBoxResult = "120";
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();
    (ctx.workspaceState.update as any).mockClear();

    await panel.pickLayout();

    expect(state.configuration.yeti["diagram.spacing"]).toBe(120);
    expect(ctx.workspaceState.update).not.toHaveBeenCalledWith(
      expect.stringContaining("yeti.diagram.positions"),
      undefined
    );
    expect(lastPosted()).toMatchObject({
      type: "data",
      spacing: 120,
      layout: "manual",
    });
  });

  it("routes compare and reset choices to the webview and workspace", async () => {
    activateDocument();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();

    state.quickPickResult = { action: "compare" };
    await panel.pickLayout();
    expect(lastPosted()).toEqual({ type: "compare" });

    (ctx.workspaceState.update as any).mockClear();
    state.quickPickResult = { action: "reset" };
    await panel.pickLayout();
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      positionsKey(untitled.toString()),
      undefined
    );
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      collapsedKey(untitled.toString()),
      undefined
    );
    expect(lastPosted()).toEqual({ type: "reset" });
  });

  it("ignores cancelled layout picks and picks before the panel opens", async () => {
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    await panel.pickLayout();
    expect(vscode.window.showQuickPick).not.toHaveBeenCalled();

    panel.open();
    await flush();
    state.quickPickResult = undefined;
    await panel.pickLayout();
    expect(vscode.window.showQuickPick).toHaveBeenCalledTimes(1);
    expect(state.configurationUpdates).toHaveLength(0);
  });

  it("updates notation and symbols from the status bar", async () => {
    activateDocument();
    state.configuration.yeti = {
      "diagram.notation": "crows-foot",
      "diagram.symbols": "auto",
    };
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    await flush();

    state.quickPickResult = { action: "notation", value: "numeric" };
    await panel.pickSymbols();
    const [, options] = (vscode.window.showQuickPick as any).mock.calls.at(-1)!;
    expect(options).toEqual({
      placeHolder: "Relationship symbols",
      matchOnDescription: true,
    });
    expect(state.configuration.yeti["diagram.notation"]).toBe("numeric");
    expect(state.configuration.yeti["diagram.symbols"]).toBe("always");
    expect(lastPosted()).toMatchObject({
      type: "data",
      notation: "numeric",
      symbols: "always",
    });
    expect(state.statusBarItems[1]!.text).toBe(
      "$(symbol-structure) Numeric"
    );

    const beforeInvalid = state.configurationUpdates.length;
    state.quickPickResult = { action: "notation", value: "table" };
    await panel.pickSymbols();
    expect(state.configurationUpdates).toHaveLength(beforeInvalid);

    state.quickPickResult = { action: "symbols", value: "hidden" };
    await panel.pickSymbols();
    expect(state.configuration.yeti["diagram.symbols"]).toBe("hidden");
    expect(lastPosted()).toMatchObject({ type: "data", symbols: "hidden" });

    state.quickPickResult = { action: "symbols", value: "sometimes" };
    await panel.pickSymbols();
    expect(state.configuration.yeti["diagram.symbols"]).toBe("hidden");

    state.quickPickResult = { action: "notation", value: "crows-foot" };
    await panel.pickSymbols();
    expect(state.configuration.yeti["diagram.notation"]).toBe("crows-foot");
    expect(state.configuration.yeti["diagram.symbols"]).toBe("hidden");

    const beforeUnknown = state.configurationUpdates.length;
    state.quickPickResult = { action: "unknown", value: "numeric" };
    await panel.pickSymbols();
    expect(state.configurationUpdates).toHaveLength(beforeUnknown);
    expect(lastPosted()).toMatchObject({ type: "data" });
  });

  it("ignores cancelled symbol picks and picks before the panel opens", async () => {
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    await panel.pickSymbols();
    expect(vscode.window.showQuickPick).not.toHaveBeenCalled();

    panel.open();
    await flush();
    state.quickPickResult = undefined;
    await panel.pickSymbols();
    expect(vscode.window.showQuickPick).toHaveBeenCalledTimes(1);
  });

  it("applies spacing, notation and symbol messages from the webview", async () => {
    activateDocument();
    state.workspaceFolders = [
      { uri: Uri.file("/workspace"), name: "workspace" },
    ];
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    await flush();
    const webview: any = state.webviewPanels[0];

    webview.send({ type: "setSpacing", spacing: 130 });
    await flush();
    expect(state.configuration.yeti["diagram.spacing"]).toBe(130);
    expect(lastPosted()).toMatchObject({ type: "data", spacing: 130 });
    expect(state.configurationUpdates).toContainEqual({
      section: "yeti",
      key: "diagram.spacing",
      value: 130,
      target: vscode.ConfigurationTarget.Workspace,
    });

    webview.send({ type: "setSpacing", spacing: "130" });
    webview.send({ type: "setSpacing", spacing: Number.NaN });
    await flush();
    expect(state.configuration.yeti["diagram.spacing"]).toBe(130);

    webview.send({ type: "setNotation", notation: "numeric" });
    await flush();
    expect(state.configuration.yeti["diagram.notation"]).toBe("numeric");
    expect(lastPosted()).toMatchObject({ type: "data", notation: "numeric" });

    webview.send({ type: "setNotation", notation: "table" });
    await flush();
    expect(state.configuration.yeti["diagram.notation"]).toBe("numeric");

    webview.send({ type: "setSymbols", symbols: "hidden" });
    await flush();
    expect(state.configuration.yeti["diagram.symbols"]).toBe("hidden");
    expect(lastPosted()).toMatchObject({ type: "data", symbols: "hidden" });

    webview.send({ type: "setSymbols", symbols: "sometimes" });
    await flush();
    expect(state.configuration.yeti["diagram.symbols"]).toBe("hidden");
  });

  it("warns for webview notifications with text only", async () => {
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    const webview: any = state.webviewPanels[0];

    webview.send({ type: "notify", message: "Fix the schema first." });
    await flush();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      "Fix the schema first."
    );

    webview.send({ type: "notify", message: 42 });
    webview.send({ type: "notify" });
    webview.send({ type: "notify", message: "" });
    await flush();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
  });

  it("exports the tracked schema and reports the result to the webview", async () => {
    const document = activateDocument();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();
    const webview: any = state.webviewPanels[0];

    mocks.exportDiagram.mockResolvedValueOnce(true);
    webview.send({ type: "exportSvg" });
    await flush();
    expect(mocks.exportDiagram).toHaveBeenCalledWith(ctx, document);
    expect(postedStatusCount("Exported SVG")).toBe(1);

    mocks.exportDiagram.mockResolvedValueOnce(false);
    webview.send({ type: "exportSvg" });
    await flush();
    expect(mocks.exportDiagram).toHaveBeenCalledTimes(2);
    expect(postedStatusCount("Exported SVG")).toBe(1);
  });

  it("asks for a Yeti schema when exporting without one", async () => {
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    await flush();
    const webview: any = state.webviewPanels[0];

    webview.send({ type: "exportSvg" });
    await flush();

    expect(mocks.exportDiagram).not.toHaveBeenCalled();
    expect(postedStatus("Open a Yeti schema or diagram first.")).toBe(true);
  });

  it("returns the schema document for export or undefined when missing", async () => {
    const document = activateDocument();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    await expect(panel.export()).resolves.toBe(document);

    const missing = Uri.file("/workspace/missing.yeti");
    state.activeTextEditor = { document: yetiDocument(missing) };
    const broken = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    await expect(broken.export()).resolves.toBeUndefined();

    state.activeTextEditor = undefined;
    const empty = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    await expect(empty.export()).resolves.toBeUndefined();
  });

  it("falls back for invalid spacing and symbol settings", async () => {
    activateDocument();
    state.configuration.yeti = {
      "diagram.layout": "force-directed",
      "diagram.spacing": Number.NaN,
      "diagram.notation": "chalk",
      "diagram.symbols": "sometimes",
    };
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    await flush();

    expect(lastPosted()).toMatchObject({
      type: "data",
      layout: "force-directed",
      spacing: 80,
      notation: "crows-foot",
      symbols: "always",
    });
    expect(state.statusBarItems[0]!.text).toBe(
      "$(type-hierarchy-sub) Force-directed"
    );

    state.configuration.yeti = {
      "diagram.spacing": 5,
      "diagram.notation": "numeric",
      "diagram.symbols": "hidden",
    };
    (state.webviewPanels[0] as any).send({ type: "ready" });
    await flush();
    expect(lastPosted()).toMatchObject({
      type: "data",
      spacing: 24,
      notation: "numeric",
      symbols: "hidden",
    });

    state.configuration.yeti = { "diagram.spacing": 500 };
    (state.webviewPanels[0] as any).send({ type: "ready" });
    await flush();
    expect(lastPosted()).toMatchObject({ type: "data", spacing: 200 });
  });

  it("refreshes status icons when diagram settings change", async () => {
    activateDocument();
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.open();
    await flush();
    const handler = state.watchedEvents.get("changeConfiguration")!;

    state.configuration.yeti = {
      "diagram.layout": "horizontal",
      "diagram.notation": "numeric",
      "diagram.symbols": "hidden",
    };
    await handler({
      affectsConfiguration: (section: string) => section === "yeti.diagram",
    });
    expect(state.statusBarItems[0]!.text).toBe(
      "$(type-hierarchy-sub) Horizontal"
    );
    expect(state.statusBarItems[1]!.text).toBe(
      "$(symbol-structure) Numeric"
    );
  });

  it("clears stored positions when automatic layout or spacing changes", async () => {
    activateDocument();
    state.configuration.yeti = { "diagram.layout": "snowflake" };
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();
    const handler = state.watchedEvents.get("changeConfiguration")!;

    (ctx.workspaceState.update as any).mockClear();
    await handler({
      affectsConfiguration: (section: string) =>
        section === "yeti.diagram.spacing",
    });
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("yeti.diagram.positions"),
      undefined
    );

    (ctx.workspaceState.update as any).mockClear();
    state.configuration.yeti = { "diagram.layout": "manual" };
    await handler({
      affectsConfiguration: (section: string) =>
        section === "yeti.diagram.layout",
    });
    expect(ctx.workspaceState.update).not.toHaveBeenCalledWith(
      expect.stringContaining("yeti.diagram.positions"),
      undefined
    );
  });

  it("can post dialect changes before the panel exists", () => {
    const panel = new DiagramPanel(context(), {
      onDialectChanged: vi.fn(),
    });
    panel.setDialect("sqlite");
    expect(state.webviewPanels).toHaveLength(0);
  });
});
