import { splitAttributeParams } from "./attribute";
import type { Attribute, Entity, Field } from "./types";

export type RelationKind = "relation" | "manyToMany";

export interface RelationInfo {
  kind: RelationKind;
  /** Entity name from the field type. */
  target: string;
  isArray: boolean;
  /** Explicit relation operator: `<`, `>`, or `<>`. */
  operator?: "<" | ">" | "<>";
  /** Explicit relation name shared by both sides. */
  name?: string;
  /** Scalar FK field on the current entity. */
  from?: string;
  /** Referenced field on the target entity. */
  references?: string;
  /** Join entity for an explicit many-to-many relation. */
  through?: string;
  /** Physical join-table name override. */
  map?: string;
  onDelete?: string;
  onUpdate?: string;
}

function normalizeAttributeName(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}

function isOperator(value: string): value is "<" | ">" | "<>" {
  return value === "<" || value === ">" || value === "<>";
}

/**
 * A relation field is a field with `@relation`. It describes a graph edge and
 * is not a database column. The `<>` operator marks a many-to-many relation.
 */
export function getRelation(field: Field): RelationInfo | undefined {
  const attr = field.attributes.find(
    (candidate) => normalizeAttributeName(candidate.name) === "relation"
  );

  if (!attr) return undefined;

  const { positional, options } = splitAttributeParams(attr);
  const operator = positional.find(isOperator);
  const mapAttribute = field.attributes.find(
    (candidate) => candidate.name.toLowerCase() === "map"
  );

  return {
    kind: operator === "<>" ? "manyToMany" : "relation",
    target: field.type,
    isArray: Boolean(field.isArray),
    operator,
    name: options.name ?? positional.find((value) => !isOperator(value)),
    from: options.from,
    references: options.references,
    through: options.through,
    map: options.map ?? mapAttribute?.params[0],
    onDelete: options.ondelete,
    onUpdate: options.onupdate,
  };
}

export function isRelationField(field: Field): boolean {
  return field.attributes.some(
    (attr) => normalizeAttributeName(attr.name) === "relation"
  );
}

export function isManyToManyField(field: Field): boolean {
  return getRelation(field)?.kind === "manyToMany";
}

export function isPersistedField(field: Field): boolean {
  return !isRelationField(field);
}

/** Header attributes plus attributes written after the fields. */
export function getEntityAttributes(entity: Entity): Attribute[] {
  return [...(entity.attributes ?? []), ...(entity.bodyAttributes ?? [])];
}

/** Find the relation metadata that points at a scalar FK field. */
export function getRelationForField(
  entity: Entity,
  fieldName: string
): RelationInfo | undefined {
  for (const field of entity.fields) {
    const relation = getRelation(field);
    if (relation?.from === fieldName) return relation;
  }

  return undefined;
}
