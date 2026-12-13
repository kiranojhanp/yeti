import type { AttributeParamKind, Ref } from "@yeti-org/parse";

export interface RefInput {
  sourceTable: string;
  sourceColumns: string[];
  targetNamespace?: string;
  targetTable: string;
  targetColumns: string[];
  options?: string[];
}

/**
 * Build an unnamed many-to-one ref from introspected foreign-key data. The
 * inverse relationship property is inferred later by `resolveRelationships`.
 */
export function buildRef(input: RefInput): Ref {
  const params = input.options ?? [];

  return {
    operator: ">",
    left: { table: input.sourceTable, columns: input.sourceColumns },
    right: {
      namespace: input.targetNamespace,
      table: input.targetTable,
      columns: input.targetColumns,
    },
    attributes:
      params.length > 0
        ? [
            {
              name: "ref",
              params,
              paramKinds: params.map(() => "keyValue" as AttributeParamKind),
            },
          ]
        : undefined,
  };
}

/**
 * Give the second and later ref from one source table to the same target an
 * explicit inverse name. Without this, `yeti types` reports a property
 * collision for a common author/editor pair and drops the second property.
 */
export function disambiguateInverses(refs: Ref[]): void {
  const seen = new Map<string, number>();

  for (const ref of refs) {
    if (ref.operator === "<>") continue;
    if (ref.left.table.toLowerCase() === ref.right.table.toLowerCase())
      continue;

    const target = `${ref.right.namespace ?? ""}\u0000${ref.right.table.toLowerCase()}`;
    const key = `${ref.left.table.toLowerCase()}\u0000${target}`;
    const count = seen.get(key) ?? 0;

    if (count > 0) {
      const base =
        ref.left.columns.length === 1
          ? ref.left.columns[0]!.replace(/_id$/, "")
          : ref.left.columns.join("_");
      addOption(ref, `inverse: ${ref.left.table}_${base}`);
    }

    seen.set(key, count + 1);
  }
}

function addOption(ref: Ref, option: string): void {
  const attribute = ref.attributes?.[0];

  if (attribute) {
    attribute.params.push(option);
    attribute.paramKinds = [
      ...(attribute.paramKinds ?? []),
      "keyValue" as AttributeParamKind,
    ];
    return;
  }

  ref.attributes = [
    { name: "ref", params: [option], paramKinds: ["keyValue"] },
  ];
}
