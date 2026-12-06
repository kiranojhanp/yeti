import type { Namespace } from "@yeti/parse";
import { diagnostic, KNOWN_ATTRIBUTES, type Diagnostic } from "../utils";

export function validateAttributes(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const ns of ast) {
    for (const entity of ns.entities) {
      for (const field of entity.fields) {
        for (const attr of field.attributes) {
          const name = attr.name.toLowerCase();

          if (!KNOWN_ATTRIBUTES.has(name)) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.UNKNOWN_ATTRIBUTE",
                `Unknown attribute "@${attr.name}"`,
                "warning",
                attr.loc
              )
            );
            continue;
          }

          if (
            name === "default" &&
            (!attr.params || attr.params.length === 0)
          ) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.MISSING_DEFAULT",
                `@default on "${entity.name}.${field.name}" requires a value`,
                "error",
                attr.loc
              )
            );
          }

          if (name === "fk") {
            const reference = attr.params?.find((param) =>
              param.trim().startsWith(">")
            );
            if (!reference) {
              diagnostics.push(
                diagnostic(
                  "VALIDATE.MISSING_FK_REFERENCE",
                  `@fk on "${entity.name}.${field.name}" requires a reference`,
                  "error",
                  attr.loc
                )
              );
            }
          }

          if (
            (name === "pk" || name === "unique" || name === "index") &&
            attr.params &&
            attr.params.length > 0
          ) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
                `@${name} does not accept parameters`,
                "warning",
                attr.loc
              )
            );
          }
        }
      }
    }
  }

  return diagnostics;
}
