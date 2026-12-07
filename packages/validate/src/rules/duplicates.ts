import type { Namespace } from "@yeti-org/parse";
import { diagnostic, type Diagnostic } from "../utils";

export function validateDuplicates(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const namespaceNames = new Set<string>();

  for (const ns of ast) {
    if (namespaceNames.has(ns.name)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.DUPLICATE_NAMESPACE",
          `Namespace "${ns.name}" is defined more than once`,
          "error",
          ns.loc
        )
      );
    }
    namespaceNames.add(ns.name);

    const entityNames = new Set<string>();
    const enumNames = new Set<string>();

    for (const entity of ns.entities) {
      if (entityNames.has(entity.name)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.DUPLICATE_ENTITY",
            `Entity "${entity.name}" is defined more than once in namespace "${ns.name}"`,
            "error",
            entity.loc
          )
        );
      }
      entityNames.add(entity.name);

      const fieldNames = new Set<string>();
      for (const field of entity.fields) {
        if (fieldNames.has(field.name)) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.DUPLICATE_FIELD",
              `Field "${field.name}" is defined more than once in entity "${entity.name}"`,
              "error",
              field.loc
            )
          );
        }
        fieldNames.add(field.name);
      }
    }

    for (const enumDef of ns.enums) {
      if (enumNames.has(enumDef.name)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.DUPLICATE_ENUM",
            `Enum "${enumDef.name}" is defined more than once in namespace "${ns.name}"`,
            "error",
            enumDef.loc
          )
        );
      }
      enumNames.add(enumDef.name);

      const values = new Set<string>();
      for (const value of enumDef.values) {
        if (values.has(value)) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.DUPLICATE_ENUM_VALUE",
              `Enum "${enumDef.name}" contains duplicate value "${value}"`,
              "error",
              enumDef.loc
            )
          );
        }
        values.add(value);
      }

      if (enumDef.members) {
        const physicalValues = new Set<string>();

        for (const member of enumDef.members) {
          const physical = member.map ?? member.name;

          if (physicalValues.has(physical)) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.DUPLICATE_ENUM_VALUE",
                `Enum "${enumDef.name}" maps more than one member to "${physical}"`,
                "error",
                member.loc ?? enumDef.loc
              )
            );
          }
          physicalValues.add(physical);
        }
      }
    }

    for (const name of entityNames) {
      if (enumNames.has(name)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.NAME_COLLISION",
            `Entity and enum share the name "${name}" in namespace "${ns.name}"`,
            "warning",
            ns.loc
          )
        );
      }
    }
  }

  return diagnostics;
}
