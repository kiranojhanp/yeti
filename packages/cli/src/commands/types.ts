import { generateTypes, generateZod } from "@yeti-org/ts";
import { applyAstPlugins } from "@yeti-org/plugins";
import { expandPartials, resolveRelationships } from "@yeti-org/parse";
import {
  collectDiagnostics,
  hasErrors,
  reportDiagnostics,
} from "../diagnostics";
import { EXIT, formatReadError } from "../errors";
import { parseSchemaFile, writeOutput } from "../io";
import { loadPlugins } from "../plugins";

export interface TypesOptions {
  zod?: boolean;
  outFile?: string;
  header?: boolean;
  namespacePrefix?: boolean;
  json?: boolean;
  plugins?: string[];
}

export async function runTypes(
  file: string,
  options: TypesOptions = {}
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

  const relationDiagnostics = resolveRelationships(
    expandPartials(applied.ast).ast
  ).errors.filter(
    (error) =>
      error.code === "VALIDATE.INVALID_RELATION_PROPERTY_NAME" ||
      error.code?.startsWith("VALIDATE.RELATION_") ||
      error.code === "VALIDATE.SELF_REF_INVERSE_MISSING"
  );

  const diagnostics = collectDiagnostics(applied.ast, parsed.errors, [
    ...applied.diagnostics,
    ...relationDiagnostics,
  ]);

  if (hasErrors(diagnostics)) {
    reportDiagnostics(file, diagnostics, options.json);
    return EXIT.FINDINGS;
  }

  const code = options.zod
    ? generateZod(applied.ast, options)
    : generateTypes(applied.ast, options);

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
