import type { Field, Namespace } from "@yeti-org/parse";
import { analyzeRelations } from "@yeti-org/parse";
import {
  diagnostic,
  findEnum,
  KNOWN_TYPES,
  type Diagnostic,
  type RelationIndexByNamespace,
} from "../utils";

export function validateTypes(
  ast: Namespace[],
  knownTypes?: Iterable<string>,
  relationIndex?: RelationIndexByNamespace
): Diagnostic[] {
  const known = new Set(
    [...KNOWN_TYPES, ...(knownTypes ?? [])].map((type) => type.toLowerCase())
  );
  const diagnostics: Diagnostic[] = [];

  for (const ns of ast) {
    /* v8 ignore next -- validate() always supplies the relation index @preserve */
    const relations = relationIndex?.get(ns) ?? analyzeRelations(ns);
    const namespaceKnown = new Set(known);
    for (const type of ns.types ?? []) {
      namespaceKnown.add(type.name.toLowerCase());
    }
    for (const enumDef of ns.enums) {
      namespaceKnown.add(enumDef.name.toLowerCase());
    }

    for (const entity of ns.entities) {
      for (const field of entity.fields) {
        if (relations.has(field)) continue;

        checkFieldType(
          ns,
          namespaceKnown,
          field,
          `"${entity.name}.${field.name}"`,
          diagnostics
        );
      }
    }

    for (const type of ns.types ?? []) {
      if (type.kind !== "composite") continue;

      for (const field of type.fields) {
        checkFieldType(
          ns,
          namespaceKnown,
          field,
          `"${type.name}.${field.name}"`,
          diagnostics
        );
      }
    }

    for (const view of ns.views ?? []) {
      for (const field of view.fields) {
        checkFieldType(
          ns,
          namespaceKnown,
          field,
          `view "${view.name}.${field.name}"`,
          diagnostics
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

function checkFieldType(
  namespace: Namespace,
  known: Set<string>,
  field: Field,
  label: string,
  diagnostics: Diagnostic[]
): void {
  if (!field.type) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_TYPE",
        `Field ${label} is missing a type`,
        "error",
        field.loc
      )
    );
    return;
  }

  const normalized = field.type.toLowerCase();
  if (
    normalized === "serial" ||
    known.has(normalized) ||
    findEnum(namespace, field.type)
  ) {
    return;
  }

  diagnostics.push(
    diagnostic(
      "VALIDATE.UNKNOWN_TYPE",
      `Unknown type "${field.type}" on ${label}`,
      "warning",
      field.loc
    )
  );
}
