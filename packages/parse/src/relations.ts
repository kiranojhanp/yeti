import { splitAttributeParams } from "./attribute";
import type { Attribute, Entity, Field } from "./types";

export type RelationKind = "relation" | "manyToMany";

export interface RelationInfo {
  kind: RelationKind;
  /** Entity name from the field type. */
  target: string;
  isArray: boolean;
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

/**
 * A relation field is a field with `@relation` or `@manyToMany`. It describes a
 * graph edge and is not a database column.
 */
export function getRelation(field: Field): RelationInfo | undefined {
  const attr = field.attributes.find((candidate) => {
    const name = normalizeAttributeName(candidate.name);
    return name === "relation" || name === "manytomany";
  });

  if (!attr) return undefined;

  const { positional, options } = splitAttributeParams(attr);

  return {
    kind:
      normalizeAttributeName(attr.name) === "manytomany"
        ? "manyToMany"
        : "relation",
    target: field.type,
    isArray: Boolean(field.isArray),
    name: options.name ?? options.map ?? positional[0],
    from: options.from,
    references: options.references,
    through: options.through,
    map: options.map,
    onDelete: options.ondelete,
    onUpdate: options.onupdate,
  };
}

export function isRelationField(field: Field): boolean {
  return field.attributes.some((attr) => {
    const name = normalizeAttributeName(attr.name);
    return name === "relation" || name === "manytomany";
  });
}

export function isManyToManyField(field: Field): boolean {
  return field.attributes.some(
    (attr) => normalizeAttributeName(attr.name) === "manytomany"
  );
}

export function isPersistedField(field: Field): boolean {
  return !isRelationField(field);
}

/** Header attributes plus attributes written after the fields. */
export function getEntityAttributes(entity: Entity): Attribute[] {
  return [...(entity.attributes ?? []), ...(entity.bodyAttributes ?? [])];
}
