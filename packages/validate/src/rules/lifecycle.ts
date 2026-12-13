import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";
import { analyzeRelations } from "@yeti-org/parse";
import {
  diagnostic,
  type Diagnostic,
  type RelationIndexByNamespace,
} from "../utils";

const TEMPORAL_TYPES = new Set([
  "timestamp",
  "datetime",
  "timestamptz",
  "date",
  "time",
]);

const INTEGER_TYPES = new Set([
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
]);

const APPLICATION_DEFAULTS = new Set(["cuid", "nanoid", "ulid"]);

function normalizeAttribute(name: string): string {
  return name.toLowerCase().replace(/_/g, "");
}

export function validateLifecycle(
  ast: Namespace[],
  relationIndex?: RelationIndexByNamespace
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const relations =
      /* v8 ignore next -- validate() always supplies the relation index @preserve */
      relationIndex?.get(namespace) ?? analyzeRelations(namespace);
    for (const entity of namespace.entities) {
      validateEntityLifecycle(entity, relations, diagnostics);
    }
  }

  return diagnostics;
}

function validateEntityLifecycle(
  entity: Entity,
  relations: Map<Field, unknown>,
  diagnostics: Diagnostic[]
): void {
  let updatedAtCount = 0;
  let onCreateCount = 0;
  let onUpdateCount = 0;

  for (const field of entity.fields) {
    if (relations.has(field)) continue;

    for (const attr of field.attributes) {
      const name = normalizeAttribute(attr.name);

      if (name === "updatedat") {
        updatedAtCount += 1;
        validateUpdatedAt(entity, field, attr, diagnostics);
      } else if (name === "oncreate") {
        onCreateCount += 1;
        validateOnWrite(entity, field, attr, diagnostics);
      } else if (name === "onupdate") {
        onUpdateCount += 1;
        validateOnWrite(entity, field, attr, diagnostics);
      } else if (name === "default") {
        validateDefault(field, attr, diagnostics);
      }
    }
  }

  if (updatedAtCount > 1) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.DUPLICATE_LIFECYCLE_ATTRIBUTE",
        `Entity "${entity.name}" has more than one @updated_at field`,
        "error",
        entity.loc
      )
    );
  }
  if (onCreateCount > 1) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.DUPLICATE_LIFECYCLE_ATTRIBUTE",
        `Entity "${entity.name}" has more than one @on_create field`,
        "error",
        entity.loc
      )
    );
  }
  if (onUpdateCount > 1) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.DUPLICATE_LIFECYCLE_ATTRIBUTE",
        `Entity "${entity.name}" has more than one @on_update field`,
        "error",
        entity.loc
      )
    );
  }
}

function validateUpdatedAt(
  entity: Entity,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (attr.params.length > 0) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS",
        `@${attr.name} does not accept parameters`,
        "warning",
        attr.loc
      )
    );
  }

  if (field.isArray) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_LIFECYCLE_FIELD",
        `@${attr.name} cannot be used on the list field "${entity.name}.${field.name}"`,
        "error",
        attr.loc
      )
    );
  }

  if (!TEMPORAL_TYPES.has(field.type.toLowerCase())) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_LIFECYCLE_TYPE",
        `@${attr.name} requires a timestamp, datetime, date, or time field, not "${field.type}"`,
        "error",
        attr.loc
      )
    );
  }
}

function validateOnWrite(
  entity: Entity,
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  if (attr.params.length !== 1) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_LIFECYCLE_VALUE",
        `@${attr.name} on "${entity.name}.${field.name}" requires one expression`,
        "error",
        attr.loc
      )
    );
  }

  if (field.isArray) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.INVALID_LIFECYCLE_FIELD",
        `@${attr.name} cannot be used on the list field "${entity.name}.${field.name}"`,
        "error",
        attr.loc
      )
    );
  }
}

function validateDefault(
  field: Field,
  attr: Attribute,
  diagnostics: Diagnostic[]
): void {
  const value = attr.params[0] ?? "";
  const match = value.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
  if (!match) return;

  const name = match[1].toLowerCase();

  if (APPLICATION_DEFAULTS.has(name)) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.APPLICATION_DEFAULT",
        `@default(${value}) is application-generated; no SQL default will be emitted`,
        "warning",
        attr.loc
      )
    );
    return;
  }

  if (name === "env") {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNSUPPORTED_DEFAULT",
        `@default(env(...)) is not supported; env() is for datasource configuration`,
        "error",
        attr.loc
      )
    );
    return;
  }

  if (name === "autoincrement") {
    if (!INTEGER_TYPES.has(field.type.toLowerCase())) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_DEFAULT",
          `@default(autoincrement()) requires an integer field, not "${field.type}"`,
          "error",
          attr.loc
        )
      );
    }
    return;
  }

  if (
    name === "dbgenerated" &&
    !value
      .replace(/^dbgenerated\(/i, "")
      .replace(/\)$/, "")
      .trim()
  ) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MISSING_DEFAULT",
        `@default(dbgenerated(...)) requires a SQL expression`,
        "error",
        attr.loc
      )
    );
  }
}
