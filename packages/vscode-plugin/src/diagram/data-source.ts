import { basename, resolve } from "node:path";
import * as vscode from "vscode";
import {
  expandPartials,
  YetiParser,
  type Namespace,
  type YetiError,
} from "@yeti-org/parse";
import { loadProject } from "@yeti-org/project";
import { buildDiagramData, type DiagramData } from "@yeti-org/diagram/data";

/** Parse a Yeti document, resolving imports when it is saved on disk. */
export function loadDiagramData(
  document: vscode.TextDocument
): DiagramData {
  const filePath =
    document.uri.scheme === "file" ? document.uri.fsPath : null;
  const openText = new Map<string, string>();
  for (const open of vscode.workspace.textDocuments) {
    if (open.uri.scheme === "file") {
      openText.set(resolve(open.uri.fsPath), open.getText());
    }
  }

  let ast: Namespace[];
  let errors: YetiError[];

  if (filePath) {
    const project = loadProject(filePath, {
      readFile: (file) => openText.get(resolve(file)),
    });
    ast = project.ast;
    errors = project.errors;
  } else {
    const parsed = new YetiParser(document.getText()).parse();
    ast = parsed.ast;
    errors = parsed.errors;
  }

  const expanded = expandPartials(ast);
  return buildDiagramData(expanded.ast, {
    hasSchema: true,
    fileName: basename(document.fileName) || "schema.yeti",
    filePath,
    errorCount: errors.length + expanded.errors.length,
  });
}
