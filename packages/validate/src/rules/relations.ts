import type { Entity, Field, Namespace } from "@yeti/parse";
import { getRelation, isPersistedField, type RelationInfo } from "@yeti/parse";
import { diagnostic, type Diagnostic } from "../utils";

const COLUMN_ONLY_ATTRIBUTES = new Set([
  "pk",
  "unique",
  "index",
  "default",
  "fk",
  "not_null",
  "null",
  "length",
  "email",
  "url",
  "uuid",
  "regex",
  "startswith",
  "starts_with",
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
  "updatedat",
  "oncreate",
  "onupdate",
]);

export function validateRelations(ast: Namespace[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const entities = new Map(
      namespace.entities.map((entity) => [entity.name, entity])
    );

    for (const entity of namespace.entities) {
      const relationNames = new Map<string, Field>();

      for (const field of entity.fields) {
        const relation = getRelation(field);
        if (!relation) continue;

        validateRelationField(entity, field, relation, diagnostics);

        if (relation.name) {
          const key = relation.name.toLowerCase();
          if (relationNames.has(key)) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.DUPLICATE_RELATION_NAME",
                `Relation "${relation.name}" is used more than once on entity "${entity.name}"`,
                "error",
                field.loc
              )
            );
          }
          relationNames.set(key, field);
        }

        const target = entities.get(relation.target);

        if (!target) {
          diagnostics.push(
            diagnostic(
              "VALIDATE.UNKNOWN_RELATION_TARGET",
              `Relation "${entity.name}.${field.name}" targets unknown entity "${relation.target}"`,
              "error",
              field.loc
            )
          );
          continue;
        }

        if (relation.kind === "relation") {
          validateScalarRelation(entity, field, relation, target, diagnostics);
        } else {
          validateManyToMany(entity, field, relation, target, diagnostics);
        }
      }
    }
  }

  return diagnostics;
}

function validateRelationField(
  entity: Entity,
  field: Field,
  relation: RelationInfo,
  diagnostics: Diagnostic[]
): void {
  for (const attribute of field.attributes) {
    const name = attribute.name.toLowerCase().replace(/_/g, "");

    if (name === "relation" || name === "manytomany") continue;

    if (COLUMN_ONLY_ATTRIBUTES.has(name)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.RELATION_FIELD_ATTRIBUTE",
          `Relation field "${entity.name}.${field.name}" cannot use @${attribute.name}`,
          "error",
          attribute.loc
        )
      );
    }
  }

  if (relation.kind === "manyToMany" && !relation.isArray) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.MANY_TO_MANY_NOT_ARRAY",
        `Many-to-many relation "${entity.name}.${field.name}" should use an array type`,
        "warning",
        field.loc
      )
    );
  }
}

function validateScalarRelation(
  entity: Entity,
  field: Field,
  relation: RelationInfo,
  target: Entity,
  diagnostics: Diagnostic[]
): void {
  if (relation.from) {
    const source = entity.fields.find(
      (candidate) =>
        candidate.name === relation.from && isPersistedField(candidate)
    );
    if (!source) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.UNKNOWN_RELATION_SOURCE_FIELD",
          `Relation "${entity.name}.${field.name}" references unknown source field "${relation.from}"`,
          "error",
          field.loc
        )
      );
    }
  }

  if (relation.references) {
    const referenced = target.fields.find(
      (candidate) =>
        candidate.name === relation.references && isPersistedField(candidate)
    );
    if (!referenced) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.UNKNOWN_RELATION_TARGET_FIELD",
          `Relation "${entity.name}.${field.name}" references unknown target field "${target.name}.${relation.references}"`,
          "error",
          field.loc
        )
      );
    }
  }

  if (relation.name && !hasPairedRelation(target, entity, relation)) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNPAIRED_RELATION",
        `Relation "${relation.name}" on "${entity.name}.${field.name}" has no back-relation on "${target.name}"`,
        "warning",
        field.loc
      )
    );
  }
}

function validateManyToMany(
  entity: Entity,
  field: Field,
  relation: RelationInfo,
  target: Entity,
  diagnostics: Diagnostic[]
): void {
  if (!hasPairedRelation(target, entity, relation)) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.UNPAIRED_RELATION",
        `Many-to-many relation "${entity.name}.${field.name}" has no matching relation on "${target.name}"`,
        "warning",
        field.loc
      )
    );
  }
}

function hasPairedRelation(
  target: Entity,
  source: Entity,
  relation: RelationInfo
): boolean {
  return target.fields.some((candidate) => {
    const paired = getRelation(candidate);
    if (!paired) return false;
    if (paired.target !== source.name) return false;

    if (relation.name) {
      return paired.name?.toLowerCase() === relation.name.toLowerCase();
    }

    return paired.kind === relation.kind;
  });
}
