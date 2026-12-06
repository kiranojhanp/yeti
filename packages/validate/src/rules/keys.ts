import type { Namespace } from "@yeti/parse";
import { diagnostic, type Diagnostic } from "../utils";

export function validateKeys(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const ns of ast) {
    if (ns.entities.length === 0 && ns.enums.length === 0) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.EMPTY_NAMESPACE",
          `Namespace "${ns.name}" is empty`,
          "warning",
          ns.loc
        )
      );
    }

    for (const entity of ns.entities) {
      if (entity.fields.length === 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.EMPTY_ENTITY",
            `Entity "${entity.name}" has no fields`,
            "warning",
            entity.loc
          )
        );
      }

      const primaryKeys = entity.fields.filter((field) =>
        field.attributes.some((attr) => attr.name.toLowerCase() === "pk")
      );

      if (primaryKeys.length === 0) {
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
