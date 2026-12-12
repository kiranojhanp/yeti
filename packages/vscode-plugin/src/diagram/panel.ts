import * as vscode from "vscode";
import { currentDialect, setDialect } from "../dialect-state";
import { isDialect, type Dialect } from "../dialects";
import { exportDiagram } from "../export-diagram";
import { generateForDocument } from "../generate-action";
import { buildDiagramData } from "@yeti-org/diagram/data";
import type { DiagramLayout } from "@yeti-org/diagram";
import {
  compareLayouts as compareDiagramLayouts,
  toLayoutSchema,
  type Notation,
  type SymbolsMode,
} from "@yeti-org/diagram/layout";
import { loadDiagramData } from "./data-source";
import { getDiagramHtml } from "./html";
import {
  collapsedKey as collapsedStateKey,
  colorsKey as colorsStateKey,
  isNotation,
  isSymbolsMode,
  needsPositionMigration,
  positionsKey as positionsStateKey,
  STATE_VERSION,
  stateVersionKey,
} from "./state";

const UPDATE_DELAY_MS = 250;

interface Position {
  x: number;
  y: number;
}

type Positions = Record<string, Position>;

interface DiagramPanelOptions {
  onDialectChanged: (dialect: Dialect) => void;
}

export class DiagramPanel implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private panelDisposables: vscode.Disposable[] = [];
  private schemaUri: vscode.Uri | undefined;
  private updateTimer: NodeJS.Timeout | undefined;
  private busy = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly options: DiagramPanelOptions
  ) {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId === "yeti") {
      this.schemaUri = editor.document.uri;
    }

    this.context.subscriptions.push(
      vscode.window.onDidChangeActiveTextEditor((next) => {
        if (next?.document.languageId === "yeti") {
          this.schemaUri = next.document.uri;
          this.scheduleUpdate();
        }
      }),
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.document.languageId === "yeti") {
          this.scheduleUpdate();
        }
      }),
      vscode.workspace.onDidSaveTextDocument((document) => {
        if (document.languageId === "yeti") {
          this.scheduleUpdate();
        }
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        void this.handleConfigurationChange(event);
      })
    );
  }

  private async handleConfigurationChange(
    event: vscode.ConfigurationChangeEvent
  ): Promise<void> {
    if (
      (event.affectsConfiguration("yeti.diagram.layout") ||
        event.affectsConfiguration("yeti.diagram.spacing")) &&
      this.layout() !== "manual" &&
      this.schemaUri
    ) {
      await this.context.workspaceState.update(
        this.positionsKey(this.schemaUri),
        undefined
      );
    }

    if (
      event.affectsConfiguration("editor.fontSize") ||
      event.affectsConfiguration("window.zoomLevel") ||
      event.affectsConfiguration("yeti.diagram")
    ) {
      this.scheduleUpdate();
    }
  }

  open(): void {
    if (this.panel) {
      this.panel.reveal(undefined, false);
      void this.update();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "yeti.diagram",
      "Yeti Diagram",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(this.context.extensionUri, "dist"),
        ],
      }
    );

    this.panel = panel;

    const scriptUri = panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, "dist", "diagram.js")
    );

    panel.webview.html = getDiagramHtml({
      cspSource: panel.webview.cspSource,
      scriptUri: scriptUri.toString(),
    });

    this.panelDisposables.push(
      panel.webview.onDidReceiveMessage((message) => {
        void this.handleMessage(message);
      }),
      panel.onDidDispose(() => {
        this.disposePanel();
      })
    );

    void this.update();
  }

  dispose(): void {
    this.panel?.dispose();
    this.disposePanel();
  }

  private disposePanel(): void {
    this.panel = undefined;
    for (const disposable of this.panelDisposables) disposable.dispose();
    this.panelDisposables = [];
  }

  setDialect(dialect: Dialect): void {
    this.post({ type: "dialect", dialect });
  }

  private scheduleUpdate(): void {
    if (this.updateTimer) clearTimeout(this.updateTimer);
    this.updateTimer = setTimeout(() => {
      this.updateTimer = undefined;
      void this.update();
    }, UPDATE_DELAY_MS);
  }

  private async migrateState(): Promise<void> {
    if (!this.schemaUri) return;
    const key = stateVersionKey(this.schemaUri.toString());
    const stored = this.context.workspaceState.get<number>(key);
    if (!needsPositionMigration(stored)) return;

    await this.context.workspaceState.update(
      this.positionsKey(this.schemaUri),
      undefined
    );
    await this.context.workspaceState.update(key, STATE_VERSION);
  }

  private async update(): Promise<void> {
    if (!this.panel) return;
    await this.migrateState();

    if (!this.schemaUri) {
      this.post({
        type: "data",
        data: buildDiagramData([], {
          hasSchema: false,
          fileName: null,
          filePath: null,
          errorCount: 0,
        }),
        dialect: currentDialect(this.context),
        positions: {},
        collapsed: [],
        colors: this.colors(),
        spacing: this.spacing(),
        notation: this.notation(),
        symbols: this.symbols(),
        layout: this.layout(),
        fontSize: this.fontSize(),
        editorFontSize: this.editorFontSize(),
      });
      return;
    }

    let document: vscode.TextDocument;
    try {
      document = await vscode.workspace.openTextDocument(this.schemaUri);
    } catch {
      this.post({
        type: "data",
        data: buildDiagramData([], {
          hasSchema: false,
          fileName: null,
          filePath: null,
          errorCount: 0,
        }),
        dialect: currentDialect(this.context),
        positions: {},
        collapsed: [],
        colors: this.colors(),
        spacing: this.spacing(),
        notation: this.notation(),
        symbols: this.symbols(),
        layout: this.layout(),
        fontSize: this.fontSize(),
        editorFontSize: this.editorFontSize(),
      });
      return;
    }

    if (document.languageId !== "yeti") {
      this.post({
        type: "data",
        data: buildDiagramData([], {
          hasSchema: false,
          fileName: null,
          filePath: null,
          errorCount: 0,
        }),
        dialect: currentDialect(this.context),
        positions: {},
        collapsed: [],
        colors: this.colors(),
        spacing: this.spacing(),
        notation: this.notation(),
        symbols: this.symbols(),
        layout: this.layout(),
        fontSize: this.fontSize(),
        editorFontSize: this.editorFontSize(),
      });
      return;
    }

    const data = loadDiagramData(document);

    this.post({
      type: "data",
      data,
      dialect: currentDialect(this.context),
      positions: this.positions(),
      collapsed: this.collapsed(),
      colors: this.colors(),
      spacing: this.spacing(),
      notation: this.notation(),
      symbols: this.symbols(),
      layout: this.layout(),
      fontSize: this.fontSize(),
      editorFontSize: this.editorFontSize(),
    });
  }

  private layout(): DiagramLayout {
    const value = vscode.workspace
      .getConfiguration("yeti")
      .get<string>("diagram.layout", "snowflake");

    switch (value) {
      case "top-down":
        return "vertical";
      case "left-right":
        return "horizontal";
      case "elk-layered":
        return "snowflake";
      case "vertical":
      case "horizontal":
      case "force-directed":
      case "snowflake":
      case "manual":
        return value;
      default:
        return "snowflake";
    }
  }

  private fontSize(): number {
    return vscode.workspace
      .getConfiguration("yeti")
      .get<number>("diagram.fontSize", 0);
  }

  private editorFontSize(): number {
    return vscode.workspace
      .getConfiguration("editor")
      .get<number>("fontSize", 14);
  }

  private spacing(): number {
    const value = vscode.workspace
      .getConfiguration("yeti")
      .get<number>("diagram.spacing", 80);
    return Number.isFinite(value)
      ? Math.min(200, Math.max(24, value))
      : 80;
  }

  private notation(): Notation {
    const value = vscode.workspace
      .getConfiguration("yeti")
      .get<string>("diagram.notation", "crows-foot");
    return isNotation(value) ? value : "crows-foot";
  }

  private symbols(): SymbolsMode {
    const value = vscode.workspace
      .getConfiguration("yeti")
      .get<string>("diagram.symbols", "auto");
    return isSymbolsMode(value) ? value : "auto";
  }

  private positions(): Positions {
    if (!this.schemaUri) return {};
    return (
      this.context.workspaceState.get<Positions>(
        this.positionsKey(this.schemaUri)
      ) ?? {}
    );
  }

  private positionsKey(uri: vscode.Uri): string {
    return positionsStateKey(uri.toString());
  }

  private collapsed(): string[] {
    if (!this.schemaUri) return [];
    return (
      this.context.workspaceState.get<string[]>(
        this.collapsedKey(this.schemaUri)
      ) ?? []
    );
  }

  private collapsedKey(uri: vscode.Uri): string {
    return collapsedStateKey(uri.toString());
  }

  private colors(): Record<string, string> {
    if (!this.schemaUri) return {};
    return (
      this.context.workspaceState.get<Record<string, string>>(
        this.colorsKey(this.schemaUri)
      ) ?? {}
    );
  }

  private colorsKey(uri: vscode.Uri): string {
    return colorsStateKey(uri.toString());
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== "object") return;
    const data = message as Record<string, unknown>;

    try {
      switch (data.type) {
        case "ready":
          await this.update();
          break;

        case "generate":
          await this.generate(
            isDialect(data.dialect) ? data.dialect : undefined
          );
          break;

        case "selectDialect":
          if (!isDialect(data.dialect)) return;
          await setDialect(this.context, data.dialect);
          this.options.onDialectChanged(data.dialect);
          this.post({ type: "dialect", dialect: data.dialect });
          break;

        case "setLayout":
          if (!isLayout(data.layout)) return;
          await this.setLayout(
            data.layout,
            isPositions(data.positions) ? data.positions : undefined
          );
          break;

        case "setSpacing": {
          if (typeof data.spacing !== "number" || !Number.isFinite(data.spacing)) {
            return;
          }
          const spacing = Math.min(200, Math.max(24, data.spacing));
          await this.updateSetting("diagram.spacing", spacing);
          if (this.schemaUri && this.layout() !== "manual") {
            await this.context.workspaceState.update(
              this.positionsKey(this.schemaUri),
              undefined
            );
          }
          await this.update();
          break;
        }

        case "setNotation":
          if (!isNotation(data.notation)) return;
          await this.updateSetting("diagram.notation", data.notation);
          await this.update();
          break;

        case "setSymbols":
          if (!isSymbolsMode(data.symbols)) return;
          await this.updateSetting("diagram.symbols", data.symbols);
          await this.update();
          break;

        case "exportSvg": {
          const document = await this.export();
          if (!document) {
            this.post({
              type: "status",
              message: "Open a Yeti schema or diagram first.",
            });
            return;
          }
          const exported = await exportDiagram(this.context, document);
          if (exported) {
            this.post({ type: "status", message: "Exported SVG" });
          }
          break;
        }

        case "savePositions":
          if (!this.schemaUri || !isPositions(data.positions)) return;
          await this.context.workspaceState.update(
            this.positionsKey(this.schemaUri),
            data.positions
          );
          break;

        case "resetLayout":
          if (!this.schemaUri) return;
          await this.context.workspaceState.update(
            this.positionsKey(this.schemaUri),
            undefined
          );
          await this.context.workspaceState.update(
            this.collapsedKey(this.schemaUri),
            undefined
          );
          await this.update();
          break;

        case "saveColors":
          if (!this.schemaUri || !isColors(data.colors)) return;
          await this.context.workspaceState.update(
            this.colorsKey(this.schemaUri),
            data.colors
          );
          break;

        case "saveCollapsed":
          if (!this.schemaUri || !isStringArray(data.collapsed)) return;
          await this.context.workspaceState.update(
            this.collapsedKey(this.schemaUri),
            data.collapsed
          );
          break;

        case "openSchema":
          await this.openSchema();
          break;

        case "reveal":
          await this.revealSymbol(data);
          break;

        case "showProblems":
          await vscode.commands.executeCommand(
            "workbench.actions.view.problems"
          );
          break;
      }
    } catch (error) {
      this.post({
        type: "status",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async updateSetting(key: string, value: unknown): Promise<void> {
    const target = vscode.workspace.workspaceFolders?.length
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;
    await vscode.workspace
      .getConfiguration("yeti")
      .update(key, value, target);
  }

  private async setLayout(
    layout: DiagramLayout,
    positions?: Positions
  ): Promise<void> {
    const target = vscode.workspace.workspaceFolders?.length
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;

    await vscode.workspace
      .getConfiguration("yeti")
      .update("diagram.layout", layout, target);

    if (this.schemaUri) {
      if (layout === "manual" && positions) {
        await this.context.workspaceState.update(
          this.positionsKey(this.schemaUri),
          positions
        );
      } else if (layout !== "manual") {
        await this.context.workspaceState.update(
          this.positionsKey(this.schemaUri),
          undefined
        );
      }
    }

    await this.update();
  }

  private async generate(dialect: Dialect | undefined): Promise<void> {
    if (this.busy || !this.schemaUri) return;

    let document: vscode.TextDocument;
    try {
      document = await vscode.workspace.openTextDocument(this.schemaUri);
    } catch {
      return;
    }

    if (document.languageId !== "yeti") return;

    const selected = dialect ?? currentDialect(this.context);
    await setDialect(this.context, selected);
    this.options.onDialectChanged(selected);
    this.busy = true;
    this.post({ type: "busy", value: true });

    try {
      const result = await generateForDocument(document, selected);
      this.post({ type: "status", message: result.message });
      await this.update();
    } catch (error) {
      this.post({
        type: "status",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.busy = false;
      this.post({ type: "busy", value: false });
    }
  }

  private async openSchema(): Promise<void> {
    const selection = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { "Yeti schema": ["yeti"] },
      openLabel: "Open schema",
    });

    const uri = selection?.[0];
    if (!uri) return;

    this.schemaUri = uri;
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, { preview: false });
    this.scheduleUpdate();
  }

  private async revealSymbol(message: Record<string, unknown>): Promise<void> {
    const line = typeof message.line === "number" ? message.line : undefined;
    if (!line) return;

    const column = typeof message.column === "number" ? message.column : 1;
    const file =
      typeof message.file === "string" && message.file
        ? vscode.Uri.file(message.file)
        : this.schemaUri;

    if (!file) return;

    const document = await vscode.workspace.openTextDocument(file);
    const editor = await vscode.window.showTextDocument(document, {
      preview: false,
      preserveFocus: false,
    });
    const position = new vscode.Position(
      Math.max(0, line - 1),
      Math.max(0, column - 1)
    );

    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(
      new vscode.Range(position, position),
      vscode.TextEditorRevealType.InCenter
    );
  }

  private async currentDocument(): Promise<
    vscode.TextDocument | undefined
  > {
    if (!this.schemaUri) return undefined;
    try {
      return await vscode.workspace.openTextDocument(this.schemaUri);
    } catch {
      return undefined;
    }
  }

  async export(): Promise<vscode.TextDocument | undefined> {
    return this.currentDocument();
  }

  async chooseLayout(): Promise<void> {
    const options: Array<
      vscode.QuickPickItem & { value: DiagramLayout }
    > = [
      {
        label: "Snowflake",
        description: "Radial rings around a central table",
        value: "snowflake",
      },
      {
        label: "Vertical",
        description: "Parents above their dependents",
        value: "vertical",
      },
      {
        label: "Horizontal",
        description: "Parents to the left of their dependents",
        value: "horizontal",
      },
      {
        label: "Force-directed",
        description: "Springs along relationships, repulsion between tables",
        value: "force-directed",
      },
    ];
    const current = this.layout();
    for (const option of options) {
      if (option.value === current) option.description = `${option.description ?? ""} (current)`;
    }
    const picked = await vscode.window.showQuickPick(options, {
      title: "Diagram layout",
      placeHolder: "Choose a layout",
    });
    if (!picked) return;
    await this.setLayout(picked.value, {});
  }

  async chooseSpacing(): Promise<void> {
    const current = this.spacing();
    const options = [40, 60, 80, 100, 120, 160, 200].map((value) => ({
      label: `${value} px`,
      description: value === current ? "current" : undefined,
      value,
    }));
    const picked = await vscode.window.showQuickPick(options, {
      title: "Diagram spacing",
      placeHolder: "Target gap between tables",
    });
    if (!picked) return;
    await this.updateSetting("diagram.spacing", picked.value);
    if (this.schemaUri) {
      await this.context.workspaceState.update(
        this.positionsKey(this.schemaUri),
        undefined
      );
    }
    await this.update();
  }

  async chooseNotation(): Promise<void> {
    const current = this.notation();
    const picked = await vscode.window.showQuickPick(
      [
        {
          label: "Crow’s Foot",
          description:
            current === "crows-foot" ? "current" : "Fork, bar and circle glyphs",
          value: "crows-foot" as const,
        },
        {
          label: "Numeric",
          description:
            current === "numeric" ? "current" : "1 or * at each endpoint",
          value: "numeric" as const,
        },
      ],
      {
        title: "Relationship notation",
        placeHolder: "Choose a symbol style",
      }
    );
    if (!picked) return;
    await this.updateSetting("diagram.notation", picked.value);
    await this.update();
  }

  async chooseSymbols(): Promise<void> {
    const current = this.symbols();
    const picked = await vscode.window.showQuickPick(
      [
        {
          label: "On demand",
          description: current === "auto" ? "current" : "Hover a line to see its symbols",
          value: "auto" as const,
        },
        {
          label: "Always",
          description: current === "always" ? "current" : "Show every relationship symbol",
          value: "always" as const,
        },
        {
          label: "Hidden",
          description: current === "hidden" ? "current" : "Hide symbols in the diagram and exports",
          value: "hidden" as const,
        },
      ],
      {
        title: "Relationship symbols",
        placeHolder: "Choose when symbols appear",
      }
    );
    if (!picked) return;
    await this.updateSetting("diagram.symbols", picked.value);
    await this.update();
  }

  async compareLayouts(): Promise<void> {
    const document = await this.currentDocument();
    if (!document) {
      void vscode.window.showErrorMessage(
        "Yeti: Open a Yeti schema or diagram first."
      );
      return;
    }

    const data = loadDiagramData(document);
    if (data.nodes.length === 0) return;
    const schema = toLayoutSchema(data, {
      collapsed: new Set(this.collapsed()),
      scale: 1,
    });
    const results = compareDiagramLayouts(schema, {
      spacing: this.spacing(),
    });
    const labels: Record<string, string> = {
      hierarchical: "Hierarchical",
      radial: "Radial",
      "force-directed": "Force-directed",
    };
    const current = this.layout();
    const options = results.map((diagram) => {
      const value: DiagramLayout =
        diagram.algorithm === "radial"
          ? "snowflake"
          : diagram.algorithm === "force-directed"
            ? "force-directed"
            : diagram.orientation === "vertical"
              ? "vertical"
              : "horizontal";
      return {
        label: labels[diagram.algorithm] ?? diagram.algorithm,
        description: `${diagram.crossings} crossings · ${diagram.overlaps} overlaps · ${diagram.width} × ${diagram.height}`,
        detail:
          value === current
            ? "Current layout"
            : "Press Enter to use this layout",
        value,
      };
    });
    const picked = await vscode.window.showQuickPick(options, {
      title: "Compare diagram layouts",
      placeHolder: "Choose a layout to apply",
    });
    if (!picked) return;
    await this.setLayout(picked.value, {});
  }

  private post(message: unknown): void {
    void this.panel?.webview.postMessage(message);
  }
}

function isLayout(value: unknown): value is DiagramLayout {
  return (
    value === "snowflake" ||
    value === "vertical" ||
    value === "horizontal" ||
    value === "force-directed" ||
    value === "manual"
  );
}

function isColors(value: unknown): value is Record<string, string> {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value as Record<string, unknown>).every(
      (item) => typeof item === "string"
    )
  );
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function isPositions(value: unknown): value is Positions {
  if (!value || typeof value !== "object") return false;

  return Object.values(value as Record<string, unknown>).every((item) => {
    if (!item || typeof item !== "object") return false;
    const position = item as Record<string, unknown>;
    return typeof position.x === "number" && typeof position.y === "number";
  });
}
