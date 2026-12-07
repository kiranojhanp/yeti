import * as path from "node:path";
import * as vscode from "vscode";
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
  TransportKind,
} from "vscode-languageclient/node";
import { currentDialect, selectDialect as pickDialect } from "./dialect-state";
import { DIALECT_LABELS } from "./dialects";
import { YetiPanel } from "./panel";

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

  context.subscriptions.push(
    status,

    vscode.commands.registerCommand("yeti.generateSql", () =>
      YetiPanel.show(context, refreshStatus, { generate: true })
    ),

    vscode.commands.registerCommand("yeti.openPanel", () =>
      YetiPanel.show(context, refreshStatus, { generate: false })
    ),

    vscode.commands.registerCommand("yeti.selectDialect", async () => {
      const picked = await pickDialect(context);
      if (!picked) return;

      refreshStatus();
      YetiPanel.updateDialect(picked);
    }),

    vscode.window.onDidChangeActiveTextEditor(() => {
      refreshStatus();
      YetiPanel.syncActiveEditor();
    }),

    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("yeti.defaultDialect")) {
        refreshStatus();
        YetiPanel.updateDialect(currentDialect(context));
      }
    })
  );

  refreshStatus();
  YetiPanel.syncActiveEditor();

  await client.start();
}

export function deactivate(): Thenable<void> | undefined {
  return client?.stop();
}
