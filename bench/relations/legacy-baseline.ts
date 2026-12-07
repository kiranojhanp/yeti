import { YetiParser } from "@yeti/parse";
import { validate } from "@yeti/validate";

function makeRelationalSchema(
  entities: number,
  fieldsPerEntity: number
): string {
  const parts: string[] = ["namespace bench:"];
  for (let e = 0; e < entities; e++) {
    parts.push(`  entity table_${e}:`);
    for (let f = 0; f < fieldsPerEntity; f++) {
      const next = (e + f + 1) % entities;
      const kind = f % 5;
      if (kind === 0) parts.push(`    id_${f}: serial @pk`);
      else if (kind === 1) parts.push(`    next_${f}: table_${next}`);
      else if (kind === 2) parts.push(`    many_${f}: table_${next}[]`);
      else if (kind === 3)
        parts.push(`    named_${f}: table_${next}[] @relation('r_${e}_${f}')`);
      else parts.push(`    count_${f}: integer @default(0) @index`);
    }
  }
  return parts.join("\n") + "\n";
}

for (const entityCount of [400, 800]) {
  const ast = new YetiParser(makeRelationalSchema(entityCount, 10)).parse().ast;
  const start = performance.now();
  const diagnostics = validate(ast);
  const elapsed = performance.now() - start;
  console.log(
    `legacy validate relational ${entityCount}: ${elapsed.toFixed(0)} ms (${diagnostics.length} diagnostics)`
  );
}
