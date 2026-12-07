import type { YetiError } from "@yeti-org/parse";
import {
  DiagnosticSeverity,
  type Diagnostic,
} from "vscode-languageserver/node";
import { toLspRange } from "./symbols";

export function toLspDiagnostic(error: YetiError): Diagnostic {
  return {
    range: error.loc
      ? toLspRange(error.loc)
      : {
          start: { line: 0, character: 0 },
          end: { line: 0, character: 1 },
        },
    severity:
      error.severity === "error"
        ? DiagnosticSeverity.Error
        : DiagnosticSeverity.Warning,
    code: error.code,
    source: "yeti",
    message: error.message,
  };
}

export function toLspDiagnostics(errors: YetiError[]): Diagnostic[] {
  return errors.map(toLspDiagnostic);
}
