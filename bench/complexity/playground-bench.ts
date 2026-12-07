import {
  analyze,
  compile,
  compileFromAnalysis,
} from "../../apps/web/src/components/playground/compile";

function schema(entities: number): string {
  const lines = ["namespace app:"];
  for (let entity = 0; entity < entities; entity++) {
    lines.push(`  entity table_${entity}:`);
    lines.push("    id: serial @pk");
    lines.push("    name: varchar(255)!");
    lines.push("    count: integer @default(0)");
  }
  return lines.join("\n") + "\n";
}

function bench(label: string, fn: () => unknown, iterations = 7): void {
  for (let i = 0; i < 2; i++) fn();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    `${label.padEnd(42)} ${samples[samples.length >> 1]!.toFixed(2)} ms`
  );
}

for (const entities of [400, 800]) {
  const source = schema(entities);
  console.log(`\n--- ${entities} entities ---`);

  bench("analyze (parse + validate)", () => analyze(source));
  bench("compile, fresh analysis + postgres", () =>
    compile(source, "postgres")
  );

  // Pre-build independent analyses outside the timed section, then measure
  // only the generation work that a dialect switch performs.
  const analyses = Array.from({ length: 9 }, () => analyze(source));
  let index = 0;
  bench("dialect switch (cached analysis -> mysql)", () => {
    compileFromAnalysis(analyses[index++ % analyses.length]!, "mysql");
  });
}
