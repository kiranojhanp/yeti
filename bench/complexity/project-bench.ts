import { resolve } from "node:path";
import { makeProject, withTempDir } from "./fixtures";

const projectModule = await import(
  process.env.YETI_PROJECT_SRC
    ? resolve(process.env.YETI_PROJECT_SRC)
    : new URL("../../packages/project/src/loader.ts", import.meta.url).href
);
const loadProject = projectModule.loadProject as (entry: string) => unknown;

function bench(name: string, fn: () => unknown, iterations = 5): void {
  for (let i = 0; i < 2; i++) fn();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    `${name} ${samples[samples.length >> 1]!.toFixed(2)} ms (min ${samples[0]!.toFixed(2)})`
  );
}

for (const files of [100, 300, 600]) {
  withTempDir((dir) => {
    const entry = makeProject(dir, files);
    bench(`project.load.${files}`, () => loadProject(entry));
  });
}
