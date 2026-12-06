import {
  collectDiagnostics,
  hasErrors,
  reportDiagnostics,
} from "../diagnostics";
import { EXIT, formatReadError } from "../errors";
import { parseSchemaFile } from "../io";

export interface ValidateOptions {
  json?: boolean;
}

export function runValidate(
  file: string,
  options: ValidateOptions = {}
): number {
  let parsed: ReturnType<typeof parseSchemaFile>;
  try {
    parsed = parseSchemaFile(file);
  } catch (error) {
    process.stderr.write(`${formatReadError(file, error)}\n`);
    return EXIT.USAGE;
  }

  const { ast, errors } = parsed;
  const diagnostics = collectDiagnostics(ast, errors);

  if (options.json) {
    reportDiagnostics(file, diagnostics, true);
  } else if (diagnostics.length === 0) {
    process.stdout.write(`${file}: OK\n`);
  } else {
    reportDiagnostics(file, diagnostics);
  }

  return hasErrors(diagnostics) ? EXIT.FINDINGS : EXIT.OK;
}
