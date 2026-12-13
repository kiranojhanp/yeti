import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import {
  analyzeRelations,
  getEntityAttributes,
  INDEX_OPTION_NAMES,
  parseIndexColumns,
  splitAttributeParams,
} from "@yeti-org/parse";
import {
  diagnostic,
  KNOWN_ATTRIBUTES,
  type Diagnostic,
  type RelationIndexByNamespace,
} from "../utils";

const FIELD_ONLY = new Set([
  "pk",
  "default",
  "not_null",
  "null",
  "updated_at",
  "updatedat",
  "on_create",
  "oncreate",
  "on_update",
  "onupdate",
  "relation",
  "length",
  "email",
  "url",
  "uuid",
  "regex",
  "startsWith",
  "startswith",
  "starts_with",
  "endsWith",
  "endswith",
  "ends_with",
  "contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "trim",
  "lower",
  "upper",
  "date",
  "time",
  "datetime",
  "phone",
  "min",
  "max",
  "between",
  "positive",
  "negative",
  "nonnegative",
  "nonpositive",
  "int",
  "multipleof",
  "multiple_of",
  "in",
  "notin",
  "not_in",
  "notblank",
  "not_blank",
  "nowhitespace",
  "no_whitespace",
  "equals",
  "minitems",
  "min_items",
  "maxitems",
  "max_items",
  "nonempty",
  "non_empty",
  "past",
  "future",
  "pastorpresent",
  "past_or_present",
  "futureorpresent",
  "future_or_present",
  "beforedate",
  "before_date",
  "afterdate",
  "after_date",
  "slug",
  "hostname",
  "ipv4",
  "ipv6",
  "json",
  "base64",
  "hex",
  "semver",
  "lowercase",
  "uppercase",
  "equalsfield",
  "equals_field",
  "comparefield",
  "compare_field",
  "afterfield",
  "after_field",
  "beforefield",
  "before_field",
  "requiredif",
  "required_if",
  "exactlyoneof",
  "exactly_one_of",
  "atleastoneof",
  "at_least_one_of",
]);
const ENTITY_ONLY = new Set(["primary_key"]);
const CONSTRAINT_OPTIONS = new Set(["name", "map"]);
const FK_OPTIONS = new Set(["name", "map", "ondelete", "onupdate"]);
const RELATION_OPTIONS = new Set([
  "from",
  "references",
  "name",
  "map",
  "through",
  "ondelete",
  "onupdate",
]);
const INDEX_OPTIONS = new Set([
  "name",
  "map",
  "type",
  "sort",
  "length",
  "clustered",
  "where",
  "fulltext",
  "language",
  "expression",
]);
const INDEX_TYPES = new Set(["btree", "hash", "gin", "gist", "spgist", "brin"]);
const SORT_ORDERS = new Set(["asc", "desc"]);

export function validateAttributes(
  ast: Namespace[],
  relationIndex?: RelationIndexByNamespace
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const ns of ast) {
    /* v8 ignore next -- validate() always supplies the relation index @preserve */
    const relations = relationIndex?.get(ns) ?? analyzeRelations(ns);

    for (const entity of ns.entities) {
      const fields = new Map(entity.fields.map((field) => [field.name, field]));
      validateEntityAttributes(entity, relations, diagnostics, fields);
      for (const field of entity.fields) {
        validateFieldAttributes(entity, field, diagnostics, fields);
      }
    }

    for (const enumDef of ns.enums) {
      for (const member of enumDef.members ?? []) {
        /* v8 ignore next -- EnumMember.attributes is required by the AST type @preserve */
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

    for (const view of ns.views ?? []) {
      for (const attr of view.attributes ?? []) {
        const name = attr.name.toLowerCase();

        if (name !== "map" && name !== "note") {
          diagnostics.push(
            diagnostic(
              "VALIDATE.INVALID_VIEW_ATTRIBUTE",
              `@${attr.name} is not valid on view "${view.name}"`,
              "warning",
              attr.loc
            )
          );
          continue;
        }

        if (!attr.params[0]) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.MISSING_ATTRIBUTE_VALUE",
              `@${name} on view "${view.name}" requires a value`,
              "error",
              attr.loc
            )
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
  relations: Map<Field, unknown>,
  diagnostics: Diagnostic[],
  fields: Map<string, Field>
): void {
  for (const attr of getEntityAttributes(entity)) {
    const name = attr.name.toLowerCase();

    if (!KNOWN_ATTRIBUTES.has(name)) {
      if (name.startsWith("db.")) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.NATIVE_TYPE_ON_ENTITY",
            `@${attr.name} is a native column type and is ignored on an entity`,
            "warning",
            attr.loc
          )
        );
        continue;
      }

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

    if (name === "primary_key" || name === "unique") {
      const { positional } = splitAttributeParams(attr);
      validateColumnList(
        entity,
        attr,
        name,
        positional,
        relations,
        diagnostics,
        fields
      );
      validateConstraintOptions(
        attr,
        CONSTRAINT_OPTIONS,
        `entity "${entity.name}"`,
        diagnostics
      );
    }

    if (name === "index") {
      validateIndexColumns(entity, attr, relations, diagnostics, fields);
      validateConstraintOptions(
        attr,
        INDEX_OPTIONS,
        `entity "${entity.name}"`,
        diagnostics,
        indexModifierKeys(entity, attr, fields)
      );
    }

    if (name === "check") {
      const { positional } = splitAttributeParams(attr);
      if (!positional[0]) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.MISSING_CHECK_EXPRESSION",
            `@check on "${entity.name}" requires an expression`,
            "error",
            attr.loc
          )
        );
      }
      validateConstraintOptions(
        attr,
        CONSTRAINT_OPTIONS,
        `entity "${entity.name}"`,
        diagnostics
      );
    }

    if (name === "fk") {
      const { positional } = splitAttributeParams(attr);
      if (!positional.some((param) => param.trim().startsWith(">"))) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.MISSING_FK_REFERENCE",
            `@fk on "${entity.name}" requires a reference`,
            "error",
            attr.loc
          )
        );
      }
      validateConstraintOptions(
        attr,
        FK_OPTIONS,
        `entity "${entity.name}"`,
        diagnostics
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
  diagnostics: Diagnostic[],
  fields: Map<string, Field>
): void {
  for (const attr of field.attributes) {
    const name = attr.name.toLowerCase();

    if (!KNOWN_ATTRIBUTES.has(name)) {
      if (name.startsWith("db.")) {
        if (field.type.toLowerCase() === "serial") {
          diagnostics.push(
            diagnostic(
              "VALIDATE.NATIVE_TYPE_OVERRIDES_SERIAL",
              `@${attr.name} on "${entity.name}.${field.name}" overrides serial identity; use bigserial or smallserial instead`,
              "warning",
              attr.loc
            )
          );
        }
        continue;
      }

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
      const { positional } = splitAttributeParams(attr);
      const reference = positional.find((param) =>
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
      validateConstraintOptions(
        attr,
        FK_OPTIONS,
        `field "${entity.name}.${field.name}"`,
        diagnostics
      );
    }

    if (name === "check") {
      const { positional } = splitAttributeParams(attr);
      if (!positional[0]) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.MISSING_CHECK_EXPRESSION",
            `@check on "${entity.name}.${field.name}" requires an expression`,
            "error",
            attr.loc
          )
        );
      }
      validateConstraintOptions(
        attr,
        CONSTRAINT_OPTIONS,
        `field "${entity.name}.${field.name}"`,
        diagnostics
      );
    }

    if (name === "relation") {
      validateConstraintOptions(
        attr,
        RELATION_OPTIONS,
        `field "${entity.name}.${field.name}"`,
        diagnostics
      );
    }

    if (name === "pk" || name === "unique") {
      const { positional } = splitAttributeParams(attr);
      if (positional.length > 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
            `@${name} does not accept columns on a field`,
            "warning",
            attr.loc
          )
        );
      }
      validateConstraintOptions(
        attr,
        CONSTRAINT_OPTIONS,
        `field "${entity.name}.${field.name}"`,
        diagnostics
      );
    }

    if (name === "index") {
      const { positional } = splitAttributeParams(attr);
      if (positional.length > 0) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
            `@${name} does not accept columns on a field`,
            "warning",
            attr.loc
          )
        );
      }
      validateConstraintOptions(
        attr,
        INDEX_OPTIONS,
        `field "${entity.name}.${field.name}"`,
        diagnostics,
        indexModifierKeys(entity, attr, fields)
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

function validateConstraintOptions(
  attr: Attribute,
  allowed: Set<string>,
  context: string,
  diagnostics: Diagnostic[],
  ignoredKeys?: Set<string>
): void {
  const { options } = splitAttributeParams(attr);

  if (options.name && options.map) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.CONFLICTING_CONSTRAINT_NAME",
        `@${attr.name} on ${context} cannot use both name: and map:`,
        "error",
        attr.loc
      )
    );
  }

  for (const [key, value] of Object.entries(options)) {
    if (ignoredKeys?.has(key)) continue;

    if (!allowed.has(key)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_ATTRIBUTE_OPTION",
          `@${attr.name} on ${context} does not accept option "${key}"`,
          "warning",
          attr.loc
        )
      );
      continue;
    }

    if ((key === "name" || key === "map") && !value) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.MISSING_ATTRIBUTE_VALUE",
          `@${attr.name} on ${context} requires a value for "${key}"`,
          "error",
          attr.loc
        )
      );
    }

    if (key === "type" && !INDEX_TYPES.has(value.toLowerCase())) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_INDEX_OPTION",
          `@${attr.name} on ${context} has unknown index type "${value}"`,
          "error",
          attr.loc
        )
      );
    }

    if (key === "sort" && !SORT_ORDERS.has(value.toLowerCase())) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_INDEX_OPTION",
          `@${attr.name} on ${context} has invalid sort "${value}"`,
          "error",
          attr.loc
        )
      );
    }

    if (key === "length" && !/^[1-9]\d*$/.test(value)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_INDEX_OPTION",
          `@${attr.name} on ${context} requires a positive integer length`,
          "error",
          attr.loc
        )
      );
    }

    if (key === "clustered" && value !== "true" && value !== "false") {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_INDEX_OPTION",
          `@${attr.name} on ${context} requires clustered: true or false`,
          "error",
          attr.loc
        )
      );
    }

    if (key === "fulltext" && value !== "true" && value !== "false") {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_INDEX_OPTION",
          `@${attr.name} on ${context} requires fulltext: true or false`,
          "error",
          attr.loc
        )
      );
    }

    if (
      (key === "where" || key === "language" || key === "expression") &&
      !value
    ) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.MISSING_ATTRIBUTE_VALUE",
          `@${attr.name} on ${context} requires a value for "${key}"`,
          "error",
          attr.loc
        )
      );
    }
  }
}

function indexModifierKeys(
  entity: Entity,
  attr: Attribute,
  fields: Map<string, Field>
): Set<string> {
  return new Set(
    parseIndexColumns(attr)
      .filter((column) => !column.expression && fields.has(column.name))
      .map((column) => column.name.toLowerCase())
  );
}

function validateIndexColumns(
  entity: Entity,
  attr: Attribute,
  relations: Map<Field, unknown>,
  diagnostics: Diagnostic[],
  fields: Map<string, Field>
): void {
  const columns = parseIndexColumns(attr);

  if (columns.length === 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_COLUMNS",
        `@${attr.name} on "${entity.name}" requires at least one column`,
        "error",
        attr.loc
      )
    );
    return;
  }

  for (const column of columns) {
    if (column.expression) {
      if (!column.name.trim()) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.MISSING_ATTRIBUTE_VALUE",
            `@${attr.name} on "${entity.name}" requires a non-empty expression`,
            "error",
            attr.loc
          )
        );
      }
      continue;
    }

    const field = fields.get(column.name);

    if (!field) {
      // A `column: sort` modifier on an unknown name is reported as an
      // unknown option by validateConstraintOptions instead.
      if (column.viaOption) continue;

      diagnostics.push(
        diagnostic(
          "VALIDATE.UNKNOWN_COLUMN",
          `@${attr.name} on "${entity.name}" references unknown column "${column.name}"`,
          "error",
          attr.loc
        )
      );
      continue;
    }

    if (relations.has(field)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.RELATION_COLUMN",
          `@${attr.name} on "${entity.name}" references relation field "${column.name}"; use the foreign-key column instead`,
          "error",
          attr.loc
        )
      );
    }
  }

  attr.params.forEach((param, index) => {
    const kind = attr.paramKinds?.[index];
    const match = param.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/);
    const isOption = kind === "keyValue" || (kind === undefined && !!match);
    if (!isOption || !match) return;

    if (INDEX_OPTION_NAMES.has(match[1].toLowerCase())) return;

    if (!SORT_ORDERS.has(match[2].trim().toLowerCase())) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_INDEX_OPTION",
          `@${attr.name} on "${entity.name}" has invalid sort "${match[2].trim()}"`,
          "error",
          attr.loc
        )
      );
    }
  });
}

function validateColumnList(
  entity: Entity,
  attr: Attribute,
  name: string,
  columns: string[],
  relations: Map<Field, unknown>,
  diagnostics: Diagnostic[],
  fields: Map<string, Field>
): void {
  if (columns.length === 0) {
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

  for (const column of columns) {
    const field = fields.get(column);

    if (!field) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.UNKNOWN_COLUMN",
          `@${name} on "${entity.name}" references unknown column "${column}"`,
          "error",
          attr.loc
        )
      );
      continue;
    }

    if (relations.has(field)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.RELATION_COLUMN",
          `@${name} on "${entity.name}" references relation field "${column}"; use the foreign-key column instead`,
          "error",
          attr.loc
        )
      );
    }
  }
}
