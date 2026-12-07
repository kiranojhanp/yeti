import type { YetiError } from "@yeti-org/parse";

export const EXIT = {
  OK: 0,
  INTERNAL: 1,
  USAGE: 2,
  FINDINGS: 3,
} as const;

export function formatDiagnostic(file: string, error: YetiError): string {
  const location = error.loc
    ? `${error.loc.file ?? file}:${error.loc.startLine}:${error.loc.startColumn}`
    : file;
  const code = error.code ? ` [${error.code}]` : "";
  return `${location}: ${error.severity}${code}: ${error.message}`;
}

export function formatReadError(file: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `Failed to read "${file}": ${message}`;
}
