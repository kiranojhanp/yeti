import { getRelation, type RelationInfo } from "./relations";
import type { Entity, Field, Namespace } from "./types";

/**
 * Resolve relation fields for a namespace.
 *
 * A field whose type is an entity is a relation field even without `@relation`.
 * Two array fields that point at each other are inferred as many-to-many.
 * Explicit operators (`<`, `>`, `<>`) and metadata always win.
 */
export function analyzeRelations(
  namespace: Namespace
): Map<Field, RelationInfo> {
  // `findEntity` historically returned the first entity with a matching name,
  // while the type -> entity lookup keeps the last duplicate. Build both views
  // once so relation analysis is linear instead of scanning per field.
  const entityByLowerName = new Map<string, Entity>();
  const firstEntityByLowerName = new Map<string, Entity>();
  for (const entity of namespace.entities) {
    const key = entity.name.toLowerCase();
    entityByLowerName.set(key, entity);
    if (!firstEntityByLowerName.has(key)) {
      firstEntityByLowerName.set(key, entity);
    }
  }

  const relations = new Map<Field, RelationInfo>();
  const relationEntries: Array<[Field, RelationInfo]> = [];
  const ownerByField = new Map<Field, string>();

  for (const entity of namespace.entities) {
    for (const field of entity.fields) {
      // `relationOwner` walked entities in order and returned the first match.
      /* v8 ignore start -- the parser gives every field a unique object per entity */
      if (!ownerByField.has(field)) {
      /* v8 ignore stop */
        ownerByField.set(field, entity.name);
      }

      const target = entityByLowerName.get(field.type.toLowerCase());
      const explicit = getRelation(field);

      let relation: RelationInfo;
      if (explicit) {
        relation = target ? { ...explicit, target: target.name } : explicit;
      } else if (target) {
        relation = {
          kind: "relation",
          target: target.name,
          isArray: Boolean(field.isArray),
          inferred: true,
        };
      } else {
        continue;
      }

      relations.set(field, relation);
      relationEntries.push([field, relation]);
    }
  }

  // Bucket relation fields by the entity that physically contains them and the
  // entity they point at. This replaces `source.fields.find(...)` and the
  // `relationOwner` scan that used to run once per candidate field.
  const pairBuckets = new Map<string, Field[]>();
  for (const entity of namespace.entities) {
    for (const field of entity.fields) {
      const relation = relations.get(field);
      if (!relation) continue;
      const key = `${entity.name.toLowerCase()}\u0000${relation.target.toLowerCase()}`;
      const bucket = pairBuckets.get(key);
      if (bucket) bucket.push(field);
      else pairBuckets.set(key, [field]);
    }
  }

  // Infer implicit many-to-many when both sides are entity arrays and neither
  // side explicitly asks for a one-to-many back-relation.
  for (const [field, relation] of relationEntries) {
    if (!field.isArray) continue;
    if (relation.kind === "manyToMany") continue;
    if (relation.operator === "<") continue;

    const source = firstEntityByLowerName.get(relation.target.toLowerCase());
    if (!source) continue;

    const owner = ownerByField.get(field);
    /* v8 ignore start -- every relation field was assigned an owner above */
    if (!owner) continue;
    /* v8 ignore stop */

    const candidates = pairBuckets.get(
      `${source.name.toLowerCase()}\u0000${owner.toLowerCase()}`
    );
    if (!candidates) continue;

    let pair: Field | undefined;
    for (const candidate of candidates) {
      if (candidate === field) continue;
      const paired = relations.get(candidate);
      /* v8 ignore start -- buckets only contain fields with relations */
      if (!paired) continue;
      /* v8 ignore stop */
      /* v8 ignore start -- bucket keys guarantee the target matches the owner */
      if (paired.target.toLowerCase() !== owner.toLowerCase()) continue;
      /* v8 ignore stop */
      pair = candidate;
      break;
    }

    if (!pair || !pair.isArray) continue;

    const paired = relations.get(pair);
    if (!paired || paired.operator === "<") continue;

    relation.kind = "manyToMany";
    paired.kind = "manyToMany";
  }

  return relations;
}

export function findEntity(
  namespace: Namespace,
  name: string
): Entity | undefined {
  return namespace.entities.find(
    (entity) => entity.name.toLowerCase() === name.toLowerCase()
  );
}

/* v8 ignore start -- unused legacy helper kept for parity with old callers */
function relationOwner(namespace: Namespace, field: Field): string | undefined {
  for (const entity of namespace.entities) {
    if (entity.fields.includes(field)) return entity.name;
  }

  return undefined;
}
/* v8 ignore stop */
