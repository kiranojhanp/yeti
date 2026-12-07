import type { PackedNamespace, KernelScratch } from "./pack";
import { FLAG_IS_ARRAY, FLAG_EXPLICIT, OP_SHIFT } from "./pack";

export const KIND_NONE = 0;
export const KIND_RELATION = 1;
export const KIND_MANY_TO_MANY = 2;

/**
 * Pure TypeScript kernel. This is a line-for-line mirror of
 * `assembly/relations.ts`, operating on the same flat packed representation.
 * It is the language-for-language baseline for the wasm kernel.
 */
export function computeRelationsTs(
  packed: PackedNamespace,
  scratch: KernelScratch
): void {
  const {
    entityCount,
    fieldCount,
    typeIdCount,
    entityNameIds,
    fieldOwner,
    fieldTypeId,
    fieldFlags,
  } = packed;
  const { entityByType, targetEntity, entityFieldStart, outKind } = scratch;

  entityByType.fill(-1);

  for (let e = 0; e < entityCount; e++) {
    const nameId = entityNameIds[e]!;
    if (nameId >= 0 && nameId < typeIdCount) {
      entityByType[nameId] = e;
    }
  }

  for (let f = 0; f < fieldCount; f++) {
    const flags = fieldFlags[f]!;
    const hasExplicit = (flags & FLAG_EXPLICIT) !== 0;
    const op = (flags >> OP_SHIFT) & 3;
    const typeId = fieldTypeId[f]!;
    const target =
      typeId >= 0 && typeId < typeIdCount ? entityByType[typeId]! : -1;

    let kind = KIND_NONE;
    if (hasExplicit) {
      kind = op === 3 ? KIND_MANY_TO_MANY : KIND_RELATION;
    } else if (target >= 0) {
      kind = KIND_RELATION;
    }

    targetEntity[f] = target;
    outKind[f] = kind;
  }

  let cursor = 0;
  for (let e = 0; e < entityCount; e++) {
    entityFieldStart[e] = cursor;
    while (cursor < fieldCount && fieldOwner[cursor] === e) {
      cursor++;
    }
  }
  entityFieldStart[entityCount] = fieldCount;

  for (let f = 0; f < fieldCount; f++) {
    const flags = fieldFlags[f]!;
    if ((flags & FLAG_IS_ARRAY) === 0) continue;
    if (outKind[f] === KIND_MANY_TO_MANY) continue;
    if (((flags >> OP_SHIFT) & 3) === 1) continue;

    const target = targetEntity[f]!;
    if (target < 0) continue;

    const owner = fieldOwner[f]!;
    const start = entityFieldStart[target]!;
    const end = entityFieldStart[target + 1]!;

    for (let g = start; g < end; g++) {
      if (g === f) continue;
      if (outKind[g] === KIND_NONE) continue;
      if (targetEntity[g] !== owner) continue;

      const gFlags = fieldFlags[g]!;
      if ((gFlags & FLAG_IS_ARRAY) === 0) continue;
      if (((gFlags >> OP_SHIFT) & 3) === 1) continue;

      outKind[f] = KIND_MANY_TO_MANY;
      outKind[g] = KIND_MANY_TO_MANY;
    }
  }
}
