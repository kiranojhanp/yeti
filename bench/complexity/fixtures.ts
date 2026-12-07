import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface SchemaOptions {
  relations?: boolean;
  arrayRelations?: boolean;
  comments?: boolean;
  entityIndexes?: number;
}

export function makeSchema(
  entities: number,
  fieldsPerEntity: number,
  options: SchemaOptions = {}
): string {
  const lines: string[] = ["namespace bench:"];
  for (let e = 0; e < entities; e++) {
    lines.push(`  entity table_${e}:`);
    for (let f = 0; f < fieldsPerEntity; f++) {
      if (options.comments) lines.push(`    /// doc for field ${f}`);
      const kind = f % 6;
      if (kind === 0) lines.push(`    id_${f}: serial @pk`);
      else if (kind === 1) lines.push(`    name_${f}: varchar(255)! @unique`);
      else if (kind === 2)
        lines.push(`    count_${f}: integer @default(0) @index`);
      else if (kind === 3)
        lines.push(`    created_${f}: timestamp! @default(now())`);
      else if (kind === 4) {
        if (options.arrayRelations) {
          lines.push(`    many_${f}: table_${(e + 1) % entities}[]`);
        } else if (options.relations) {
          lines.push(`    next_${f}: table_${(e + 1) % entities}`);
        } else {
          lines.push(
            `    owner_${f}: integer @fk(> table_${e}.id_0, onDelete: cascade)`
          );
        }
      } else lines.push(`    note_${f}: text`);
    }
  }
  return lines.join("\n") + "\n";
}

export function makeWideIndexSchema(columns: number): string {
  const attrs = Array.from(
    { length: columns },
    (_, index) => `@index(c${index})`
  ).join(" ");
  const lines = ["namespace bench:", `  entity wide ${attrs}:`];
  for (let i = 0; i < columns; i++) lines.push(`    c${i}: integer`);
  return lines.join("\n") + "\n";
}

export function makeRefHeavySchema(refs: number): string {
  const lines = ["namespace bench:"];
  const entities = Math.max(2, Math.ceil(refs / 2));
  for (let e = 0; e < entities; e++) {
    lines.push(`  entity table_${e}:`);
    lines.push(`    id: serial @pk`);
    lines.push(`    parent_id: integer`);
  }
  for (let r = 0; r < refs; r++) {
    const source = r % entities;
    const target = (r + 1) % entities;
    lines.push(
      `  ref ref_${r}: table_${source}.parent_id > table_${target}.id`
    );
  }
  return lines.join("\n") + "\n";
}

export function makeProject(dir: string, files: number): string {
  const entry = join(dir, "entry.yeti");
  const lines: string[] = ["namespace bench:"];
  for (let i = 0; i < files; i++) {
    const file = join(dir, `part_${i}.yeti`);
    writeFileSync(
      file,
      `namespace part_${i}:\n  entity table_${i}:\n    id: serial @pk\n    name: varchar(80)\n`
    );
    lines.push(`use * from './part_${i}'`);
  }
  writeFileSync(entry, lines.join("\n") + "\n");
  return entry;
}

export function withTempDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "yeti-bench-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
