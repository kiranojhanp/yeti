import { writeFileSync } from "node:fs";
import { loadProject } from "@yeti-org/project";
import type { Namespace, YetiError } from "@yeti-org/parse";

export function parseSchemaFile(file: string): {
  ast: Namespace[];
  errors: YetiError[];
} {
  return loadProject(file);
}

export function writeOutput(output: string, outFile?: string): void {
  if (outFile) {
    writeFileSync(outFile, output, "utf8");
  } else {
    process.stdout.write(output);
  }
}
