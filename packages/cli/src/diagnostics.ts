import type { Namespace, YetiError } from "@yeti-org/parse";
import { validate } from "@yeti-org/validate";
import { formatDiagnostic } from "./errors";

export function collectDiagnostics(
  ast: Namespace[],
  parseErrors: YetiError[],
  extra: YetiError[] = []
): YetiError[] {
  return [...parseErrors, ...extra, ...validate(ast, { deprecations: true })];
}

export function hasErrors(diagnostics: YetiError[]): boolean {
  return diagnostics.some((diagnostic) => diagnostic.severity === "error");
}

export function reportDiagnostics(
  file: string,
  diagnostics: YetiError[],
  json?: boolean
): void {
  if (json) {
    process.stdout.write(
      JSON.stringify(
        { ok: !hasErrors(diagnostics), errors: diagnostics },
        null,
        2
      ) + "\n"
    );
    return;
  }

  for (const diagnostic of diagnostics) {
    process.stderr.write(formatDiagnostic(file, diagnostic) + "\n");
  }
}
