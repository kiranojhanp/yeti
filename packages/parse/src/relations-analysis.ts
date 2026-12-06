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
  const entities = new Map(
    namespace.entities.map((entity) => [entity.name.toLowerCase(), entity])
  );
  const relations = new Map<Field, RelationInfo>();

  for (const entity of namespace.entities) {
    for (const field of entity.fields) {
      const target = entities.get(field.type.toLowerCase());
      const explicit = getRelation(field);

      if (explicit) {
        relations.set(
          field,
          target ? { ...explicit, target: target.name } : explicit
        );
        continue;
      }

      if (!target) continue;

      relations.set(field, {
        kind: "relation",
        target: target.name,
        isArray: Boolean(field.isArray),
        inferred: true,
      });
    }
  }

  // Infer implicit many-to-many when both sides are entity arrays and neither
  // side explicitly asks for a one-to-many back-relation.
  for (const [field, relation] of relations) {
    if (!field.isArray) continue;
    if (relation.kind === "manyToMany") continue;
    if (relation.operator === "<") continue;

    const source = findEntity(namespace, relation.target);
    if (!source) continue;

    const pair = source.fields.find((candidate) => {
      if (candidate === field) return false;
      const paired = relations.get(candidate);
      return (
        paired?.target.toLowerCase() ===
        relationOwner(namespace, field)?.toLowerCase()
      );
    });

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

function relationOwner(namespace: Namespace, field: Field): string | undefined {
  for (const entity of namespace.entities) {
    if (entity.fields.includes(field)) return entity.name;
  }

  return undefined;
}
