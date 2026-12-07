import type { Entity } from "@yeti-org/parse";

export interface ForeignKeyRelation {
  /** Table that owns the foreign-key column. */
  sourceTable: string;
  /** Foreign-key column on the source table. */
  sourceColumn: string;
  /** Table referenced by the foreign key. */
  targetTable: string;
}

/**
 * Add array back-relations to target entities based on introspected foreign
 * keys. The scalar foreign-key fields remain the source of truth for DDL.
 */
export function addBackRelations(
  entities: Entity[],
  relations: ForeignKeyRelation[]
): void {
  const byName = new Map(entities.map((entity) => [entity.name, entity]));
  const seen = new Set<string>();
  const usedFields = new Map(
    entities.map((entity) => [
      entity,
      new Set(entity.fields.map((field) => field.name)),
    ])
  );

  for (const relation of relations) {
    const source = byName.get(relation.sourceTable);
    const target = byName.get(relation.targetTable);
    if (!source || !target) continue;

    const key = `${relation.sourceTable}\u0000${relation.sourceColumn}\u0000${relation.targetTable}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const name = uniqueFieldName(relation.sourceTable, usedFields.get(target)!);
    target.fields.push({
      name,
      type: source.name,
      isArray: true,
      attributes: [],
    });
  }
}

function uniqueFieldName(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }

  let index = 2;
  let candidate = `${base}_${index}`;
  while (used.has(candidate)) {
    index += 1;
    candidate = `${base}_${index}`;
  }

  used.add(candidate);
  return candidate;
}
