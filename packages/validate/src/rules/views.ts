import type { Namespace } from "@yeti-org/parse";
import { diagnostic, type Diagnostic } from "../utils";

export function validateViews(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const views = namespace.views ?? [];
    if (views.length === 0) continue;

    const names = new Set<string>();
    const entityNames = new Set(
      namespace.entities.map((entity) => entity.name.toLowerCase())
    );
    const enumNames = new Set(
      namespace.enums.map((enumDef) => enumDef.name.toLowerCase())
    );

    for (const view of views) {
      const key = view.name.toLowerCase();

      if (names.has(key)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.DUPLICATE_VIEW",
            `View "${view.name}" is defined more than once in namespace "${namespace.name}"`,
            "error",
            view.loc
          )
        );
      }
      names.add(key);

      if (entityNames.has(key) || enumNames.has(key)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.NAME_COLLISION",
            `View "${view.name}" shares its name with an entity or enum in namespace "${namespace.name}"`,
            "warning",
            view.loc
          )
        );
      }

      const hasMap = (view.attributes ?? []).some(
        (attribute) => attribute.name.toLowerCase() === "map"
      );

      if (!view.sql && !hasMap) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.VIEW_WITHOUT_BODY",
            `View "${view.name}" needs a sql('...') body or @map('existing_view')`,
            "error",
            view.loc
          )
        );
      }

      if (view.sql !== undefined && view.sql.trim().length === 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.EMPTY_VIEW_SQL",
            `View "${view.name}" has an empty sql body`,
            "error",
            view.loc
          )
        );
      }

      const fieldNames = new Set<string>();
      for (const field of view.fields) {
        if (fieldNames.has(field.name)) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.DUPLICATE_FIELD",
              `Field "${field.name}" is defined more than once in view "${view.name}"`,
              "error",
              field.loc
            )
          );
        }
        fieldNames.add(field.name);
      }
    }
  }

  return diagnostics;
}
