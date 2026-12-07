import * as path from "node:path";
import * as vscode from "vscode";
import { YetiParser, type Namespace, type YetiError } from "@yeti-org/parse";
import { loadProject } from "@yeti-org/project";
import { DIALECT_LABELS, generateSQL, type Dialect } from "../dialects";

const IMPORT_PATTERN = /^\s*(?:use\s+\*\s+from|import)\s+['"]/m;

export async function generateSql(dialect: Dialect): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showErrorMessage(
      "Yeti: open a .yeti file before generating SQL."
    );
    return;
  }

  const document = editor.document;
  if (document.languageId !== "yeti") {
    void vscode.window.showErrorMessage(
      "Yeti: the active editor is not a .yeti file."
    );
    return;
  }

  const text = document.getText();
  const hasImports = IMPORT_PATTERN.test(text);
  const canLoadProject = hasImports && document.uri.scheme === "file";

  if (canLoadProject && document.isDirty) {
    const choice = await vscode.window.showWarningMessage(
      "This schema imports other files. Save it before generating so the imports resolve.",
      "Save and Generate",
      "Generate From Editor"
    );

    if (!choice) return;

    if (choice === "Save and Generate") {
      const saved = await document.save();
      if (!saved) return;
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

  if (errors.length > 0) {
    const summary = describeError(errors[0]!);
    const action = await vscode.window.showErrorMessage(
      `Yeti: ${errors.length} parse error${
        errors.length === 1 ? "" : "s"
      }. ${summary}`,
      "Show Problems"
    );

    if (action) {
      await vscode.commands.executeCommand("workbench.actions.view.problems");
    }
    return;
  }

  try {
    const sql = generateSQL(ast, dialect);
    const output = await vscode.workspace.openTextDocument({
      content: sql.endsWith("\n") ? sql : `${sql}\n`,
      language: "sql",
    });
    await vscode.window.showTextDocument(output, { preview: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(
      `Yeti: ${DIALECT_LABELS[dialect]} generation failed: ${message}`
    );
  }
}

function describeError(error: YetiError): string {
  if (!error.loc) return error.message;

  const file = error.loc.file ? `${path.basename(error.loc.file)}:` : "";
  return `${file}${error.loc.startLine}:${error.loc.startColumn} ${error.message}`;
}
