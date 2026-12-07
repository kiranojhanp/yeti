import * as path from "node:path";
import * as vscode from "vscode";
import { YetiParser, type Namespace, type YetiError } from "@yeti-org/parse";
import { loadProject } from "@yeti-org/project";
import { generateSQL, type Dialect } from "./dialects";

const IMPORT_PATTERN = /^\s*(?:use\s+\*\s+from|import)\s+['"]/m;

export type CompileOutcome =
  | { kind: "no-editor" }
  | { kind: "not-yeti" }
  | { kind: "cancelled" }
  | {
      kind: "compiled";
      dialect: Dialect;
      documentUri: vscode.Uri;
      fileName: string;
      filePath: string | null;
      dirty: boolean;
      sql: string | null;
      errors: YetiError[];
      generationError: string | null;
    };

/** Compile the active editor's Yeti document for a dialect. */
export async function compileActiveDocument(
  dialect: Dialect
): Promise<CompileOutcome> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return { kind: "no-editor" };

  return compileDocument(editor.document, dialect);
}

/**
 * Compile a Yeti document for a dialect. Resolves imports from disk when the
 * document is saved; otherwise parses the editor contents in memory.
 */
export async function compileDocument(
  document: vscode.TextDocument,
  dialect: Dialect
): Promise<CompileOutcome> {
  if (document.languageId !== "yeti") return { kind: "not-yeti" };

  const text = document.getText();
  const hasImports = IMPORT_PATTERN.test(text);
  const canLoadProject = hasImports && document.uri.scheme === "file";

  if (canLoadProject && document.isDirty) {
    const choice = await vscode.window.showWarningMessage(
      "This schema imports other files. Save it before generating so the imports resolve.",
      "Save and Generate",
      "Generate From Editor"
    );

    if (!choice) return { kind: "cancelled" };

    if (choice === "Save and Generate") {
      const saved = await document.save();
      if (!saved) return { kind: "cancelled" };
    }
  }

  let ast: Namespace[];
  let errors: YetiError[];

  if (canLoadProject && !document.isDirty) {
    const project = loadProject(document.uri.fsPath);
    ast = project.ast;
    errors = project.errors;
  } else {
    const parsed = new YetiParser(text).parse();
    ast = parsed.ast;
    errors = parsed.errors;
  }

  let sql: string | null = null;
  let generationError: string | null = null;

  if (errors.length === 0) {
    try {
      sql = generateSQL(ast, dialect);
    } catch (error) {
      generationError = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    kind: "compiled",
    dialect,
    documentUri: document.uri,
    fileName: path.basename(document.fileName) || "schema.yeti",
    filePath: document.uri.scheme === "file" ? document.uri.fsPath : null,
    dirty: document.isDirty,
    sql,
    errors,
    generationError,
  };
}
