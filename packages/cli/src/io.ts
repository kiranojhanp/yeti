import { readFileSync, writeFileSync } from "node:fs";
import { YetiParser } from "@yeti/parse";
import type { Namespace, YetiError } from "@yeti/parse";

export function parseSchemaFile(file: string): {
  ast: Namespace[];
  errors: YetiError[];
} {
  const source = readFileSync(file, "utf8");
  return new YetiParser(source).parse();
}

export function writeOutput(output: string, outFile?: string): void {
  if (outFile) {
    writeFileSync(outFile, output, "utf8");
  } else {
    process.stdout.write(output);
  }
}
