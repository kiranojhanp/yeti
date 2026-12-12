import * as path from "node:path";
import * as vscode from "vscode";
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
  TransportKind,
} from "vscode-languageclient/node";
import {
  hasGeneratedSql,
  regenerateGeneratedSql,
  registerGeneratedSqlDocuments,
  saveGeneratedSql,
  uriForSchema,
} from "./generated";
import { DiagramPanel } from "./diagram/panel";
import { exportDiagram } from "./export-diagram";
import { currentDialect, selectDialect as pickDialect } from "./dialect-state";
import { DIALECT_LABELS } from "./dialects";
import { generateActive } from "./generate-action";

let client: LanguageClient | undefined;

export async function activate(
  context: vscode.ExtensionContext
): Promise<void> {
  const serverModule = context.asAbsolutePath(path.join("dist", "server.js"));

  const serverOptions: ServerOptions = {
    run: { module: serverModule, transport: TransportKind.ipc },
    debug: {
      module: serverModule,
      transport: TransportKind.ipc,
      options: { execArgv: ["--nolazy", "--inspect=6009"] },
    },
  };

  const clientOptions: LanguageClientOptions = {
    documentSelector: [
      { scheme: "file", language: "yeti" },
      { scheme: "untitled", language: "yeti" },
    ],
    synchronize: {
      fileEvents: vscode.workspace.createFileSystemWatcher("**/*.yeti"),
    },
  };

  client = new LanguageClient(
    "yeti",
    "Yeti Language Server",
    serverOptions,
    clientOptions
  );

  const status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  status.name = "Yeti SQL dialect";
  status.command = "yeti.selectDialect";

  const refreshStatus = (): void => {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId !== "yeti") {
      status.hide();
      return;
    }

    const dialect = currentDialect(context);
    status.text = `$(database) Yeti: ${DIALECT_LABELS[dialect]}`;
    status.tooltip = `Yeti SQL dialect: ${DIALECT_LABELS[dialect]}. Click to change.`;
    status.show();
  };

  const diagram = new DiagramPanel(context, {
    onDialectChanged: refreshStatus,
  });

  context.subscriptions.push(
    status,
    registerGeneratedSqlDocuments(),

    diagram,
    vscode.commands.registerCommand("yeti.openDiagram", () => diagram.open()),

    vscode.commands.registerCommand("yeti.diagram.layout", () =>
      diagram.chooseLayout()
    ),
    vscode.commands.registerCommand("yeti.diagram.spacing", () =>
      diagram.chooseSpacing()
    ),
    vscode.commands.registerCommand("yeti.diagram.notation", () =>
      diagram.chooseNotation()
    ),
    vscode.commands.registerCommand("yeti.diagram.symbols", () =>
      diagram.chooseSymbols()
    ),
    vscode.commands.registerCommand("yeti.diagram.compare", () =>
      diagram.compareLayouts()
    ),

    vscode.commands.registerCommand("yeti.exportDiagram", async () => {
      const tracked = await diagram.export();
      const active = vscode.window.activeTextEditor;
      const document =
        tracked ??
        (active?.document.languageId === "yeti"
          ? active.document
          : undefined);

      if (!document) {
        void vscode.window.showErrorMessage(
          "Yeti: Open a Yeti schema or diagram first."
        );
        return;
      }

      await exportDiagram(context, document);
    }),

    vscode.commands.registerCommand("yeti.generateSql", async () => {
      const result = await generateActive(currentDialect(context));
      if (
        !result.ok &&
        (result.message === "Open a .yeti file first." ||
          result.message === "The active editor is not a .yeti file.")
      ) {
        void vscode.window.showErrorMessage(`Yeti: ${result.message}`);
      }
    }),

    vscode.commands.registerCommand("yeti.regenerateSql", async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor?.document.uri.scheme !== "yeti-sql") return;

      const outcome = await regenerateGeneratedSql(
        editor.document.uri,
        currentDialect(context)
      );

      if (outcome?.kind === "compiled" && outcome.errors.length > 0) {
        const action = await vscode.window.showErrorMessage(
          `Yeti: ${outcome.errors.length} parse error${
            outcome.errors.length === 1 ? "" : "s"
          }.`,
          "Show Problems"
        );
        if (action) {
          await vscode.commands.executeCommand(
            "workbench.actions.view.problems"
          );
        }
      }
    }),

    vscode.commands.registerCommand("yeti.saveGeneratedSql", async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor?.document.uri.scheme !== "yeti-sql") return;
      await saveGeneratedSql(editor.document.uri);
    }),

    vscode.commands.registerCommand("yeti.selectDialect", async () => {
      const picked = await pickDialect(context);
      if (!picked) return;

      refreshStatus();
      diagram.setDialect(picked);

      const editor = vscode.window.activeTextEditor;
      if (editor?.document.uri.scheme === "yeti-sql") {
        await regenerateGeneratedSql(editor.document.uri, picked);
        return;
      }

      if (
        editor?.document.languageId === "yeti" &&
        hasGeneratedSql(editor.document.uri)
      ) {
        await regenerateGeneratedSql(uriForSchema(editor.document.uri), picked);
      }
    }),

    vscode.window.onDidChangeActiveTextEditor(() => {
      refreshStatus();
    }),

    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("yeti.defaultDialect")) {
        refreshStatus();
        diagram.setDialect(currentDialect(context));
      }
    })
  );

  refreshStatus();

  await client.start();
}

export function deactivate(): Thenable<void> | undefined {
  return client?.stop();
}
