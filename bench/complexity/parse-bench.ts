import { resolve } from "node:path";
import { makeSchema } from "./fixtures";

const oldModule = await import(
  resolve(
    process.env.YETI_OLD_PARSE_SRC ??
      new URL("./.before/packages/parse/src/parse.ts", import.meta.url).pathname
  )
);
const newModule = await import(
  new URL("../../packages/parse/src/parse.ts", import.meta.url).href
);

function bench(label: string, fn: () => unknown, iterations = 10): number {
  for (let i = 0; i < 3; i++) fn();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const median = samples[samples.length >> 1]!;
  console.log(`${label.padEnd(36)} ${median.toFixed(2)} ms`);
  return median;
}

for (const entities of [400, 800]) {
  const plain = makeSchema(entities, 10);
  const comments = makeSchema(entities, 10, { comments: true });
  console.log(`\n--- ${entities} entities ---`);
  bench("before plain", () => new oldModule.YetiParser(plain).parse());
  bench("after  plain", () => new newModule.YetiParser(plain).parse());
  bench("before comments", () => new oldModule.YetiParser(comments).parse());
  bench("after  comments", () => new newModule.YetiParser(comments).parse());
}
