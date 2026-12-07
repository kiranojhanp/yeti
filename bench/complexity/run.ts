import { YetiParser, analyzeRelations, expandRefs } from "@yeti-org/parse";
import { validate } from "@yeti-org/validate";
import { PostgresGenerator } from "@yeti-org/pg-generator";
import { generateTypes, generateZod } from "@yeti-org/ts";
import { diffPostgres } from "@yeti-org/diff";
import { formatSource } from "@yeti-org/format";
import { loadProject } from "@yeti-org/project";
import { collectSymbols, getCompletions } from "@yeti-org/lsp";
import {
  makeProject,
  makeRefHeavySchema,
  makeSchema,
  makeWideIndexSchema,
  withTempDir,
} from "./fixtures";

interface Stats {
  median: number;
  min: number;
  samples: number;
}

const results: Record<string, Stats> = {};
const CACHE = process.env.YETI_BENCH_CACHED === "1";

function bench(
  name: string,
  fn: () => unknown,
  iterations = 5,
  warmup = 2
): void {
  for (let i = 0; i < warmup; i++) fn();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  results[name] = {
    median: samples[samples.length >> 1]!,
    min: samples[0]!,
    samples: iterations,
  };
}

function parse(source: string) {
  return new YetiParser(source).parse();
}

// ---------------------------------------------------------------------------
// Parse / relation analysis / refs
// ---------------------------------------------------------------------------

for (const entities of [400, 800]) {
  const plain = makeSchema(entities, 10);
  bench(`parse.plain.${entities}`, () => parse(plain), 5, 2);
}
for (const entities of [400, 800]) {
  const commented = makeSchema(entities, 10, { comments: true });
  bench(`parse.comments.${entities}`, () => parse(commented), 5, 2);
}
for (const entities of [400, 800]) {
  const relational = makeSchema(entities, 10, { arrayRelations: true });
  const ast = parse(relational).ast;
  const namespace = ast[0]!;
  bench(`relations.once.${entities}`, () => analyzeRelations(namespace), 5, 2);
}
for (const refs of [500, 1000]) {
  const ast = parse(makeRefHeavySchema(refs)).ast;
  bench(`refs.expand.${refs}`, () => expandRefs(ast), 3, 1);
}

// ---------------------------------------------------------------------------
// Validate
// ---------------------------------------------------------------------------

for (const entities of [200, 400, 800]) {
  const ast = parse(makeSchema(entities, 12)).ast;
  bench(`validate.ordinary.${entities}`, () => validate(ast), 3, 1);
}
for (const entities of [100, 200]) {
  const ast = parse(makeSchema(entities, 10, { arrayRelations: true })).ast;
  bench(`validate.relational.${entities}`, () => validate(ast), 1, 0);
}
for (const columns of [500, 1000, 2000]) {
  const ast = parse(makeWideIndexSchema(columns)).ast;
  bench(`validate.wide-index.${columns}`, () => validate(ast), 3, 1);
}

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

for (const entities of [400, 800]) {
  const ast = parse(makeSchema(entities, 10)).ast;
  bench(
    `generator.sql.ordinary.${entities}`,
    () => new PostgresGenerator().generateSQL(ast),
    3,
    1
  );
}
for (const entities of [200, 400]) {
  const ast = parse(makeSchema(entities, 10, { arrayRelations: true })).ast;
  bench(
    `generator.sql.relations.${entities}`,
    () => new PostgresGenerator().generateSQL(ast),
    3,
    1
  );
}
for (const entities of [200, 400, 800]) {
  const ast = parse(makeSchema(entities, 10)).ast;
  bench(`ts.types.${entities}`, () => generateTypes(ast), 3, 1);
  bench(`ts.zod.${entities}`, () => generateZod(ast), 3, 1);
}

// ---------------------------------------------------------------------------
// Diff
// ---------------------------------------------------------------------------

for (const entities of [200, 400]) {
  const a = parse(makeSchema(entities, 12)).ast;
  const b = parse(
    makeSchema(entities, 12).replace(/note_11: text/g, "note_11: text @index")
  ).ast;
  bench(`diff.ordinary.${entities}`, () => diffPostgres(a, b), 3, 1);
}
for (const entities of [100, 200]) {
  const a = parse(makeSchema(entities, 10, { arrayRelations: true })).ast;
  const b = parse(
    makeSchema(entities, 10, { arrayRelations: true }).replace(
      /note_9: text/g,
      "note_9: text @index"
    )
  ).ast;
  bench(`diff.relations.${entities}`, () => diffPostgres(a, b), 1, 0);
}

// ---------------------------------------------------------------------------
// Format / project / plugins / introspection
// ---------------------------------------------------------------------------

for (const entities of [400, 800]) {
  const source = makeSchema(entities, 10);
  bench(`format.${entities}`, () => formatSource(source), 3, 1);
}
for (const files of [100, 300]) {
  withTempDir((dir) => {
    const entry = makeProject(dir, files);
    bench(`project.load.${files}`, () => loadProject(entry), 3, 1);
  });
}

// ---------------------------------------------------------------------------
// LSP: completion + hover + a burst of 20 keystrokes
// ---------------------------------------------------------------------------

{
  const source = makeSchema(400, 10);
  const parsed = CACHE ? parse(source) : null;
  bench(
    "lsp.completion.400",
    () =>
      (
        getCompletions as unknown as (
          source: string,
          line: number,
          character: number,
          ast?: unknown
        ) => unknown
      )(source, 5, 0, parsed?.ast),
    5,
    1
  );
}
{
  const source = makeSchema(400, 10);
  const parsed = CACHE ? parse(source) : null;
  const symbols = parsed ? collectSymbols(parsed.ast) : null;
  bench(
    "lsp.hover.400",
    () => {
      if (symbols) return symbols.length;
      const p = parse(source);
      return collectSymbols(p.ast).length;
    },
    5,
    1
  );
}
{
  const source = makeSchema(400, 10);
  const ast = CACHE ? parse(source).ast : null;
  bench(
    "lsp.keystroke_burst20.400",
    () => {
      if (ast) {
        validate(parse(source).ast);
        return;
      }
      for (let i = 0; i < 20; i++) {
        validate(parse(source).ast);
      }
    },
    1,
    0
  );
}

const output = {
  runtime: typeof Bun !== "undefined" ? `bun ${Bun.version}` : process.version,
  platform: `${process.platform}-${process.arch}`,
  cachedMode: CACHE,
  results,
};

process.stdout.write(JSON.stringify(output, null, 2) + "\n");
