import * as path from "node:path";
import * as vscode from "vscode";
import { compileDocument, type CompileOutcome } from "./compile";
import { DIALECT_LABELS, type Dialect } from "./dialects";
import { showGeneratedSql } from "./generated";

export interface GenerateResult {
  ok: boolean;
  errorCount: number;
  message: string;
}

/** Generate SQL for a document and open it in the native SQL editor. */
export async function generateForDocument(
  document: vscode.TextDocument,
  dialect: Dialect
): Promise<GenerateResult> {
  const outcome = await compileDocument(document, dialect);
  return handleOutcome(outcome, dialect);
}

/** Generate SQL from the active editor. */
export async function generateActive(
  dialect: Dialect
): Promise<GenerateResult> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return {
      ok: false,
      errorCount: 0,
      message: "Open a .yeti file first.",
    };
  }

  return generateForDocument(editor.document, dialect);
}

async function handleOutcome(
  outcome: CompileOutcome,
  dialect: Dialect
): Promise<GenerateResult> {
  if (outcome.kind === "no-editor") {
    return {
      ok: false,
      errorCount: 0,
      message: "Open a .yeti file first.",
    };
  }

  if (outcome.kind === "not-yeti") {
    return {
      ok: false,
      errorCount: 0,
      message: "The active editor is not a .yeti file.",
    };
  }

  if (outcome.kind === "cancelled") {
    return { ok: false, errorCount: 0, message: "Cancelled." };
  }

  if (outcome.errors.length > 0) {
    await reportErrors(outcome);
    return {
      ok: false,
      errorCount: outcome.errors.length,
      message: `${outcome.errors.length} ${
        outcome.errors.length === 1 ? "problem" : "problems"
      }`,
    };
  }

  if (outcome.generationError) {
    void vscode.window.showErrorMessage(
      `Yeti: ${DIALECT_LABELS[dialect]} generation failed: ${outcome.generationError}`
    );
    return {
      ok: false,
      errorCount: 0,
      message: "Generation failed.",
    };
  }

  if (outcome.sql === null) {
    return { ok: false, errorCount: 0, message: "No SQL generated." };
  }

  await showGeneratedSql(outcome, outcome.sql);
  return {
    ok: true,
    errorCount: 0,
    message: `Generated ${DIALECT_LABELS[dialect]} SQL.`,
  };
}

async function reportErrors(
  outcome: Extract<CompileOutcome, { kind: "compiled" }>
): Promise<void> {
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
}
