import type { Namespace } from "@yeti/parse";
import {
  diagnostic,
  normalizeReferentialAction,
  parseReference,
  type Diagnostic,
} from "../utils";

export function validateReferences(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const namespaces = new Map(ast.map((ns) => [ns.name, ns]));

  for (const ns of ast) {
    for (const entity of ns.entities) {
      for (const field of entity.fields) {
        for (const attr of field.attributes) {
          if (attr.name.toLowerCase() !== "fk") continue;

          const reference = attr.params?.find((param) =>
            param.trim().startsWith(">")
          );
          if (!reference) continue;

          const parsed = parseReference(reference);
          if (!parsed) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.INVALID_FK_REFERENCE",
                `Invalid foreign key reference "${reference}"`,
                "error",
                attr.loc
              )
            );
            continue;
          }

          const targetNamespace = namespaces.get(parsed.namespace ?? ns.name);
          if (!targetNamespace) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.UNKNOWN_FK_NAMESPACE",
                `Foreign key references unknown namespace "${parsed.namespace}"`,
                "error",
                attr.loc
              )
            );
            continue;
          }

          const targetEntity = targetNamespace.entities.find(
            (candidate) => candidate.name === parsed.table
          );
          if (!targetEntity) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.UNKNOWN_FK_TARGET",
                `Foreign key references unknown table "${parsed.table}" in namespace "${targetNamespace.name}"`,
                "error",
                attr.loc
              )
            );
            continue;
          }

          if (
            !targetEntity.fields.some(
              (candidate) => candidate.name === parsed.column
            )
          ) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.UNKNOWN_FK_COLUMN",
                `Foreign key references unknown column "${parsed.column}" on "${targetEntity.name}"`,
                "error",
                attr.loc
              )
            );
          }

          for (const key of ["ondelete", "onupdate"]) {
            const option = attr.params?.find((param) =>
              param.toLowerCase().startsWith(`${key}:`)
            );
            if (!option) continue;

            const value = option.slice(option.indexOf(":") + 1).trim();
            if (!normalizeReferentialAction(value)) {
              diagnostics.push(
                diagnostic(
                  "VALIDATE.INVALID_REFERENTIAL_ACTION",
                  `Invalid ${key} value "${value}"`,
                  "error",
                  attr.loc
                )
              );
            }
          }
        }
      }
    }
  }

  return diagnostics;
}
