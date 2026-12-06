import { EXIT, formatDiagnostic, formatReadError } from "../errors";
import { parseSchemaFile } from "../io";

export interface ParseOptions {
  json?: boolean;
}

export function runParse(file: string, options: ParseOptions = {}): number {
  let parsed: ReturnType<typeof parseSchemaFile>;
  try {
    parsed = parseSchemaFile(file);
  } catch (error) {
    process.stderr.write(`${formatReadError(file, error)}\n`);
    return EXIT.USAGE;
  }

  const { ast, errors } = parsed;

  if (errors.length > 0) {
    if (options.json) {
      process.stdout.write(
        JSON.stringify({ ok: false, ast, errors }, null, 2) + "\n"
      );
    } else {
      for (const error of errors) {
        process.stderr.write(formatDiagnostic(file, error) + "\n");
      }
    }
    return EXIT.FINDINGS;
  }

  process.stdout.write(JSON.stringify(ast, null, 2) + "\n");
  return EXIT.OK;
}
