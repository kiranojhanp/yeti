import { YetiParser, YetiLexer } from "@yeti/parse";
import {
  expandManyToMany,
  expandPartials,
  expandRefs,
  resolveTypeAliases,
} from "@yeti/parse";
import { validate } from "@yeti/validate";
import { PostgresGenerator } from "@yeti/pg-generator";
import { formatSource } from "@yeti/format";
import { validateAttributes } from "../packages/validate/src/rules/attributes";
import { validateDuplicates } from "../packages/validate/src/rules/duplicates";
import { validateKeys } from "../packages/validate/src/rules/keys";
import { validateLifecycle } from "../packages/validate/src/rules/lifecycle";
import { validateReferences } from "../packages/validate/src/rules/references";
import { validateRelations } from "../packages/validate/src/rules/relations";
import { validateTypeDeclarations } from "../packages/validate/src/rules/type-declarations";
import { validateTypes } from "../packages/validate/src/rules/types";
import { validateValidationAttributes } from "../packages/validate/src/rules/validation-attributes";
import { validateViews } from "../packages/validate/src/rules/views";

function makeSchema(entities: number, fieldsPerEntity: number): string {
  const parts: string[] = ["namespace bench:"];
  for (let e = 0; e < entities; e++) {
    parts.push(`  entity table_${e}:`);
    for (let f = 0; f < fieldsPerEntity; f++) {
      const kind = f % 6;
      if (kind === 0) parts.push(`    id_${f}: serial @pk`);
      else if (kind === 1) parts.push(`    name_${f}: varchar(255)! @unique`);
      else if (kind === 2)
        parts.push(`    count_${f}: integer @default(0) @index`);
      else if (kind === 3)
        parts.push(`    created_${f}: timestamp! @default(now())`);
      else if (kind === 4)
        parts.push(
          `    owner_${f}: integer @fk(> table_${e}.id_0, onDelete: cascade)`
        );
      else parts.push(`    note_${f}: text`);
    }
  }
  parts.push("  enum status:");
  for (let i = 0; i < 20; i++) parts.push(`    value_${i}`);
  return parts.join("\n") + "\n";
}

function bench(
  name: string,
  fn: () => unknown,
  iterations = 5,
  warmup = 2
): void {
  for (let i = 0; i < warmup; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const median = times[times.length >> 1]!;
  console.log(
    `${name.padEnd(26)} median ${median.toFixed(1).padStart(7)} ms   min ${times[0]!.toFixed(1).padStart(7)} ms`
  );
}

const source = makeSchema(600, 14);
console.log(
  `schema: ${source.length} bytes, ${source.split("\n").length - 1} lines\n`
);

console.log("Stage timings");
console.log("-------------");
bench("lexer", () => YetiLexer.tokenize(source));
bench("parse (lex+parse+visit)", () => new YetiParser(source).parse());

const parsed = new YetiParser(source).parse();
console.log(
  `parsed: ${parsed.ast.length} namespace, ${parsed.ast[0]?.entities.length} entities, ${parsed.errors.length} errors\n`
);

bench("validate", () => validate(parsed.ast));
bench("generate postgres", () =>
  new PostgresGenerator().generateSQL(parsed.ast)
);
bench("format", () => formatSource(source), 3);

// Rule-level breakdown. Rules that run after expansion see the expanded AST.
const withPartials = expandPartials(parsed.ast);
const withRefs = expandRefs(withPartials.ast);
const withManyToMany = expandManyToMany(withRefs.ast);
const expanded = resolveTypeAliases(withManyToMany.ast);

console.log("\nValidation rules");
console.log("----------------");
bench(
  "expand (partials/refs/m2m/aliases)",
  () => {
    resolveTypeAliases(
      expandManyToMany(expandRefs(expandPartials(parsed.ast).ast).ast).ast
    );
  },
  3,
  1
);
bench("validateDuplicates", () => validateDuplicates(expanded.ast));
bench("validateAttributes", () => validateAttributes(expanded.ast));
bench("validateTypes", () => validateTypes(expanded.ast));
bench("validateTypeDeclarations", () => validateTypeDeclarations(expanded.ast));
bench("validateViews", () => validateViews(expanded.ast));
bench("validateReferences", () => validateReferences(expanded.ast), 3, 1);
bench("validateRelations", () => validateRelations(expanded.ast));
bench("validateKeys", () => validateKeys(expanded.ast));
bench("validateLifecycle", () => validateLifecycle(expanded.ast));
bench("validateValidationAttributes", () =>
  validateValidationAttributes(expanded.ast)
);
