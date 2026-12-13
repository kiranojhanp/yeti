import type { Namespace } from "@yeti-org/parse";
import { analyzeRelations, getEntityAttributes } from "@yeti-org/parse";
import {
  diagnostic,
  type Diagnostic,
  type RelationIndexByNamespace,
} from "../utils";

export function validateKeys(
  ast: Namespace[],
  relationIndex?: RelationIndexByNamespace
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const ns of ast) {
    const hasContent =
      ns.entities.length > 0 ||
      ns.enums.length > 0 ||
      (ns.partials?.length ?? 0) > 0 ||
      (ns.types?.length ?? 0) > 0 ||
      (ns.views?.length ?? 0) > 0;

    if (!hasContent) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.EMPTY_NAMESPACE",
          `Namespace "${ns.name}" is empty`,
          "warning",
          ns.loc
        )
      );
    }

    /* v8 ignore next -- validate() always supplies the relation index @preserve */
    const relations = relationIndex?.get(ns) ?? analyzeRelations(ns);

    for (const entity of ns.entities) {
      const persisted = entity.fields.filter((field) => !relations.has(field));

      if (persisted.length === 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.EMPTY_ENTITY",
            `Entity "${entity.name}" has no fields`,
            "warning",
            entity.loc
          )
        );
      }

      const primaryKeys = persisted.filter((field) =>
        field.attributes.some((attr) => attr.name.toLowerCase() === "pk")
      );
      const compositePrimaryKey = getEntityAttributes(entity).some(
        (attr) =>
          attr.name.toLowerCase() === "primary_key" && attr.params.length > 0
      );

      if (compositePrimaryKey && primaryKeys.length > 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.CONFLICTING_PRIMARY_KEYS",
            `Entity "${entity.name}" cannot use both @primary_key and field-level @pk`,
            "error",
            entity.loc
          )
        );
      } else if (!compositePrimaryKey && primaryKeys.length === 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.MISSING_PRIMARY_KEY",
            `Entity "${entity.name}" has no primary key`,
            "warning",
            entity.loc
          )
        );
      } else if (primaryKeys.length > 1) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.MULTIPLE_PRIMARY_KEYS",
            `Entity "${entity.name}" has multiple primary key fields`,
            "error",
            entity.loc
          )
        );
      }
    }
  }

  return diagnostics;
}
