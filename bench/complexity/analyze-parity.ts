import { resolve } from "node:path";
import { YetiParser } from "@yeti-org/parse";
import { analyzeRelations as newAnalyze } from "../../packages/parse/src/relations-analysis";

const oldModule = await import(
  resolve(
    process.env.YETI_OLD_ANALYZE_SRC ??
      new URL(
        "./.before/packages/parse/src/relations-analysis.ts",
        import.meta.url
      ).pathname
  )
);
const oldAnalyze = oldModule.analyzeRelations as typeof newAnalyze;

function randomSchema(seed: number, entities: number, fields: number): string {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const lines = ["namespace fuzz:"];
  for (let e = 0; e < entities; e++) {
    lines.push(`  entity table_${e}:`);
    lines.push(`    id: serial @pk`);
    for (let f = 0; f < fields; f++) {
      const roll = rand();
      const target = `table_${Math.floor(rand() * entities)}`;
      if (roll < 0.2) {
        lines.push(`    rel_${f}: ${target}[]`);
      } else if (roll < 0.4) {
        const op = rand() < 0.25 ? "<" : rand() < 0.5 ? ">" : "<>";
        lines.push(`    rel_${f}: ${target}[] @relation(${op})`);
      } else if (roll < 0.55) {
        lines.push(`    rel_${f}: ${target}`);
      } else if (roll < 0.65) {
        lines.push(`    rel_${f}: ${target} @relation('r_${e}_${f}', <)`);
      } else {
        lines.push(`    col_${f}: varchar(20)`);
      }
    }
  }
  return lines.join("\n") + "\n";
}

function compare(ast: ReturnType<YetiParser["parse"]>["ast"]): void {
  for (const namespace of ast) {
    const oldRelations = oldAnalyze(namespace);
    const newRelations = newAnalyze(namespace);
    if (oldRelations.size !== newRelations.size) {
      throw new Error(
        `size mismatch ${oldRelations.size} !== ${newRelations.size}`
      );
    }
    for (const entity of namespace.entities) {
      for (const field of entity.fields) {
        const before = oldRelations.get(field);
        const after = newRelations.get(field);
        if (!before !== !after) {
          throw new Error(
            `presence mismatch on ${entity.name}.${field.name}: ${!!before} vs ${!!after}`
          );
        }
        if (!before || !after) continue;
        const fields = ["kind", "target", "isArray", "operator"] as const;
        for (const key of fields) {
          if (before[key] !== after[key]) {
            throw new Error(
              `${entity.name}.${field.name} ${key}: ${String(before[key])} vs ${String(after[key])}`
            );
          }
        }
      }
    }
  }
}

for (let seed = 1; seed <= 200; seed++) {
  const parsed = new YetiParser(randomSchema(seed, 20, 8)).parse();
  if (parsed.errors.length > 0) {
    throw new Error(
      `seed ${seed}: ${parsed.errors.map((error) => error.message).join(", ")}`
    );
  }
  compare(parsed.ast);
}

console.log("analyzeRelations parity: 200 random schemas OK");
