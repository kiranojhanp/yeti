import type { Attribute, Field, Namespace } from "@yeti/parse";
import { analyzeRelations } from "@yeti/parse";
import { diagnostic, type Diagnostic } from "../utils";

const STRING_TYPES = new Set([
  "varchar",
  "string",
  "text",
  "char",
  "bpchar",
  "uuid",
  "date",
  "time",
  "timestamp",
  "datetime",
  "timestamptz",
  "interval",
  "inet",
  "cidr",
  "macaddr",
  "tsvector",
  "xml",
]);

const NUMBER_TYPES = new Set([
  "serial",
  "bigserial",
  "smallserial",
  "integer",
  "int",
  "bigint",
  "smallint",
  "int2",
  "int4",
  "int8",
  "float",
  "float4",
  "float8",
  "real",
  "double",
  "decimal",
  "numeric",
  "money",
]);

const STRING_VALIDATORS = new Set([
  "email",
  "url",
  "uuid",
  "date",
  "time",
  "datetime",
  "phone",
]);

const TEXT_ARG_VALIDATORS = new Set([
  "regex",
  "startswith",
  "endswith",
  "contains",
]);

const NUMBER_ARG_VALIDATORS = new Set(["gt", "gte", "lt", "lte"]);
const NO_ARG_VALIDATORS = new Set(["trim", "lower", "upper"]);

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}

function kindOf(attr: Attribute, index: number): string | undefined {
  return (
    attr.paramKinds?.[index] ??
    (index < attr.params.length
      ? inferKind(attr.params[index] ?? "")
      : undefined)
  );
}

function inferKind(value: string): string {
  if (/^[+-]?\d+(\.\d+)?$/.test(value)) return "number";
  if (value === "true" || value === "false") return "boolean";
  if (value === "null") return "null";
  return "string";
}

export function validateValidationAttributes(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const relations = analyzeRelations(namespace);
    for (const entity of namespace.entities) {
      for (const field of entity.fields) {
        if (relations.has(field)) continue;

        for (const attr of field.attributes) {
          validateAttribute(entity.name, field, attr, diagnostics);
        }
      }
    }
  }

  return diagnostics;
}

function validateAttribute(
  entityName: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  const name = normalizeName(attr.name);
  const context = `${entityName}.${field.name}`;

  if (name === "length") {
    validateLength(context, field, attr, diagnostics);
    return;
  }

  if (STRING_VALIDATORS.has(name)) {
    validateStringValidator(context, field, attr, diagnostics);
    return;
  }

  if (TEXT_ARG_VALIDATORS.has(name)) {
    validateTextValidator(context, field, attr, diagnostics);
    return;
  }

  if (NUMBER_ARG_VALIDATORS.has(name)) {
    validateNumberValidator(context, field, attr, diagnostics);
    return;
  }

  if (NO_ARG_VALIDATORS.has(name)) {
    validateNoArgValidator(context, field, attr, diagnostics);
  }
}

function validateLength(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (!field.isArray && !STRING_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a string or list field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length === 0 || attr.params.length > 3) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts min, max, and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
  }

  const min = attr.params[0];
  const max = attr.params[1];
  const message = attr.params[2];

  if (min !== undefined && kindOf(attr, 0) !== "number") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} min on "${context}" must be a number`,
        "error",
        attr.loc
      )
    );
  }
  if (max !== undefined && kindOf(attr, 1) !== "number") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} max on "${context}" must be a number`,
        "error",
        attr.loc
      )
    );
  }
  if (message !== undefined && kindOf(attr, 2) !== "string") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} message on "${context}" must be a quoted string`,
        "error",
        attr.loc
      )
    );
  }

  if (min !== undefined && max !== undefined && Number(min) > Number(max)) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} min cannot be greater than max on "${context}"`,
        "error",
        attr.loc
      )
    );
  }
}

function validateStringValidator(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray || !STRING_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a string field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length > 1) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
        `@${attr.name} on "${context}" accepts at most one message`,
        "warning",
        attr.loc
      )
    );
  }

  if (attr.params.length === 1 && kindOf(attr, 0) !== "string") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} message on "${context}" must be a quoted string`,
        "error",
        attr.loc
      )
    );
  }
}

function validateTextValidator(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray || !STRING_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a string field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length === 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_VALIDATION_PARAM",
        `@${attr.name} on "${context}" requires a value`,
        "error",
        attr.loc
      )
    );
    return;
  }

  if (attr.params.length > 2) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
        `@${attr.name} on "${context}" accepts a value and an optional message`,
        "warning",
        attr.loc
      )
    );
  }

  if (kindOf(attr, 0) !== "string") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} value on "${context}" must be a quoted string`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params[1] !== undefined && kindOf(attr, 1) !== "string") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} message on "${context}" must be a quoted string`,
        "error",
        attr.loc
      )
    );
  }

  if (normalizeName(attr.name) === "regex") {
    try {
      new RegExp(attr.params[0] ?? "");
    } catch {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_VALIDATION_PARAM",
          `@${attr.name} on "${context}" has an invalid pattern`,
          "error",
          attr.loc
        )
      );
    }
  }
}

function validateNumberValidator(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray || !NUMBER_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a number field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length === 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_VALIDATION_PARAM",
        `@${attr.name} on "${context}" requires a number`,
        "error",
        attr.loc
      )
    );
    return;
  }

  if (attr.params.length > 2) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
        `@${attr.name} on "${context}" accepts a number and an optional message`,
        "warning",
        attr.loc
      )
    );
  }

  if (kindOf(attr, 0) !== "number") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} value on "${context}" must be a number`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params[1] !== undefined && kindOf(attr, 1) !== "string") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} message on "${context}" must be a quoted string`,
        "error",
        attr.loc
      )
    );
  }
}

function validateNoArgValidator(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray || !STRING_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a string field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length > 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
        `@${attr.name} on "${context}" does not accept parameters`,
        "warning",
        attr.loc
      )
    );
  }
}
