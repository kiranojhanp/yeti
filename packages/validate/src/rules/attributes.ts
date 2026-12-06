import type { Attribute, Entity, Field, Namespace } from "@yeti/parse";
import { diagnostic, KNOWN_ATTRIBUTES, type Diagnostic } from "../utils";

const FIELD_ONLY = new Set(["pk", "default", "fk", "not_null", "null"]);
const ENTITY_ONLY = new Set(["primary_key", "check"]);

export function validateAttributes(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const ns of ast) {
    for (const entity of ns.entities) {
      validateEntityAttributes(entity, diagnostics);
      for (const field of entity.fields) {
        validateFieldAttributes(entity, field, diagnostics);
      }
    }

    for (const enumDef of ns.enums) {
      for (const member of enumDef.members ?? []) {
        for (const attr of member.attributes ?? []) {
          validateEnumMemberAttribute(
            enumDef.name,
            member.name,
            attr,
            diagnostics
          );
        }
      }
    }
  }

  return diagnostics;
}

function validateEnumMemberAttribute(
  enumName: string,
  memberName: string,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  const name = attr.name.toLowerCase();

  if (name !== "map" && name !== "note") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_ENUM_ATTRIBUTE",
        `@${attr.name} is not valid on enum value "${enumName}.${memberName}"`,
        "warning",
        attr.loc
      )
    );
    return;
  }

  if (!attr.params[0]) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_ATTRIBUTE_VALUE",
        `@${name} on "${enumName}.${memberName}" requires a value`,
        "error",
        attr.loc
      )
    );
    return;
  }

  if (attr.paramKinds?.[0] && attr.paramKinds[0] !== "string") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_ENUM_ATTRIBUTE",
        `@${name} on "${enumName}.${memberName}" requires a quoted string`,
        "error",
        attr.loc
      )
    );
  }
}

function validateEntityAttributes(
  entity: Entity,
  diagnostics: Diagnostic[]
): void {
  for (const attr of entity.attributes ?? []) {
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

    if (FIELD_ONLY.has(name)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.FIELD_ATTRIBUTE_ON_ENTITY",
          `@${name} is a field attribute and is ignored on an entity`,
          "warning",
          attr.loc
        )
      );
      continue;
    }

    if (name === "primary_key" || name === "unique" || name === "index") {
      validateColumnList(entity, attr, name, diagnostics);
    }

    if (name === "check" && !attr.params[0]) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.MISSING_CHECK_EXPRESSION",
          `@check on "${entity.name}" requires an expression`,
          "error",
          attr.loc
        )
      );
    }

    if (
      (name === "note" || name === "map" || name === "renamed_from") &&
      !attr.params[0]
    ) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.MISSING_ATTRIBUTE_VALUE",
          `@${name} on "${entity.name}" requires a value`,
          "error",
          attr.loc
        )
      );
    }
  }
}

function validateFieldAttributes(
  entity: Entity,
  field: Field,
  diagnostics: Diagnostic[]
): void {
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

    if (ENTITY_ONLY.has(name)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.ENTITY_ATTRIBUTE_ON_FIELD",
          `@${name} is an entity attribute and is ignored on a field`,
          "warning",
          attr.loc
        )
      );
      continue;
    }

    if (name === "default" && attr.params.length === 0) {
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
      const reference = attr.params.find((param) =>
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
      attr.params.length > 0
    ) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
          `@${name} does not accept parameters on a field`,
          "warning",
          attr.loc
        )
      );
    }

    if (
      (name === "note" || name === "map" || name === "renamed_from") &&
      !attr.params[0]
    ) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.MISSING_ATTRIBUTE_VALUE",
          `@${name} on "${entity.name}.${field.name}" requires a value`,
          "error",
          attr.loc
        )
      );
    }

    if ((name === "not_null" || name === "null") && attr.params.length > 0) {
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

  if (
    field.attributes.some((attr) => attr.name.toLowerCase() === "not_null") &&
    field.attributes.some((attr) => attr.name.toLowerCase() === "null")
  ) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.CONFLICTING_NULLABILITY",
        `Field "${entity.name}.${field.name}" cannot be both @not_null and @null`,
        "error",
        field.loc
      )
    );
  }
}

function validateColumnList(
  entity: Entity,
  attr: Attribute,
  name: string,
  diagnostics: Diagnostic[]
): void {
  if (attr.params.length === 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_COLUMNS",
        `@${name} on "${entity.name}" requires at least one column`,
        "error",
        attr.loc
      )
    );
    return;
  }

  for (const column of attr.params) {
    if (!entity.fields.some((field) => field.name === column)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.UNKNOWN_COLUMN",
          `@${name} on "${entity.name}" references unknown column "${column}"`,
          "error",
          attr.loc
        )
      );
    }
  }
}
