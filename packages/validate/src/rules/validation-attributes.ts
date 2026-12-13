import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { analyzeRelations } from "@yeti-org/parse";
import {
  diagnostic,
  type Diagnostic,
  type RelationIndexByNamespace,
} from "../utils";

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
  "json",
  "slug",
  "hostname",
  "ipv4",
  "ipv6",
  "base64",
  "hex",
  "semver",
  "notblank",
  "nowhitespace",
  "lowercase",
  "uppercase",
]);

const TEXT_ARG_VALIDATORS = new Set([
  "regex",
  "startswith",
  "endswith",
  "contains",
]);

const NUMBER_ARG_VALIDATORS = new Set(["gt", "gte", "lt", "lte"]);
const NO_ARG_VALIDATORS = new Set(["trim", "lower", "upper"]);
const NUMERIC_LIMIT_VALIDATORS = new Set(["min", "max", "between"]);
const NUMERIC_SIMPLE_VALIDATORS = new Set([
  "positive",
  "negative",
  "nonnegative",
  "nonpositive",
  "int",
]);
const IN_VALIDATORS = new Set(["in", "notin"]);
const ARRAY_VALIDATORS = new Set(["minitems", "maxitems", "nonempty"]);
const DATE_NOARG_VALIDATORS = new Set([
  "past",
  "future",
  "pastorpresent",
  "futureorpresent",
]);
const DATE_ARG_VALIDATORS = new Set(["beforedate", "afterdate"]);
const CROSS_FIELD_VALIDATORS = new Set([
  "equalsfield",
  "afterfield",
  "beforefield",
]);
const DATE_TYPES = new Set(["date", "timestamp", "datetime", "timestamptz"]);

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}

function kindOf(attr: Attribute, index: number): string | undefined {
  return (
    attr.paramKinds?.[index] ??
    (index < attr.params.length
      ? inferKind(
          /* v8 ignore next -- index is in range; values are strings @preserve */
          attr.params[index] ?? ""
        )
      : /* v8 ignore next -- every caller checks the index against params.length @preserve */ undefined)
  );
}

function inferKind(value: string): string {
  if (/^[+-]?\d+(\.\d+)?$/.test(value)) return "number";
  if (value === "true" || value === "false") return "boolean";
  if (value === "null") return "null";
  return "string";
}

export function validateValidationAttributes(
  ast: Namespace[],
  relationIndex?: RelationIndexByNamespace
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const relations =
      /* v8 ignore next -- validate() always supplies the relation index @preserve */
      relationIndex?.get(namespace) ?? analyzeRelations(namespace);
    for (const entity of namespace.entities) {
      const fields = new Map(entity.fields.map((field) => [field.name, field]));
      for (const field of entity.fields) {
        if (relations.has(field)) continue;

        for (const attr of field.attributes) {
          validateAttribute(
            entity,
            field,
            attr,
            relations,
            fields,
            diagnostics
          );
        }
      }
    }
  }

  return diagnostics;
}

function validateAttribute(
  entity: Entity,
  field: Field,
  attr: Attribute,
  relations: Map<Field, unknown>,
  fields: Map<string, Field>,
  diagnostics: Diagnostic[]
): void {
  const name = normalizeName(attr.name);
  const context = `${entity.name}.${field.name}`;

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
    return;
  }

  if (NUMERIC_LIMIT_VALIDATORS.has(name)) {
    validateNumericLimit(context, field, attr, diagnostics);
    return;
  }

  if (NUMERIC_SIMPLE_VALIDATORS.has(name)) {
    validateNumericSimple(context, field, attr, diagnostics);
    return;
  }

  if (name === "multipleof") {
    validateMultipleOf(context, field, attr, diagnostics);
    return;
  }

  if (IN_VALIDATORS.has(name)) {
    validateIn(context, field, attr, diagnostics);
    return;
  }

  if (name === "equals") {
    validateEquals(context, field, attr, diagnostics);
    return;
  }

  if (ARRAY_VALIDATORS.has(name)) {
    validateArraySize(context, field, attr, diagnostics);
    return;
  }

  if (DATE_NOARG_VALIDATORS.has(name)) {
    validateDateNoArg(context, field, attr, diagnostics);
    return;
  }

  if (DATE_ARG_VALIDATORS.has(name)) {
    validateDateArg(context, field, attr, diagnostics);
    return;
  }

  if (CROSS_FIELD_VALIDATORS.has(name)) {
    validateCrossField(context, field, attr, relations, fields, diagnostics);
    return;
  }

  if (name === "comparefield") {
    validateCompareField(context, field, attr, relations, fields, diagnostics);
    return;
  }

  if (name === "requiredif") {
    validateRequiredIf(context, field, attr, relations, fields, diagnostics);
    return;
  }

  if (name === "exactlyoneof" || name === "atleastoneof") {
    validateFieldSet(context, field, attr, relations, fields, diagnostics);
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
      /* v8 ignore next -- a missing value is rejected before this point @preserve */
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

function validateNumericLimit(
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

  const expected = normalizeName(attr.name) === "between" ? 2 : 1;
  if (attr.params.length < expected || attr.params.length > expected + 1) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts ${expected} numeric value${expected === 1 ? "" : "s"} and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
  }

  for (let index = 0; index < expected; index += 1) {
    if (kindOf(attr, index) !== "number") {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_VALIDATION_PARAM",
          `@${attr.name} value ${index + 1} on "${context}" must be a number`,
          "error",
          attr.loc
        )
      );
    }
  }

  if (
    attr.params.length === expected + 1 &&
    kindOf(attr, expected) !== "string"
  ) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} message on "${context}" must be a quoted string`,
        "error",
        attr.loc
      )
    );
  }

  if (
    normalizeName(attr.name) === "between" &&
    Number(attr.params[0]) > Number(attr.params[1])
  ) {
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

function validateNumericSimple(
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

function validateMultipleOf(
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

  if (attr.params.length === 0 || attr.params.length > 2) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts a number and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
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
  } else if (Number(attr.params[0]) <= 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} value on "${context}" must be greater than zero`,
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

function validateIn(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} cannot be used on a list field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length === 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_VALIDATION_PARAM",
        `@${attr.name} on "${context}" requires at least one value`,
        "error",
        attr.loc
      )
    );
    return;
  }

  for (let index = 0; index < attr.params.length; index += 1) {
    if (kindOf(attr, index) === "null") {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_VALIDATION_PARAM",
          `@${attr.name} on "${context}" cannot include null`,
          "error",
          attr.loc
        )
      );
    }
  }
}

function validateEquals(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} cannot be used on a list field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length === 0 || attr.params.length > 2) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts a value and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
  }

  const expected = expectedKind(field);
  if (kindOf(attr, 0) !== expected) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} value on "${context}" must be a ${expected}`,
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

function validateArraySize(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (!field.isArray) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a list field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  const name = normalizeName(attr.name);
  const expected = name === "nonempty" ? 0 : 1;
  if (attr.params.length < expected || attr.params.length > expected + 1) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts ${expected === 0 ? "no values" : "one number"}${expected === 0 ? "" : " and an optional message"}`,
        "error",
        attr.loc
      )
    );
    return;
  }

  if (expected === 1 && kindOf(attr, 0) !== "number") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} value on "${context}" must be a number`,
        "error",
        attr.loc
      )
    );
  } else if (expected === 1 && Number(attr.params[0]) < 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} value on "${context}" cannot be negative`,
        "error",
        attr.loc
      )
    );
  }

  if (
    attr.params[expected] !== undefined &&
    kindOf(attr, expected) !== "string"
  ) {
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

function validateDateNoArg(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray || !DATE_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a date, datetime, or timestamp field on "${context}"`,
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

function validateDateArg(
  context: string,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (field.isArray || !DATE_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} requires a date, datetime, or timestamp field on "${context}"`,
        "error",
        attr.loc
      )
    );
  }

  if (attr.params.length === 0 || attr.params.length > 2) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts a date and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
  }

  if (kindOf(attr, 0) !== "string") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} date on "${context}" must be a quoted string`,
        "error",
        attr.loc
      )
    );
  } else if (
    !isValidDateLiteral(
      /* v8 ignore next -- params.length >= 1 is enforced above @preserve */
      attr.params[0] ?? ""
    )
  ) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} date on "${context}" is not a valid date`,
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

function validateCrossField(
  context: string,
  field: Field,
  attr: Attribute,
  relations: Map<Field, unknown>,
  fields: Map<string, Field>,
  diagnostics: Diagnostic[]
): void {
  if (attr.params.length === 0 || attr.params.length > 2) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts a field name and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
  }

  const target = fields.get(attr.params[0]!);
  if (!target || relations.has(target)) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNKNOWN_COMPARISON_FIELD",
        `@${attr.name} on "${context}" references unknown field "${attr.params[0]}"`,
        "error",
        attr.loc
      )
    );
  }

  const name = normalizeName(attr.name);
  if (
    target &&
    (name === "afterfield" || name === "beforefield") &&
    (!DATE_TYPES.has(field.type.toLowerCase()) ||
      !DATE_TYPES.has(target.type.toLowerCase()))
  ) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_TARGET",
        `@${attr.name} on "${context}" requires date, datetime, or timestamp fields`,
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

function validateCompareField(
  context: string,
  field: Field,
  attr: Attribute,
  relations: Map<Field, unknown>,
  fields: Map<string, Field>,
  diagnostics: Diagnostic[]
): void {
  if (attr.params.length < 2 || attr.params.length > 3) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts a field name, an operator, and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
  }

  const target = fields.get(attr.params[0]!);
  if (!target || relations.has(target)) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNKNOWN_COMPARISON_FIELD",
        `@${attr.name} on "${context}" references unknown field "${attr.params[0]}"`,
        "error",
        attr.loc
      )
    );
  }

  /* v8 ignore next -- params.length >= 2 is enforced above @preserve */
  if (![">", ">=", "<", "<=", "=", "<>"].includes(attr.params[1] ?? "")) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} operator on "${context}" must be one of >, >=, <, <=, =, <>`,
        "error",
        attr.loc
      )
    );
  }
}

function isValidDateLiteral(value: string): boolean {
  if (Number.isNaN(Date.parse(value))) return false;

  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(value);
  if (!match) return true;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateRequiredIf(
  context: string,
  field: Field,
  attr: Attribute,
  relations: Map<Field, unknown>,
  fields: Map<string, Field>,
  diagnostics: Diagnostic[]
): void {
  if (attr.params.length < 2 || attr.params.length > 3) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" accepts a field, a value, and an optional message`,
        "error",
        attr.loc
      )
    );
    return;
  }

  const target = fields.get(attr.params[0]!);
  if (!target || relations.has(target)) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNKNOWN_COMPARISON_FIELD",
        `@${attr.name} on "${context}" references unknown field "${attr.params[0]}"`,
        "error",
        attr.loc
      )
    );
  }
}

function validateFieldSet(
  context: string,
  field: Field,
  attr: Attribute,
  relations: Map<Field, unknown>,
  fields: Map<string, Field>,
  diagnostics: Diagnostic[]
): void {
  if (attr.params.length < 2) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_VALIDATION_PARAM",
        `@${attr.name} on "${context}" requires at least two field names`,
        "error",
        attr.loc
      )
    );
    return;
  }

  for (const name of attr.params) {
    const target = fields.get(name);
    if (!target || relations.has(target)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.UNKNOWN_COMPARISON_FIELD",
          `@${attr.name} on "${context}" references unknown field "${name}"`,
          "error",
          attr.loc
        )
      );
    }
  }
}

function expectedKind(field: Field): string {
  const type = field.type.toLowerCase();
  if (NUMBER_TYPES.has(type)) return "number";
  if (type === "boolean" || type === "bool") return "boolean";
  return "string";
}
