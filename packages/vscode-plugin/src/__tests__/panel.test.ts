import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  makeDocument,
  resetVscodeMock,
  state,
  Uri,
} from "./helpers/vscode";
import { DiagramPanel } from "../diagram/panel";

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

function context(extensionUri = Uri.file("/extension")) {
  const values = new Map<string, unknown>();
  return {
    extensionUri,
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

const untitled = Uri.from({ scheme: "untitled", path: "/schema.yeti" });

function yetiDocument(text = `namespace app:\n  entity users:\n    id: serial @pk\n`, uri = untitled) {
  return makeDocument(text, { uri, fileName: "schema.yeti", isDirty: true });
}

function activateDocument(text?: string, uri = untitled) {
  const document = yetiDocument(text, uri);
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

beforeEach(() => {
  resetVscodeMock();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DiagramPanel", () => {
  it("tracks the active Yeti editor and schedules updates", async () => {
    const document = activateDocument();
    const onDialectChanged = vi.fn();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged });
    panel.open();
    await flush();

    expect(state.webviewPanels).toHaveLength(1);
    expect(state.webviewPanels[0]!.webview.html).toContain("Yeti Diagram");
    expect(lastPosted()).toMatchObject({ type: "data" });

    state.watchedEvents.get("changeActiveTextEditor")!({
      document: yetiDocument(`namespace app:\n  entity teams:\n    id: serial @pk\n`),
    });
    await new Promise((resolve) => setTimeout(resolve, 300));

    state.watchedEvents.get("changeTextDocument")!({ document });
    state.watchedEvents.get("saveTextDocument")!(document);
    await new Promise((resolve) => setTimeout(resolve, 300));

    panel.dispose();
  });

  it("reveals an existing panel and disposes cleanly", () => {
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    const webview = state.webviewPanels[0]!;
    panel.open();

    expect(webview.reveal).toHaveBeenCalled();
    panel.dispose();
    expect(webview.dispose).toHaveBeenCalled();
    panel.dispose();
  });

  it("posts empty data when there is no schema or the document is missing", async () => {
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    (state.webviewPanels[0] as any).send({ type: "ready" });
    await flush();
    expect(lastPosted()).toMatchObject({
      type: "data",
      data: { hasSchema: false },
    });

    (state.webviewPanels[0] as any).send({ type: "openSchema" });
    await flush();
    // No schema and a cancelled dialog still posts empty data.
    expect(lastPosted()).toMatchObject({ type: "data" });
  });

  it("posts diagram data for unsaved and saved documents", async () => {
    activateDocument();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    (state.webviewPanels[0] as any).send({ type: "ready" });
    await flush();

    expect(lastPosted()).toMatchObject({
      type: "data",
      data: { hasSchema: true, fileName: "schema.yeti" },
      dialect: "postgres",
      layout: "snowflake",
    });
    expect(
      (lastPosted() as any).data.nodes.some((node: any) => node.name === "users")
    ).toBe(true);

    const dir = mkdtempSync(join(tmpdir(), "yeti-panel-"));
    const file = join(dir, "schema.yeti");
    writeFileSync(file, `namespace app:\n  entity users:\n    id: serial @pk\n`);
    const fileUri = Uri.file(file);
    state.textDocuments.push(
      makeDocument(`namespace app:\n  entity users:\n    id: serial @pk\n`, {
        uri: fileUri,
        fileName: file,
      })
    );
    state.activeTextEditor = { document: makeDocument("", { uri: fileUri, fileName: file }) };
    const savedPanel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    savedPanel.open();
    (state.webviewPanels.at(-1) as any).send({ type: "ready" });
    await flush();

    expect((lastPosted() as any).filePath).toBeUndefined();
    expect((lastPosted() as any).data.filePath).toBe(file);
  });

  it("maps layout settings and derives font sizes", async () => {
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();

    for (const [value, expected] of [
      ["top-down", "vertical"],
      ["left-right", "horizontal"],
      ["elk-layered", "snowflake"],
      ["vertical", "vertical"],
      ["horizontal", "horizontal"],
      ["manual", "manual"],
      ["unknown", "snowflake"],
    ] as const) {
      state.configuration.yeti = {
        "diagram.layout": value,
        "diagram.fontSize": 17,
      };
      state.configuration.editor = { fontSize: 19 };
      (state.webviewPanels[0] as any).send({ type: "ready" });
      await flush();
      expect(lastPosted()).toMatchObject({
        layout: expected,
        fontSize: 17,
        editorFontSize: 19,
      });
    }
  });

  it("posts stored positions, collapsed nodes, and colors", async () => {
    activateDocument();
    const ctx = context();
    ctx.workspaceState.get.mockImplementation((key: string) =>
      key.includes("positions")
        ? { "entity:app.users": { x: 1, y: 2 } }
        : key.includes("collapsed")
          ? ["entity:app.users"]
          : key.includes("colors")
            ? { "entity:app.users": "#fff" }
            : undefined
    );
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    (state.webviewPanels[0] as any).send({ type: "ready" });
    await flush();

    expect(lastPosted()).toMatchObject({
      positions: { "entity:app.users": { x: 1, y: 2 } },
      collapsed: ["entity:app.users"],
      colors: { "entity:app.users": "#fff" },
    });
  });

  it("handles dialect selection and layout changes", async () => {
    activateDocument();
    const onDialectChanged = vi.fn();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged });
    panel.open();

    (state.webviewPanels[0] as any).send({ type: "selectDialect", dialect: "sqlite" });
    await flush();
    expect(ctx.workspaceState.update).toHaveBeenCalledWith("yeti.dialect", "sqlite");
    expect(onDialectChanged).toHaveBeenCalledWith("sqlite");
    expect((state.webviewPanels[0] as any).webview.postMessage).toHaveBeenCalledWith({
      type: "dialect",
      dialect: "sqlite",
    });

    (state.webviewPanels[0] as any).send({ type: "selectDialect", dialect: "bad" });
    await flush();

    (state.webviewPanels[0] as any).send({
      type: "setLayout",
      layout: "manual",
      positions: { "entity:app.users": { x: 4, y: 5 } },
    });
    await flush();
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("positions"),
      { "entity:app.users": { x: 4, y: 5 } }
    );

    (state.webviewPanels[0] as any).send({ type: "setLayout", layout: "vertical" });
    await flush();
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("positions"),
      undefined
    );

    (state.webviewPanels[0] as any).send({ type: "setLayout", layout: "bad" });
    await flush();
  });

  it("persists positions, colors, and collapsed state", async () => {
    state.activeTextEditor = { document: yetiDocument() };
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();

    (state.webviewPanels[0] as any).send({
      type: "savePositions",
      positions: { "entity:app.users": { x: 1, y: 2 } },
    });
    (state.webviewPanels[0] as any).send({
      type: "savePositions",
      positions: "bad",
    });
    (state.webviewPanels[0] as any).send({
      type: "saveColors",
      colors: { "entity:app.users": "#fff" },
    });
    (state.webviewPanels[0] as any).send({ type: "saveColors", colors: [] });
    (state.webviewPanels[0] as any).send({
      type: "saveCollapsed",
      collapsed: ["entity:app.users"],
    });
    (state.webviewPanels[0] as any).send({ type: "saveCollapsed", collapsed: [1] });
    await flush();

    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("colors"),
      { "entity:app.users": "#fff" }
    );
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("collapsed"),
      ["entity:app.users"]
    );
  });

  it("resets layouts", async () => {
    state.activeTextEditor = { document: yetiDocument() };
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    (state.webviewPanels[0] as any).send({ type: "resetLayout" });
    await flush();

    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("positions"),
      undefined
    );
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("collapsed"),
      undefined
    );
  });

  it("opens a schema from the dialog and reveals symbols", async () => {
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    const opening: any = state.webviewPanels[0];

    state.openDialogResult = undefined;
    opening.send({ type: "openSchema" });
    await flush();

    const document = yetiDocument(
      `namespace app:\n  entity users:\n    id: serial @pk\n`,
      Uri.file("/workspace/opened.yeti")
    );
    state.textDocuments.push(document);
    state.openDialogResult = [document.uri];
    opening.send({ type: "openSchema" });
    await flush();
    expect(state.activeTextEditor).toBeUndefined();

    opening.send({ type: "reveal", line: 2, column: 3 });
    await flush();
    opening.send({ type: "reveal", line: 2, file: "/workspace/opened.yeti" });
    await flush();
    opening.send({ type: "reveal", line: 0 });
    await flush();
    opening.send({ type: "reveal", line: 2, file: "" });
    await flush();
    opening.send({ type: "showProblems" });
    await flush();

    expect(state.executedCommands).toContainEqual({
      command: "workbench.actions.view.problems",
      args: [],
    });
  });

  it("generates SQL and handles failures", async () => {
    activateDocument();
    const onDialectChanged = vi.fn();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged });
    panel.open();
    const webview: any = state.webviewPanels[0];

    webview.send({ type: "generate", dialect: "postgres" });
    await flush();
    await flush();
    expect(onDialectChanged).toHaveBeenCalledWith("postgres");
    expect(webview.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "status" })
    );

    webview.send({ type: "generate", dialect: "bad" });
    await flush();

    // A second generate while busy is ignored.
    webview.send({ type: "generate" });
    await flush();
  });

  it("handles invalid and throwing messages", async () => {
    activateDocument();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    const webview: any = state.webviewPanels[0];

    webview.send(null);
    webview.send({ type: "unknown" });
    await flush();

    webview.send({ type: "savePositions", positions: { x: 0 } });
    webview.send({ type: "savePositions", positions: { x: 1 } });
    await flush();

    (ctx.workspaceState.update as any).mockRejectedValue(new Error("write failed"));
    webview.send({ type: "saveColors", colors: { x: "red" } });
    await flush();
    expect(webview.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "status", message: "write failed" })
    );

    (ctx.workspaceState.update as any).mockRejectedValue("string failure");
    webview.send({ type: "saveCollapsed", collapsed: ["x"] });
    await flush();
    expect(webview.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "status", message: "string failure" })
    );
  });

  it("ignores non-Yeti editors and documents", async () => {
    state.activeTextEditor = {
      document: makeDocument("select 1", { languageId: "sql" }),
    };
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();

    state.watchedEvents.get("changeActiveTextEditor")!({
      document: makeDocument("select 1", { languageId: "sql" }),
    });
    state.watchedEvents.get("changeTextDocument")!({
      document: makeDocument("select 1", { languageId: "sql" }),
    });
    state.watchedEvents.get("saveTextDocument")!(
      makeDocument("select 1", { languageId: "sql" })
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(lastPosted()).toMatchObject({
      type: "data",
      data: { hasSchema: false },
    });

    const shared = Uri.file("/workspace/shared.yeti");
    state.textDocuments.push(makeDocument("select 1", {
      uri: shared,
      fileName: shared.fsPath,
      languageId: "sql",
    }));
    state.activeTextEditor = {
      document: makeDocument("", { uri: shared, fileName: shared.fsPath }),
    };
    const second = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    second.open();
    await flush();
    (state.webviewPanels.at(-1) as any).send({ type: "ready" });
    await flush();
    expect(lastPosted()).toMatchObject({ type: "data", data: { hasSchema: false } });
    second.dispose();
  });

  it("handles missing schemas in helpers", async () => {
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    const webview: any = state.webviewPanels[0];

    webview.send({ type: "resetLayout" });
    webview.send({ type: "reveal", line: 3 });
    webview.send({ type: "savePositions", positions: { x: { x: 1, y: 2 } } });
    webview.send({ type: "savePositions", positions: null });
    await flush();

    expect((panel as any).positions()).toEqual({});
    expect((panel as any).collapsed()).toEqual([]);
    expect((panel as any).colors()).toEqual({});
  });

  it("posts dialect changes directly", () => {
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    panel.setDialect("mssql");
    expect(lastPosted()).toEqual({ type: "dialect", dialect: "mssql" });
  });

  it("returns early from updates after disposal", async () => {
    activateDocument();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();
    panel.dispose();
    state.watchedEvents.get("changeTextDocument")!({
      document: makeDocument("", { languageId: "yeti" }),
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
  });

  it("handles missing and non-Yeti documents during generation", async () => {
    const document = activateDocument();
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    const webview: any = state.webviewPanels[0];

    state.textDocuments = [];
    webview.send({ type: "generate" });
    await flush();

    state.textDocuments.push(makeDocument("select 1", {
      uri: document.uri,
      fileName: document.fileName,
      languageId: "sql",
    }));
    webview.send({ type: "generate" });
    await flush();
  });

  it("handles layout targets and manual layouts without positions", async () => {
    activateDocument();
    state.workspaceFolders = [{ uri: Uri.file("/workspace"), name: "workspace" }];
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    const webview: any = state.webviewPanels[0];

    webview.send({ type: "setLayout", layout: "manual" });
    await flush();
    webview.send({ type: "setLayout", layout: "snowflake" });
    await flush();

    state.activeTextEditor = undefined;
    const noSchema = new DiagramPanel(context(), { onDialectChanged: vi.fn() });
    noSchema.open();
    const other: any = state.webviewPanels.at(-1);
    other.send({
      type: "setLayout",
      layout: "manual",
      positions: { x: { x: 1, y: 2 } },
    });
    await flush();
    other.send({ type: "savePositions", positions: { x: 1 } });
    other.send({ type: "savePositions", positions: { x: 0 } });
    other.send({ type: "savePositions", positions: null });
    other.send({ type: "reveal", line: "two" });
    await flush();
  });

  it("falls back to a schema file name for unnamed documents", async () => {
    const document = makeDocument(
      `namespace app:\n  entity users:\n    id: serial @pk\n`,
      { uri: untitled, fileName: "" }
    );
    state.textDocuments.push(document);
    state.activeTextEditor = { document };
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();
    await flush();
    (state.webviewPanels[0] as any).send({ type: "ready" });
    await flush();
    expect(lastPosted()).toMatchObject({
      data: { fileName: "schema.yeti" },
    });
  });

  it("clears positions when the layout setting changes", async () => {
    state.activeTextEditor = { document: yetiDocument() };
    const ctx = context();
    const panel = new DiagramPanel(ctx, { onDialectChanged: vi.fn() });
    panel.open();

    const handler = state.watchedEvents.get("changeConfiguration")!;
    state.configuration.yeti = { "diagram.layout": "snowflake" };
    await handler({
      affectsConfiguration: (section: string) => section === "yeti.diagram.layout",
    });
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      expect.stringContaining("positions"),
      undefined
    );

    handler({
      affectsConfiguration: (section: string) => section === "editor.fontSize",
    });
    handler({
      affectsConfiguration: (section: string) => section === "window.zoomLevel",
    });
    handler({
      affectsConfiguration: (section: string) => section === "yeti.diagram",
    });
    await flush();
    panel.dispose();
  });
});
