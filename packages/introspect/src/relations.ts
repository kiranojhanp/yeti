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
