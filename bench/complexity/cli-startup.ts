import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cli = resolve("packages/cli/dist/index.js");
const dir = mkdtempSync(join(tmpdir(), "yeti-cli-bench-"));
const schema = join(dir, "schema.yeti");
const oldSchema = join(dir, "old.yeti");
const newSchema = join(dir, "new.yeti");

const lines: string[] = ["namespace app:"];
for (let entity = 0; entity < 300; entity++) {
  lines.push(`  entity table_${entity}:`);
  lines.push("    id: serial @pk");
  lines.push("    name: varchar(255)!");
  lines.push("    owner: integer");
}
writeFileSync(schema, lines.join("\n") + "\n");
writeFileSync(
  oldSchema,
  "namespace app:\n  entity users:\n    id: serial @pk\n    name: varchar(80)\n"
);
writeFileSync(
  newSchema,
  "namespace app:\n  entity users:\n    id: serial @pk\n    name: varchar(120)\n"
);

function bench(label: string, args: string[], iterations = 7): void {
  for (let i = 0; i < 2; i++) {
    execFileSync(process.execPath, [cli, ...args], { stdio: "ignore" });
  }
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    execFileSync(process.execPath, [cli, ...args], { stdio: "ignore" });
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    `${label.padEnd(24)} ${samples[samples.length >> 1]!.toFixed(1)} ms`
  );
}

try {
  bench("--version", ["--version"]);
  bench("validate 300 entities", ["validate", schema]);
  bench("generate 300 entities", ["generate", schema]);
  bench("format 300 entities", ["format", schema]);
  bench("diff small", ["diff", oldSchema, newSchema, "--allow-destructive"]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
