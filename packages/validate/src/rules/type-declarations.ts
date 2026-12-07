import { collectAliases, collectCompositeTypes } from "@yeti-org/parse";
import type { Namespace, TypeDeclaration } from "@yeti-org/parse";
import { diagnostic, KNOWN_TYPES, type Diagnostic } from "../utils";

/**
 * Validate `type name = ...` aliases and `type name:` composite declarations.
 * Alias cycles are reported by `resolveTypeAliases`, which the resolver runs.
 */
export function validateTypeDeclarations(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const types = namespace.types ?? [];
    if (types.length === 0) continue;

    const declared = new Map<string, TypeDeclaration>();
    const entityNames = new Set(
      namespace.entities.map((entity) => entity.name.toLowerCase())
    );
    const enumNames = new Set(
      namespace.enums.map((enumDef) => enumDef.name.toLowerCase())
    );
    const aliases = collectAliases(namespace);
    const composites = collectCompositeTypes(namespace);

    for (const type of types) {
      const key = type.name.toLowerCase();

      if (declared.has(key)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.DUPLICATE_TYPE",
            `Type "${type.name}" is defined more than once in namespace "${namespace.name}"`,
            "error",
            type.loc
          )
        );
      }
      declared.set(key, type);

      if (entityNames.has(key) || enumNames.has(key)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.NAME_COLLISION",
            `Type "${type.name}" shares its name with an entity or enum in namespace "${namespace.name}"`,
            "warning",
            type.loc
          )
        );
      }

      if (type.kind === "alias") {
        validateAliasTarget(namespace, type, aliases, composites, diagnostics);
        continue;
      }

      validateCompositeType(namespace, type, diagnostics);
    }
  }

  return diagnostics;
}

function validateAliasTarget(
  namespace: Namespace,
  type: Extract<TypeDeclaration, { kind: "alias" }>,
  aliases: Map<string, unknown>,
  composites: Map<string, unknown>,
  diagnostics: Diagnostic[]
): void {
  const target = type.type.toLowerCase();

  if (
    target === "serial" ||
    KNOWN_TYPES.has(target) ||
    aliases.has(target) ||
    composites.has(target) ||
    namespace.enums.some((enumDef) => enumDef.name.toLowerCase() === target)
  ) {
    return;
  }

  diagnostics.push(
    diagnostic(
      "VALIDATE.UNKNOWN_TYPE",
      `Unknown type "${type.type}" in alias "${type.name}"`,
      "warning",
      type.loc
    )
  );
}

function validateCompositeType(
  namespace: Namespace,
  type: Extract<TypeDeclaration, { kind: "composite" }>,
  diagnostics: Diagnostic[]
): void {
  if (type.fields.length === 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.EMPTY_COMPOSITE_TYPE",
        `Composite type "${type.name}" must define at least one field`,
        "error",
        type.loc
      )
    );
  }

  const fieldNames = new Set<string>();

  for (const field of type.fields) {
    if (fieldNames.has(field.name)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.DUPLICATE_TYPE_FIELD",
          `Field "${field.name}" is defined more than once in composite type "${type.name}"`,
          "error",
          field.loc
        )
      );
    }
    fieldNames.add(field.name);

    if (field.attributes.length > 0) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_COMPOSITE_ATTRIBUTE",
          `Composite type field "${type.name}.${field.name}" cannot have attributes`,
          "error",
          field.attributes[0]?.loc ?? field.loc
        )
      );
    }
  }
}
