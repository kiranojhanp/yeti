import { getRelation } from "@yeti/parse";
import type { Field, Namespace } from "@yeti/parse";

/**
 * Flat, allocation-light view of a namespace that both the TypeScript kernel
 * and the WebAssembly kernel consume. Strings are interned to integer ids so
 * the wasm boundary never has to copy UTF-8.
 */
export interface PackedNamespace {
  entityCount: number;
  fieldCount: number;
  typeIdCount: number;
  entityNameIds: Int32Array;
  fieldOwner: Int32Array;
  fieldTypeId: Int32Array;
  fieldFlags: Int32Array;
  /** Field objects in the same order as the packed arrays, for parity checks. */
  fields: Field[];
  /** Entity name per index, for diagnostics/parity checks. */
  entityNames: string[];
}

export const FLAG_IS_ARRAY = 1;
export const FLAG_EXPLICIT = 2;
export const OP_SHIFT = 2;

function intern(table: Map<string, number>, value: string): number {
  const key = value.toLowerCase();
  let id = table.get(key);
  if (id === undefined) {
    id = table.size;
    table.set(key, id);
  }
  return id;
}

export function packNamespace(namespace: Namespace): PackedNamespace {
  const table = new Map<string, number>();

  const entityNameIds: number[] = [];
  for (const entity of namespace.entities) {
    entityNameIds.push(intern(table, entity.name));
  }

  const fieldOwner: number[] = [];
  const fieldTypeId: number[] = [];
  const fieldFlags: number[] = [];
  const fields: Field[] = [];

  for (let e = 0; e < namespace.entities.length; e++) {
    for (const field of namespace.entities[e]!.fields) {
      let flags = field.isArray ? FLAG_IS_ARRAY : 0;
      const explicit = getRelation(field);
      if (explicit) {
        flags |= FLAG_EXPLICIT;
        const op = explicit.operator;
        const encoded = op === "<" ? 1 : op === ">" ? 2 : op === "<>" ? 3 : 0;
        flags |= encoded << OP_SHIFT;
      }

      fieldOwner.push(e);
      fieldTypeId.push(intern(table, field.type));
      fieldFlags.push(flags);
      fields.push(field);
    }
  }

  return {
    entityCount: namespace.entities.length,
    fieldCount: fields.length,
    typeIdCount: table.size,
    entityNameIds: Int32Array.from(entityNameIds),
    fieldOwner: Int32Array.from(fieldOwner),
    fieldTypeId: Int32Array.from(fieldTypeId),
    fieldFlags: Int32Array.from(fieldFlags),
    fields,
    entityNames: namespace.entities.map((entity) => entity.name),
  };
}

/** Scratch buffers shared by the TypeScript kernel. */
export interface KernelScratch {
  entityByType: Int32Array;
  targetEntity: Int32Array;
  entityFieldStart: Int32Array;
  outKind: Uint8Array;
}

export function createScratch(packed: PackedNamespace): KernelScratch {
  return {
    entityByType: new Int32Array(packed.typeIdCount),
    targetEntity: new Int32Array(packed.fieldCount),
    entityFieldStart: new Int32Array(packed.entityCount + 1),
    outKind: new Uint8Array(packed.fieldCount),
  };
}
