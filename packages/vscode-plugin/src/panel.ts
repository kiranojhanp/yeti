import { randomBytes } from "node:crypto";
import * as path from "node:path";
import * as vscode from "vscode";
import { compileActiveDocument } from "./compile";
import { currentDialect, setDialect } from "./dialect-state";
import { isDialect, type Dialect } from "./dialects";
import { getPanelHtml } from "./panel-html";

interface PanelProblem {
  message: string;
  severity: "error" | "warning";
  line?: number;
  column?: number;
  file?: string;
  code?: string;
}

interface PanelState {
  dialect: Dialect;
  fileName: string | null;
  filePath: string | null;
  dirty: boolean;
  hasEditor: boolean;
  sql: string | null;
  errors: PanelProblem[];
  generating: boolean;
  generationError: string | null;
}

type DialectChanged = (dialect: Dialect) => void;

export class YetiPanel {
  private static current: YetiPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly context: vscode.ExtensionContext;
  private readonly onDialectChanged: DialectChanged;
  private state: PanelState;
  private ready = false;
  private disposed = false;

  private constructor(
    context: vscode.ExtensionContext,
    onDialectChanged: DialectChanged
  ) {
    this.context = context;
    this.onDialectChanged = onDialectChanged;
    this.state = {
      dialect: currentDialect(context),
      fileName: null,
      filePath: null,
      dirty: false,
      hasEditor: false,
      sql: null,
      errors: [],
      generating: false,
      generationError: null,
    };

    this.panel = vscode.window.createWebviewPanel(
      "yeti.panel",
      "Yeti",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );

    this.panel.webview.html = getPanelHtml({
      cspSource: this.panel.webview.cspSource,
      nonce: randomBytes(16).toString("base64"),
    });

    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((message) => {
        void this.handleMessage(message);
      }),
      this.panel.onDidDispose(() => this.handleDispose())
    );

    void this.syncContext();
  }

  static show(
    context: vscode.ExtensionContext,
    onDialectChanged: DialectChanged,
    options: { generate: boolean }
  ): YetiPanel {
    if (!YetiPanel.current || YetiPanel.current.disposed) {
      YetiPanel.current = new YetiPanel(context, onDialectChanged);
    }

    const current = YetiPanel.current;
    current.panel.reveal(
      current.panel.viewColumn ?? vscode.ViewColumn.Beside,
      true
    );

    if (options.generate) {
      void current.generate();
    } else {
      void current.syncContext();
    }

    return current;
  }

  static syncActiveEditor(): void {
    if (YetiPanel.current && !YetiPanel.current.disposed) {
      void YetiPanel.current.syncContext();
    }
  }

  static updateDialect(dialect: Dialect): void {
    const current = YetiPanel.current;
    if (!current || current.disposed) return;

    const hadOutput =
      current.state.sql !== null || current.state.errors.length > 0;
    current.state.dialect = dialect;
    current.pushState();

    if (hadOutput) {
      void current.generate();
    }
  }

  private async syncContext(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    const isYeti = editor?.document.languageId === "yeti";

    // Keep the last output when focus moves to a non-Yeti editor (for example
    // the generated SQL opened with "Open in editor"). Only a different Yeti
    // document resets the panel.
    if (!isYeti) {
      this.state.hasEditor = false;
      this.state.dirty = false;
      this.state.dialect = currentDialect(this.context);
      this.pushState();
      return;
    }

    const fileName = path.basename(editor.document.fileName) || "schema.yeti";

    if (fileName !== this.state.fileName) {
      this.state.sql = null;
      this.state.errors = [];
      this.state.generationError = null;
      this.state.generating = false;
    }

    this.state.fileName = fileName;
    this.state.filePath =
      editor.document.uri.scheme === "file" ? editor.document.uri.fsPath : null;
    this.state.dirty = Boolean(editor.document.isDirty);
    this.state.hasEditor = true;
    this.state.dialect = currentDialect(this.context);

    this.pushState();
  }

  private async generate(): Promise<void> {
    if (this.state.generating) return;

    this.state.generating = true;
    this.pushState();

    try {
      const outcome = await compileActiveDocument(currentDialect(this.context));

      if (outcome.kind === "cancelled") {
        this.state.generating = false;
        this.pushState();
        return;
      }

      if (outcome.kind === "no-editor" || outcome.kind === "not-yeti") {
        this.state.generating = false;
        this.pushState();
        this.toast(
          outcome.kind === "no-editor"
            ? "Open a .yeti file first"
            : "Active editor is not a .yeti file"
        );
        return;
      }

      const errors: PanelProblem[] = outcome.errors.map((error) => {
        const fromActiveFile =
          !error.loc?.file ||
          !outcome.filePath ||
          error.loc.file === outcome.filePath;

        return {
          message: error.message,
          severity: error.severity === "warning" ? "warning" : "error",
          line: fromActiveFile ? error.loc?.startLine : undefined,
          column: fromActiveFile ? error.loc?.startColumn : undefined,
          file: error.loc?.file ? path.basename(error.loc.file) : undefined,
          code: error.code,
        };
      });

      this.state = {
        ...this.state,
        generating: false,
        dialect: outcome.dialect,
        fileName: outcome.fileName,
        filePath: outcome.filePath,
        dirty: outcome.dirty,
        hasEditor: true,
        sql: outcome.sql,
        errors,
        generationError: outcome.generationError,
      };

      this.pushState();

      if (outcome.generationError) {
        this.toast("Generation failed");
      }
    } catch (error) {
      this.state.generating = false;
      this.state.generationError =
        error instanceof Error ? error.message : String(error);
      this.pushState();
      this.toast("Generation failed");
    }
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== "object") return;

    const data = message as Record<string, unknown>;

    try {
      switch (data.type) {
        case "ready":
          this.ready = true;
          this.pushState();
          break;

        case "generate":
          await this.generate();
          break;

        case "selectDialect":
          if (!isDialect(data.dialect)) return;
          await setDialect(this.context, data.dialect);
          this.onDialectChanged(data.dialect);
          await this.generate();
          break;

        case "copy":
          await this.copy();
          break;

        case "save":
          await this.save();
          break;

        case "open":
          await this.openInEditor();
          break;

        case "showProblems":
          await vscode.commands.executeCommand(
            "workbench.actions.view.problems"
          );
          break;

        case "reveal":
          if (typeof data.line !== "number") return;
          await this.reveal(
            data.line,
            typeof data.column === "number" ? data.column : 1
          );
          break;
      }
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error));
    }
  }

  private async copy(): Promise<void> {
    if (!this.state.sql) return;

    await vscode.env.clipboard.writeText(this.state.sql);
    this.toast("Copied");
  }

  private async save(): Promise<void> {
    if (!this.state.sql) return;

    const base = (this.state.fileName ?? "schema").replace(/\.yeti$/i, "");
    const fileName = `${base}.${this.state.dialect}.sql`;
    const folder = vscode.workspace.workspaceFolders?.[0];

    const defaultUri = this.state.filePath
      ? vscode.Uri.file(path.join(path.dirname(this.state.filePath), fileName))
      : folder
        ? vscode.Uri.joinPath(folder.uri, fileName)
        : undefined;

    const uri = await vscode.window.showSaveDialog({
      defaultUri,
      filters: { SQL: ["sql"] },
      saveLabel: "Save SQL",
    });

    if (!uri) return;

    await vscode.workspace.fs.writeFile(
      uri,
      Buffer.from(this.state.sql, "utf8")
    );
    this.toast("Saved");
  }

  private async openInEditor(): Promise<void> {
    if (!this.state.sql) return;

    const document = await vscode.workspace.openTextDocument({
      content: this.state.sql,
      language: "sql",
    });
    await vscode.window.showTextDocument(document, { preview: false });
  }

  private async reveal(line: number, column: number): Promise<void> {
    if (!this.state.filePath) return;

    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.file(this.state.filePath)
    );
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

  private toast(message: string): void {
    this.post({ type: "toast", message });
  }

  private pushState(): void {
    this.post({ type: "state", state: this.state });
  }

  private post(message: unknown): void {
    if (!this.ready || this.disposed) return;
    void this.panel.webview.postMessage(message);
  }

  private handleDispose(): void {
    this.disposed = true;
    YetiPanel.current = undefined;
    while (this.disposables.length > 0) {
      this.disposables.pop()?.dispose();
    }
  }
}
