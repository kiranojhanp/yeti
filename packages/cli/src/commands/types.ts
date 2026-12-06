import { generateTypes, generateZod } from "@yeti/ts";
import {
  collectDiagnostics,
  hasErrors,
  reportDiagnostics,
} from "../diagnostics";
import { EXIT, formatReadError } from "../errors";
import { parseSchemaFile, writeOutput } from "../io";

export interface TypesOptions {
  zod?: boolean;
  outFile?: string;
  header?: boolean;
  namespacePrefix?: boolean;
  json?: boolean;
}

export function runTypes(
  file: string,
  options: TypesOptions = {}
): number {
  let parsed: ReturnType<typeof parseSchemaFile>;

  try {
    parsed = parseSchemaFile(file);
  } catch (error) {
    process.stderr.write(`${formatReadError(file, error)}\n`);
    return EXIT.USAGE;
  }

  const diagnostics = collectDiagnostics(parsed.ast, parsed.errors);

  if (hasErrors(diagnostics)) {
    reportDiagnostics(file, diagnostics, options.json);
    return EXIT.FINDINGS;
  }

  const code = options.zod
    ? generateZod(parsed.ast, options)
    : generateTypes(parsed.ast, options);

  if (options.json) {
    process.stdout.write(
      JSON.stringify({ ok: true, code, diagnostics }, null, 2) + "\n"
    );
    return EXIT.OK;
  }

  if (diagnostics.length > 0) {
    reportDiagnostics(file, diagnostics);
  }

  writeOutput(code, options.outFile);
  return EXIT.OK;
}
