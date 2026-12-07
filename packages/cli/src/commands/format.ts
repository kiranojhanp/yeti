import { readFileSync, writeFileSync } from "node:fs";
import { formatSource } from "@yeti-org/format";
import { EXIT, formatDiagnostic, formatReadError } from "../errors";
import { writeOutput } from "../io";

export interface FormatOptions {
  write?: boolean;
  check?: boolean;
  outFile?: string;
  json?: boolean;
}

export function runFormat(
  file: string,
  options: FormatOptions = {}
): number {
  let source: string;

  try {
    source = readFileSync(file, "utf8");
  } catch (error) {
    process.stderr.write(`${formatReadError(file, error)}\n`);
    return EXIT.USAGE;
  }

  const { code, errors } = formatSource(source);

  if (errors.length > 0) {
    if (options.json) {
      process.stdout.write(
        JSON.stringify({ ok: false, errors }, null, 2) + "\n"
      );
    } else {
      for (const error of errors) {
        process.stderr.write(formatDiagnostic(file, error) + "\n");
      }
    }
    return EXIT.FINDINGS;
  }

  if (options.check) {
    const formatted = code === source;

    if (options.json) {
      process.stdout.write(
        JSON.stringify({ ok: formatted, formatted }, null, 2) + "\n"
      );
    } else if (formatted) {
      process.stdout.write(`${file}: OK\n`);
    } else {
      process.stderr.write(`${file} is not formatted\n`);
    }

    return formatted ? EXIT.OK : EXIT.FINDINGS;
  }

  if (options.write) {
    writeFileSync(file, code, "utf8");
    return EXIT.OK;
  }

  if (options.json) {
    process.stdout.write(
      JSON.stringify(
        { ok: true, code, changed: code !== source },
        null,
        2
      ) + "\n"
    );
    return EXIT.OK;
  }

  writeOutput(code, options.outFile);
  return EXIT.OK;
}
