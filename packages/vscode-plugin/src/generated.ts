import * as path from "node:path";
import * as vscode from "vscode";
import { compileDocument, type CompileOutcome } from "./compile";
import type { Dialect } from "./dialects";

const SCHEME = "yeti-sql";

interface GeneratedEntry {
  content: string;
  schemaUri: vscode.Uri;
  dialect: Dialect;
}

type CompiledOutcome = Extract<CompileOutcome, { kind: "compiled" }>;

const entries = new Map<string, GeneratedEntry>();
const emitter = new vscode.EventEmitter<vscode.Uri>();

const provider: vscode.TextDocumentContentProvider = {
  onDidChange: emitter.event,
  provideTextDocumentContent(uri) {
    return entries.get(uri.toString())?.content ?? "";
  },
};

/** Register the read-only `yeti-sql:` document provider. */
export function registerGeneratedSqlDocuments(): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, provider),
    emitter
  );
}

/** The stable virtual document that holds generated SQL for a schema file. */
export function uriForSchema(schemaUri: vscode.Uri): vscode.Uri {
  const relative =
    schemaUri.scheme === "file"
      ? vscode.workspace.asRelativePath(schemaUri, false)
      : schemaUri.path;
  const base = (relative || "schema.yeti").replace(/\.yeti$/i, "");
  const clean = base.replace(/^\/+/, "");

  return vscode.Uri.from({
    scheme: SCHEME,
    path: `/${clean}.generated.sql`,
  });
}

export function hasGeneratedSql(schemaUri: vscode.Uri): boolean {
  return entries.has(uriForSchema(schemaUri).toString());
}

/** Open or refresh the native editor that shows generated SQL. */
export async function showGeneratedSql(
  outcome: CompiledOutcome,
  sql: string
): Promise<void> {
  const uri = uriForSchema(outcome.documentUri);

  entries.set(uri.toString(), {
    content: sql,
    schemaUri: outcome.documentUri,
    dialect: outcome.dialect,
  });
  emitter.fire(uri);

  let document = await vscode.workspace.openTextDocument(uri);
  if (document.languageId !== "sql") {
    document = await vscode.languages.setTextDocumentLanguage(document, "sql");
  }

  await vscode.window.showTextDocument(document, {
    viewColumn: vscode.ViewColumn.Beside,
    preserveFocus: true,
    preview: false,
  });
}

/** Recompile an open generated document from its source schema. */
export async function regenerateGeneratedSql(
  uri: vscode.Uri,
  dialect: Dialect
): Promise<CompileOutcome | undefined> {
  const entry = entries.get(uri.toString());
  if (!entry) return undefined;

  let document: vscode.TextDocument;
  try {
    document = await vscode.workspace.openTextDocument(entry.schemaUri);
  } catch {
    return undefined;
  }

  const outcome = await compileDocument(document, dialect);

  if (outcome.kind === "compiled" && outcome.sql !== null) {
    entries.set(uri.toString(), {
      content: outcome.sql,
      schemaUri: entry.schemaUri,
      dialect: outcome.dialect,
    });
    emitter.fire(uri);
  }

  return outcome;
}

/** Save the generated SQL to a real file chosen by the user. */
export async function saveGeneratedSql(uri: vscode.Uri): Promise<void> {
  const entry = entries.get(uri.toString());
  if (!entry) return;

  const base =
    entry.schemaUri.scheme === "file"
      ? path.basename(entry.schemaUri.fsPath).replace(/\.yeti$/i, "")
      : "schema";
  const fileName = `${base}.${entry.dialect}.sql`;
  const folder = vscode.workspace.workspaceFolders?.[0];

  const defaultUri =
    entry.schemaUri.scheme === "file"
      ? vscode.Uri.file(
          path.join(path.dirname(entry.schemaUri.fsPath), fileName)
        )
      : folder
        ? vscode.Uri.joinPath(folder.uri, fileName)
        : undefined;

  const target = await vscode.window.showSaveDialog({
    defaultUri,
    filters: { SQL: ["sql"] },
    saveLabel: "Save SQL",
  });

  if (!target) return;

  await vscode.workspace.fs.writeFile(
    target,
    Buffer.from(entry.content, "utf8")
  );
}
