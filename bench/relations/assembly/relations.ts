/**
 * Relation-analysis kernel, compiled to WebAssembly with AssemblyScript.
 *
 * This is a drop-in equivalent of `analyzeRelations` from `@yeti/parse` for
 * the piece the validator actually needs: the relation kind of every field.
 *
 * Inputs are packed by the JavaScript host into integer arrays (see
 * `src/pack.ts`), so the kernel does zero string work and zero allocation.
 * All buffers are provided by the host and reused between calls.
 *
 * Field flag bit layout:
 *   bit 0      field is an array
 *   bit 1      field has an explicit `@relation` attribute
 *   bits 2..3  explicit operator: 0 none, 1 `<`, 2 `>`, 3 `<>`
 */

// NOTE: no dynamic allocation happens here on purpose. Buffers are supplied by
// the host so the measured kernel is pure compute.
export function compute(
  entityCount: i32,
  entityNameIds: usize,
  typeIdCount: i32,
  entityByType: usize,
  fieldCount: i32,
  fieldOwner: usize,
  fieldTypeId: usize,
  fieldFlags: usize,
  entityFieldStart: usize,
  targetEntity: usize,
  outKind: usize
): void {
  // Reset the type-id -> entity-index lookup. -1 means "no entity has this name".
  for (let i = 0; i < typeIdCount; i++) {
    store<i32>(entityByType + (i << 2), -1);
  }

  // Entities own exactly one name id (last duplicate wins, like the JS Map).
  for (let e = 0; e < entityCount; e++) {
    const nameId = load<i32>(entityNameIds + (e << 2));
    if (nameId >= 0 && nameId < typeIdCount) {
      store<i32>(entityByType + (nameId << 2), e);
    }
  }

  // Pass 1: classify every field. An explicit @relation always wins; otherwise
  // a field whose type names an entity is an inferred relation.
  for (let f = 0; f < fieldCount; f++) {
    const flags = load<i32>(fieldFlags + (f << 2));
    const hasExplicit = (flags & 2) != 0;
    const op = (flags >> 2) & 3;
    const typeId = load<i32>(fieldTypeId + (f << 2));
    const target =
      typeId >= 0 && typeId < typeIdCount
        ? load<i32>(entityByType + (typeId << 2))
        : -1;

    let kind = 0;
    if (hasExplicit) {
      kind = op == 3 ? 2 : 1;
    } else if (target >= 0) {
      kind = 1;
    }

    store<i32>(targetEntity + (f << 2), target);
    store<u8>(outKind + f, <u8>kind);
  }

  // Fields are emitted grouped by owning entity, in declaration order.
  let cursor = 0;
  for (let e = 0; e < entityCount; e++) {
    store<i32>(entityFieldStart + (e << 2), cursor);
    while (cursor < fieldCount && load<i32>(fieldOwner + (cursor << 2)) == e) {
      cursor++;
    }
  }
  store<i32>(entityFieldStart + (entityCount << 2), fieldCount);

  // Pass 2: infer implicit many-to-many pairs. Two array relation fields that
  // point at each other become many-to-many unless either side opts out with
  // the `<` operator (mirrors analyzeRelations).
  for (let f = 0; f < fieldCount; f++) {
    const flags = load<i32>(fieldFlags + (f << 2));
    if ((flags & 1) == 0) continue; // not an array
    if (load<u8>(outKind + f) == 2) continue; // already explicit many-to-many
    if (((flags >> 2) & 3) == 1) continue; // operator `<`

    const target = load<i32>(targetEntity + (f << 2));
    if (target < 0) continue;

    const owner = load<i32>(fieldOwner + (f << 2));
    const start = load<i32>(entityFieldStart + (target << 2));
    const end = load<i32>(entityFieldStart + ((target + 1) << 2));

    for (let g = start; g < end; g++) {
      if (g == f) continue;
      if (load<u8>(outKind + g) == 0) continue; // not a relation field
      if (load<i32>(targetEntity + (g << 2)) != owner) continue;

      const gFlags = load<i32>(fieldFlags + (g << 2));
      if ((gFlags & 1) == 0) continue; // pair is not an array
      if (((gFlags >> 2) & 3) == 1) continue; // pair operator `<`

      store<u8>(outKind + f, 2);
      store<u8>(outKind + g, 2);
    }
  }
}
