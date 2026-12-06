import type { Namespace } from "@yeti/parse";
import {
  diagnostic,
  findEnum,
  KNOWN_TYPES,
  type Diagnostic,
} from "../utils";

export function validateTypes(
  ast: Namespace[],
  knownTypes?: Iterable<string>
): Diagnostic[] {
  const known = new Set(
    [...KNOWN_TYPES, ...(knownTypes ?? [])].map((type) => type.toLowerCase())
  );
  const diagnostics: Diagnostic[] = [];

  for (const ns of ast) {
    for (const entity of ns.entities) {
      for (const field of entity.fields) {
        if (!field.type) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.MISSING_TYPE",
              `Field "${entity.name}.${field.name}" is missing a type`,
              "error",
              field.loc
            )
          );
          continue;
        }

        const normalized = field.type.toLowerCase();
        if (
          normalized === "serial" ||
          known.has(normalized) ||
          findEnum(ns, field.type)
        ) {
          continue;
        }

        diagnostics.push(
          diagnostic(
            "VALIDATE.UNKNOWN_TYPE",
            `Unknown type "${field.type}" on "${entity.name}.${field.name}"`,
            "warning",
            field.loc
          )
        );
      }
    }

    for (const enumDef of ns.enums) {
      if (enumDef.values.length === 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.EMPTY_ENUM",
            `Enum "${enumDef.name}" must define at least one value`,
            "error",
            enumDef.loc
          )
        );
      }
    }
  }

  return diagnostics;
}
