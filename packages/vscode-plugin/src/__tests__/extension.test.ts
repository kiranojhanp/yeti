import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  makeDocument,
  resetVscodeMock,
  state,
  Uri,
} from "./helpers/vscode";

const mocks = vi.hoisted(() => ({
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  open: vi.fn(),
  setDialect: vi.fn(),
  pickLayout: vi.fn(async () => {}),
  pickSymbols: vi.fn(async () => {}),
  exportDocument: vi.fn(async () => undefined),
  dispose: vi.fn(),
  exportDiagram: vi.fn(async () => true),
  currentDialect: vi.fn(() => "postgres"),
  selectDialect: vi.fn(),
  hasGeneratedSql: vi.fn(() => false),
  regenerateGeneratedSql: vi.fn(),
  registerGeneratedSqlDocuments: vi.fn(() => ({ dispose: vi.fn() })),
  saveGeneratedSql: vi.fn(),
  uriForSchema: vi.fn((uri: any) => Uri.from({ scheme: "yeti-sql", path: uri.path })),
  generateActive: vi.fn(async () => ({ ok: true, errorCount: 0, message: "" })),
}));

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

vi.mock("vscode-languageclient/node", () => ({
  TransportKind: { ipc: 1 },
  LanguageClient: class {
    start = mocks.start;
    stop = mocks.stop;
    constructor(
      public id: string,
      public name: string,
      public serverOptions: unknown,
      public clientOptions: unknown
    ) {}
  },
}));

vi.mock("../dialect-state", () => ({
  currentDialect: mocks.currentDialect,
  selectDialect: mocks.selectDialect,
}));

vi.mock("../generated", () => ({
  hasGeneratedSql: mocks.hasGeneratedSql,
  regenerateGeneratedSql: mocks.regenerateGeneratedSql,
  registerGeneratedSqlDocuments: mocks.registerGeneratedSqlDocuments,
  saveGeneratedSql: mocks.saveGeneratedSql,
  uriForSchema: mocks.uriForSchema,
}));

vi.mock("../diagram/panel", () => ({
  DiagramPanel: class {
    open = mocks.open;
    setDialect = mocks.setDialect;
    pickLayout = mocks.pickLayout;
    pickSymbols = mocks.pickSymbols;
    export = mocks.exportDocument;
    dispose = mocks.dispose;
    constructor(public context: unknown, public options: unknown) {}
  },
}));

vi.mock("../export-diagram", () => ({
  exportDiagram: mocks.exportDiagram,
}));

vi.mock("../generate-action", () => ({
  generateActive: mocks.generateActive,
}));

import { activate, deactivate } from "../extension";

function context() {
  return {
    asAbsolutePath: (value: string) => `/extension/${value}`,
    subscriptions: [] as { dispose(): void }[],
    extensionUri: Uri.file("/extension"),
    workspaceState: {
      get: vi.fn(),
      update: vi.fn(),
    },
  } as any;
}

function command(name: string) {
  const handler = state.commandHandlers.get(name);
  if (!handler) throw new Error(`Missing command ${name}`);
  return handler;
}

beforeEach(() => {
  resetVscodeMock();
  mocks.currentDialect.mockReturnValue("postgres");
  mocks.generateActive.mockResolvedValue({ ok: true, errorCount: 0, message: "" });
  mocks.regenerateGeneratedSql.mockResolvedValue(undefined);
  mocks.selectDialect.mockResolvedValue(undefined);
  mocks.hasGeneratedSql.mockReturnValue(false);
  mocks.exportDocument.mockResolvedValue(undefined);
  mocks.exportDiagram.mockResolvedValue(true);
});

describe("extension activation", () => {
  it("registers commands, status bar, and starts the language client", async () => {
    const ctx = context();
    await activate(ctx);

    expect(state.commandHandlers.has("yeti.openDiagram")).toBe(true);
    expect(state.commandHandlers.has("yeti.generateSql")).toBe(true);
    expect(state.commandHandlers.has("yeti.regenerateSql")).toBe(true);
    expect(state.commandHandlers.has("yeti.saveGeneratedSql")).toBe(true);
    expect(state.commandHandlers.has("yeti.selectDialect")).toBe(true);
    expect(state.commandHandlers.has("yeti.selectDiagramLayout")).toBe(true);
    expect(state.commandHandlers.has("yeti.selectDiagramSymbols")).toBe(true);
    expect(state.commandHandlers.has("yeti.exportDiagram")).toBe(true);
    expect(state.statusBarItems[0]!.command).toBe("yeti.selectDialect");
    expect(ctx.subscriptions.length).toBeGreaterThan(5);
    expect(mocks.start).toHaveBeenCalled();
    expect(mocks.registerGeneratedSqlDocuments).toHaveBeenCalled();
  });

  it("refreshes the status bar for Yeti editors only", async () => {
    const ctx = context();
    await activate(ctx);
    const status = state.statusBarItems[0]!;

    state.activeTextEditor = {
      document: makeDocument("", { languageId: "sql" }),
    };
    state.watchedEvents.get("changeActiveTextEditor")!({});
    expect(status.hide).toHaveBeenCalled();

    state.activeTextEditor = {
      document: makeDocument("", { languageId: "yeti" }),
    };
    mocks.currentDialect.mockReturnValue("sqlite");
    state.watchedEvents.get("changeActiveTextEditor")!({});
    expect(status.text).toContain("SQLite");
    expect(status.show).toHaveBeenCalled();
  });

  it("opens diagrams and generates from the active editor", async () => {
    const ctx = context();
    await activate(ctx);
    command("yeti.openDiagram")();
    expect(mocks.open).toHaveBeenCalled();

    await command("yeti.generateSql")();
    expect(mocks.generateActive).toHaveBeenCalledWith("postgres");

    mocks.generateActive.mockResolvedValueOnce({
      ok: false,
      errorCount: 0,
      message: "Open a .yeti file first.",
    });
    await command("yeti.generateSql")();
    const vscode = await import("vscode");
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Yeti: Open a .yeti file first."
    );

    mocks.generateActive.mockResolvedValueOnce({
      ok: false,
      errorCount: 0,
      message: "The active editor is not a .yeti file.",
    });
    await command("yeti.generateSql")();
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Yeti: The active editor is not a .yeti file."
    );
  });

  it("routes diagram pickers from the status bar to the panel", async () => {
    await activate(context());

    await command("yeti.selectDiagramLayout")();
    expect(mocks.pickLayout).toHaveBeenCalledTimes(1);

    await command("yeti.selectDiagramSymbols")();
    expect(mocks.pickSymbols).toHaveBeenCalledTimes(1);
  });

  it("exports the tracked or active Yeti document as SVG", async () => {
    const ctx = context();
    await activate(ctx);
    const tracked = makeDocument("", {
      uri: Uri.file("/workspace/tracked.yeti"),
      languageId: "yeti",
    });
    const active = makeDocument("", {
      uri: Uri.file("/workspace/active.yeti"),
      languageId: "yeti",
    });

    mocks.exportDocument.mockResolvedValueOnce(tracked);
    state.activeTextEditor = { document: active };
    await command("yeti.exportDiagram")();
    expect(mocks.exportDiagram).toHaveBeenLastCalledWith(ctx, tracked);

    mocks.exportDocument.mockResolvedValueOnce(undefined);
    await command("yeti.exportDiagram")();
    expect(mocks.exportDiagram).toHaveBeenLastCalledWith(ctx, active);

    const vscode = await import("vscode");
    mocks.exportDocument.mockResolvedValueOnce(undefined);
    state.activeTextEditor = {
      document: makeDocument("select 1", { languageId: "sql" }),
    };
    await command("yeti.exportDiagram")();
    expect(mocks.exportDiagram).toHaveBeenCalledTimes(2);
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Yeti: Open a Yeti schema or diagram first."
    );

    mocks.exportDocument.mockResolvedValueOnce(undefined);
    state.activeTextEditor = undefined;
    await command("yeti.exportDiagram")();
    expect(mocks.exportDiagram).toHaveBeenCalledTimes(2);
    expect(vscode.window.showErrorMessage).toHaveBeenCalledTimes(2);
  });

  it("regenerates generated SQL and reports parse errors", async () => {
    const ctx = context();
    await activate(ctx);
    const generated = makeDocument("", {
      uri: Uri.from({ scheme: "yeti-sql", path: "/schema.generated.sql" }),
    });
    state.activeTextEditor = { document: generated };

    mocks.regenerateGeneratedSql.mockResolvedValueOnce({
      kind: "compiled",
      errors: [{ message: "bad", severity: "error", code: "X" }],
    });
    state.errorResult = "Show Problems";
    await command("yeti.regenerateSql")();
    expect(state.executedCommands).toContainEqual({
      command: "workbench.actions.view.problems",
      args: [],
    });

    mocks.regenerateGeneratedSql.mockResolvedValueOnce({
      kind: "compiled",
      errors: [
        { message: "bad", severity: "error", code: "X" },
        { message: "worse", severity: "error", code: "Y" },
      ],
    });
    state.errorResult = undefined;
    await command("yeti.regenerateSql")();
    const vscode = await import("vscode");
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("2 parse errors"),
      "Show Problems"
    );

    mocks.regenerateGeneratedSql.mockResolvedValueOnce(undefined);
    await command("yeti.regenerateSql")();

    state.activeTextEditor = {
      document: makeDocument("", { languageId: "yeti" }),
    };
    await command("yeti.regenerateSql")();
    await command("yeti.saveGeneratedSql")();
    expect(mocks.saveGeneratedSql).not.toHaveBeenCalled();
  });

  it("saves generated SQL for generated documents", async () => {
    const ctx = context();
    await activate(ctx);
    const generated = makeDocument("", {
      uri: Uri.from({ scheme: "yeti-sql", path: "/schema.generated.sql" }),
    });
    state.activeTextEditor = { document: generated };

    await command("yeti.saveGeneratedSql")();
    expect(mocks.saveGeneratedSql).toHaveBeenCalledWith(generated.uri);
  });

  it("selects dialects and regenerates open generated documents", async () => {
    const ctx = context();
    await activate(ctx);

    mocks.selectDialect.mockResolvedValueOnce(undefined);
    await command("yeti.selectDialect")();
    expect(mocks.setDialect).not.toHaveBeenCalled();

    mocks.selectDialect.mockResolvedValueOnce("mysql");
    const generated = makeDocument("", {
      uri: Uri.from({ scheme: "yeti-sql", path: "/schema.generated.sql" }),
    });
    state.activeTextEditor = { document: generated };
    await command("yeti.selectDialect")();
    expect(mocks.setDialect).toHaveBeenCalledWith("mysql");
    expect(mocks.regenerateGeneratedSql).toHaveBeenCalledWith(
      generated.uri,
      "mysql"
    );

    const schema = makeDocument("", { languageId: "yeti" });
    state.activeTextEditor = { document: schema };
    mocks.hasGeneratedSql.mockReturnValue(true);
    mocks.selectDialect.mockResolvedValue("mysql");
    await command("yeti.selectDialect")();
    expect(mocks.regenerateGeneratedSql).toHaveBeenCalledWith(
      mocks.uriForSchema(schema.uri),
      "mysql"
    );

    mocks.hasGeneratedSql.mockReturnValue(false);
    await command("yeti.selectDialect")();
  });

  it("updates the diagram when the configured dialect changes", async () => {
    const ctx = context();
    await activate(ctx);
    const handler = state.watchedEvents.get("changeConfiguration")!;
    const event = { affectsConfiguration: (key: string) => key === "yeti.defaultDialect" };
    mocks.currentDialect.mockReturnValue("mssql");

    handler(event);
    expect(mocks.setDialect).toHaveBeenCalledWith("mssql");

    handler({ affectsConfiguration: () => false });
  });

  it("stops the client on deactivate", async () => {
    await activate(context());
    expect(deactivate()).toBe(mocks.stop.mock.results[0]?.value);
  });
});
