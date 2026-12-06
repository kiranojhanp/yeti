import { EXIT, formatDiagnostic, formatReadError } from "../errors";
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

  const { errors } = parsed;

  if (options.json) {
    process.stdout.write(
      JSON.stringify({ ok: errors.length === 0, errors }, null, 2) + "\n"
    );
  } else if (errors.length === 0) {
    process.stdout.write(`${file}: OK\n`);
  } else {
    for (const error of errors) {
      process.stderr.write(formatDiagnostic(file, error) + "\n");
    }
  }

  return errors.length === 0 ? EXIT.OK : EXIT.FINDINGS;
}
