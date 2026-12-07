import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolve } from "node:path";

const projectModule = await import(
  process.env.YETI_PROJECT_SRC
    ? resolve(process.env.YETI_PROJECT_SRC)
    : new URL("../../packages/project/src/loader.ts", import.meta.url).href
);
const loadProject = projectModule.loadProject as (entry: string) => unknown;

const dir = mkdtempSync(join(tmpdir(), "yeti-diamond-"));
const shared = 50;
const modules = 100;

for (let i = 0; i < shared; i++) {
  writeFileSync(
    join(dir, `shared_${i}.yeti`),
    `namespace shared_${i}:\n  entity shared_${i}:\n    id: serial @pk\n`
  );
}
for (let m = 0; m < modules; m++) {
  const imports = Array.from(
    { length: shared },
    (_, i) => `use * from './shared_${i}'`
  ).join("\n");
  writeFileSync(
    join(dir, `module_${m}.yeti`),
    `${imports}\nnamespace module_${m}:\n  entity module_${m}:\n    id: serial @pk\n`
  );
}
const entry = join(dir, "entry.yeti");
writeFileSync(
  entry,
  Array.from({ length: modules }, (_, m) => `use * from './module_${m}'`).join(
    "\n"
  ) + "\n"
);

try {
  for (let i = 0; i < 2; i++) loadProject(entry);
  const samples: number[] = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    loadProject(entry);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    `project.diamond (${shared} shared x ${modules} modules) ${samples[samples.length >> 1]!.toFixed(2)} ms`
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
