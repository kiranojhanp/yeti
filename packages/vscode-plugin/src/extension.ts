import * as path from "node:path";
import * as vscode from "vscode";
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
  TransportKind,
} from "vscode-languageclient/node";
import { compileActiveDocument, type CompileOutcome } from "./compile";
import { currentDialect, selectDialect as pickDialect } from "./dialect-state";
import { DIALECT_LABELS } from "./dialects";
import {
  hasGeneratedSql,
  regenerateGeneratedSql,
  registerGeneratedSqlDocuments,
  saveGeneratedSql,
  showGeneratedSql,
  uriForSchema,
} from "./generated";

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

  const reportProblems = async (outcome: CompileOutcome): Promise<void> => {
    if (outcome.kind !== "compiled") return;

    if (outcome.generationError) {
      void vscode.window.showErrorMessage(
        `Yeti: ${DIALECT_LABELS[outcome.dialect]} generation failed: ${outcome.generationError}`
      );
      return;
    }

    if (outcome.errors.length === 0) return;

    const first = outcome.errors[0]!;
    const location = first.loc
      ? `${path.basename(first.loc.file ?? outcome.fileName)}:${first.loc.startLine}:${first.loc.startColumn} `
      : "";
    const action = await vscode.window.showErrorMessage(
      `Yeti: ${outcome.errors.length} parse error${
        outcome.errors.length === 1 ? "" : "s"
      }. ${location}${first.message}`,
      "Show Problems"
    );

    if (action) {
      await vscode.commands.executeCommand("workbench.actions.view.problems");
    }
  };

  const generate = async (): Promise<void> => {
    const outcome = await compileActiveDocument(currentDialect(context));

    if (outcome.kind === "no-editor") {
      void vscode.window.showErrorMessage("Yeti: open a .yeti file first.");
      return;
    }

    if (outcome.kind === "not-yeti") {
      void vscode.window.showErrorMessage(
        "Yeti: the active editor is not a .yeti file."
      );
      return;
    }

    if (outcome.kind === "cancelled") return;

    if (outcome.errors.length > 0 || outcome.generationError) {
      await reportProblems(outcome);
      return;
    }

    if (outcome.sql === null) return;

    await showGeneratedSql(outcome, outcome.sql);
  };

  context.subscriptions.push(
    status,
    registerGeneratedSqlDocuments(),

    vscode.commands.registerCommand("yeti.generateSql", generate),

    vscode.commands.registerCommand("yeti.regenerateSql", async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor?.document.uri.scheme !== "yeti-sql") return;

      const outcome = await regenerateGeneratedSql(
        editor.document.uri,
        currentDialect(context)
      );

      if (outcome?.kind === "compiled") {
        await reportProblems(outcome);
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

      const editor = vscode.window.activeTextEditor;
      if (editor?.document.uri.scheme === "yeti-sql") {
        const outcome = await regenerateGeneratedSql(
          editor.document.uri,
          picked
        );
        if (outcome?.kind === "compiled") {
          await reportProblems(outcome);
        }
        return;
      }

      if (
        editor?.document.languageId === "yeti" &&
        hasGeneratedSql(editor.document.uri)
      ) {
        const outcome = await regenerateGeneratedSql(
          uriForSchema(editor.document.uri),
          picked
        );
        if (outcome?.kind === "compiled") {
          await reportProblems(outcome);
        }
      }
    }),

    vscode.window.onDidChangeActiveTextEditor(() => {
      refreshStatus();
    }),

    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("yeti.defaultDialect")) {
        refreshStatus();
      }
    })
  );

  refreshStatus();

  await client.start();
}

export function deactivate(): Thenable<void> | undefined {
  return client?.stop();
}
