import { analyzeRelations, getCompositeForeignKeys } from "@yeti-org/parse";
import type { Field, Namespace } from "@yeti-org/parse";
import { diagnostic, type Diagnostic } from "../utils";

/**
 * Warn about relationship syntax that is being replaced by top-level refs.
 * This is opt-in so existing validation and generation tests keep their exact
 * diagnostic sets.
 */
export function validateDeprecations(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const relations = analyzeRelations(namespace);

    for (const entity of namespace.entities) {
      for (const field of entity.fields) {
        if (hasAttribute(field, "fk")) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.DEPRECATED_INLINE_FK",
              `Inline @fk on "${entity.name}.${field.name}" is deprecated; use a top-level ref`,
              "warning",
              field.loc
            )
          );
        }

        if (hasAttribute(field, "relation")) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.DEPRECATED_RELATION_ATTRIBUTE",
              `@relation on "${entity.name}.${field.name}" is deprecated; use a top-level ref`,
              "warning",
              field.loc
            )
          );
        }

        if (relations.has(field)) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.DEPRECATED_RELATION_FIELD",
              `Relation field "${entity.name}.${field.name}" is deprecated; use a top-level ref`,
              "warning",
              field.loc
            )
          );
        }
      }

      for (const foreignKey of getCompositeForeignKeys(entity)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.DEPRECATED_COMPOSITE_FK",
            `Composite body @fk on "${entity.name}" is deprecated; use a top-level ref`,
            "warning",
            foreignKey.loc
          )
        );
      }
    }
  }

  return diagnostics;
}

function hasAttribute(field: Field, name: string): boolean {
  return field.attributes.some(
    (attribute) => attribute.name.toLowerCase() === name
  );
}
