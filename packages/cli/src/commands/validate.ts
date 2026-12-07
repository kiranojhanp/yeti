import { applyAstPlugins } from "@yeti-org/plugins";
import {
  collectDiagnostics,
  hasErrors,
  reportDiagnostics,
} from "../diagnostics";
import { EXIT, formatReadError } from "../errors";
import { parseSchemaFile } from "../io";
import { loadPlugins } from "../plugins";

export interface ValidateOptions {
  json?: boolean;
  plugins?: string[];
}

export async function runValidate(
  file: string,
  options: ValidateOptions = {}
): Promise<number> {
  let parsed: ReturnType<typeof parseSchemaFile>;
  try {
    parsed = parseSchemaFile(file);
  } catch (error) {
    process.stderr.write(`${formatReadError(file, error)}\n`);
    return EXIT.USAGE;
  }

  let applied: ReturnType<typeof applyAstPlugins>;

  try {
    const plugins = await loadPlugins(options.plugins);
    applied = applyAstPlugins(parsed.ast, plugins, {
      sourceFile: file,
    });
  } catch (error) {
    process.stderr.write(
      `Plugin error: ${
        error instanceof Error ? error.message : String(error)
      }\n`
    );
    return EXIT.INTERNAL;
  }

  const diagnostics = collectDiagnostics(
    applied.ast,
    parsed.errors,
    applied.diagnostics
  );

  if (options.json) {
    reportDiagnostics(file, diagnostics, true);
  } else if (diagnostics.length === 0) {
    process.stdout.write(`${file}: OK\n`);
  } else {
    reportDiagnostics(file, diagnostics);
  }

  return hasErrors(diagnostics) ? EXIT.FINDINGS : EXIT.OK;
}
