import type { DiffStatement } from "@yeti-org/diff";
import { validate } from "@yeti-org/validate";
import { hasErrors } from "../diagnostics";
import { EXIT, formatDiagnostic, formatReadError } from "../errors";
import { parseSchemaFile, writeOutput } from "../io";

export interface DiffOptions {
  dialect?: string;
  outFile?: string;
  allowDestructive?: boolean;
  transaction?: boolean;
  json?: boolean;
}

export async function runDiff(
  oldFile: string,
  newFile: string,
  options: DiffOptions = {}
): Promise<number> {
  const dialect = options.dialect ?? "postgres";

  if (dialect !== "postgres" && dialect !== "sqlite") {
    process.stderr.write(
      `Diff is only supported for "postgres" and "sqlite" right now.\n`
    );
    return EXIT.USAGE;
  }

  let oldParsed: ReturnType<typeof parseSchemaFile>;
  let newParsed: ReturnType<typeof parseSchemaFile>;

  try {
    oldParsed = parseSchemaFile(oldFile);
    newParsed = parseSchemaFile(newFile);
  } catch (error) {
    process.stderr.write(`${formatReadError(oldFile, error)}\n`);
    return EXIT.USAGE;
  }

  const oldDiagnostics = [...oldParsed.errors, ...validate(oldParsed.ast)];
  const newDiagnostics = [...newParsed.errors, ...validate(newParsed.ast)];

  if (hasErrors(oldDiagnostics) || hasErrors(newDiagnostics)) {
    if (options.json) {
      process.stdout.write(
        JSON.stringify(
          { ok: false, old: oldDiagnostics, new: newDiagnostics },
          null,
          2
        ) + "\n"
      );
    } else {
      for (const diagnostic of oldDiagnostics) {
        process.stderr.write(formatDiagnostic(oldFile, diagnostic) + "\n");
      }
      for (const diagnostic of newDiagnostics) {
        process.stderr.write(formatDiagnostic(newFile, diagnostic) + "\n");
      }
    }
    return EXIT.FINDINGS;
  }

  const result =
    dialect === "sqlite"
      ? (await import("@yeti-org/diff/sqlite")).diffSQLite(
          oldParsed.ast,
          newParsed.ast
        )
      : (await import("@yeti-org/diff/postgres")).diffPostgres(
          oldParsed.ast,
          newParsed.ast
        );
  const diffErrors = result.diagnostics.filter(
    (diagnostic) => diagnostic.severity === "error"
  );

  if (diffErrors.length > 0) {
    if (options.json) {
      process.stdout.write(
        JSON.stringify(
          { ok: false, diagnostics: result.diagnostics },
          null,
          2
        ) + "\n"
      );
    } else {
      for (const diagnostic of result.diagnostics) {
        process.stderr.write(`[${diagnostic.code}] ${diagnostic.message}\n`);
      }
    }
    return EXIT.FINDINGS;
  }

  const destructive = result.statements.filter(
    (statement) => statement.destructive
  );

  if (destructive.length > 0 && !options.allowDestructive) {
    if (options.json) {
      process.stdout.write(
        JSON.stringify(
          {
            ok: false,
            destructive: true,
            statements: result.statements,
            diagnostics: result.diagnostics,
          },
          null,
          2
        ) + "\n"
      );
    } else {
      process.stderr.write(
        "Refusing destructive changes. Re-run with --allow-destructive:\n"
      );
      for (const statement of destructive) {
        process.stderr.write(`  - ${statement.description}\n`);
      }
    }
    return EXIT.FINDINGS;
  }

  if (options.json) {
    process.stdout.write(
      JSON.stringify(
        {
          ok: true,
          destructive: destructive.length > 0,
          statements: result.statements,
          diagnostics: result.diagnostics,
        },
        null,
        2
      ) + "\n"
    );
    return EXIT.OK;
  }

  for (const diagnostic of result.diagnostics) {
    process.stderr.write(`[${diagnostic.code}] ${diagnostic.message}\n`);
  }

  if (result.statements.length === 0) {
    process.stdout.write("-- No schema changes detected\n");
    return EXIT.OK;
  }

  const body = result.statements
    .map((statement: DiffStatement) => statement.sql)
    .join("\n\n");

  if (options.transaction && body.includes("ADD VALUE IF NOT EXISTS")) {
    process.stderr.write(
      "Warning: enum value additions cannot be used in the same transaction on older PostgreSQL versions.\n"
    );
  }

  const output = options.transaction
    ? `BEGIN;\n\n${body}\n\nCOMMIT;\n`
    : `${body}\n`;

  writeOutput(output, options.outFile);
  return EXIT.OK;
}
