import type { Entity, Field } from "@yeti-org/parse";
import { hasAttr, isNotNull, isPrimaryKey } from "./utils";

const GENERATED_TYPES = new Set(["serial", "bigserial", "smallserial"]);
const GENERATED_DEFAULT =
  /^(autoincrement|dbgenerated|now|uuid|cuid|nanoid|ulid)\s*\(/i;
const LIFECYCLE_ATTRIBUTES = new Set(["updatedat", "oncreate", "onupdate"]);

function normalizeAttributeName(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}

function isGeneratedField(field: Field): boolean {
  if (GENERATED_TYPES.has(field.type.toLowerCase())) return true;

  if (
    field.attributes.some((attr) =>
      LIFECYCLE_ATTRIBUTES.has(normalizeAttributeName(attr.name))
    )
  ) {
    return true;
  }

  const defaultAttr = field.attributes.find(
    (attr) => attr.name.toLowerCase() === "default"
  );
  if (defaultAttr?.paramKinds?.[0] === "string") return false;
  const defaultValue = defaultAttr?.params[0]?.trim();

  return defaultValue !== undefined && GENERATED_DEFAULT.test(defaultValue);
}

export interface MutationMasks {
  insertOmit: string[];
  insertPartial: string[];
  updateOmit: string[];
}

export function mutationMasks(
  entity: Entity,
  relationFields: string[],
  relationKeys: string[] = relationFields
): MutationMasks {
  const insertOmit: string[] = [];
  const insertPartial: string[] = [];
  const updateOmit: string[] = [];
  const relationSet = new Set(relationFields);

  for (const field of entity.fields) {
    if (relationSet.has(field.name)) continue;

    if (isGeneratedField(field)) {
      insertOmit.push(field.name);
      updateOmit.push(field.name);
      continue;
    }

    if (isPrimaryKey(entity, field)) {
      updateOmit.push(field.name);
    }

    if (!isNotNull(entity, field) || hasAttr(field, "default")) {
      insertPartial.push(field.name);
    }
  }

  for (const key of relationKeys) {
    if (!insertOmit.includes(key)) insertOmit.push(key);
    if (!updateOmit.includes(key)) updateOmit.push(key);
  }

  return { insertOmit, insertPartial, updateOmit };
}
