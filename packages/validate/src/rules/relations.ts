import type { Entity, Field, Namespace } from "@yeti-org/parse";
import {
  analyzeRelations,
  getEntityAttributes,
  type RelationInfo,
} from "@yeti-org/parse";
import {
  diagnostic,
  type Diagnostic,
  type RelationIndexByNamespace,
} from "../utils";

const COLUMN_ONLY_ATTRIBUTES = new Set([
  "pk",
  "unique",
  "index",
  "default",
  "fk",
  "check",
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

export function validateRelations(
  ast: Namespace[],
  relationIndex?: RelationIndexByNamespace
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const namespace of ast) {
    const entities = new Map(
      namespace.entities.map((entity) => [entity.name, entity])
    );
    const relations =
      /* v8 ignore next -- validate() always supplies the relation index @preserve */
      relationIndex?.get(namespace) ?? analyzeRelations(namespace);
    const fieldsByEntity = new Map<string, Map<string, Field>>();
    const relationFieldsByEntity = new Map<
      string,
      Array<[Field, RelationInfo]>
    >();

    for (const entity of namespace.entities) {
      const fields = new Map<string, Field>();
      const relationFields: Array<[Field, RelationInfo]> = [];
      for (const field of entity.fields) {
        fields.set(field.name, field);
        const relation = relations.get(field);
        if (relation) relationFields.push([field, relation]);
      }
      fieldsByEntity.set(entity.name, fields);
      relationFieldsByEntity.set(entity.name, relationFields);
    }

    for (const entity of namespace.entities) {
      const relationNames = new Map<string, Field>();

      for (const field of entity.fields) {
        const relation = relations.get(field);
        if (!relation) continue;

        validateRelationField(entity, field, relation, diagnostics);

        if (relation.name) {
          const key = relation.name.toLowerCase();
          const existing = relationNames.get(key);
          if (existing) {
            const existingRelation = relations.get(existing);
            const selfPair =
              relation.target === entity.name &&
              existingRelation?.target === entity.name;

            if (!selfPair) {
              diagnostics.push(
                diagnostic(
                  "VALIDATE.DUPLICATE_RELATION_NAME",
                  `Relation "${relation.name}" is used more than once on entity "${entity.name}"`,
                  "error",
                  field.loc
                )
              );
            }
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
          validateScalarRelation(
            entity,
            field,
            relation,
            target,
            relations,
            fieldsByEntity,
            relationFieldsByEntity,
            diagnostics
          );
        } else {
          validateManyToMany(
            entities,
            entity,
            field,
            relation,
            target,
            relationFieldsByEntity,
            diagnostics
          );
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

    if (name === "relation") continue;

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

  if (relation.kind === "manyToMany" && relation.through && relation.map) {
    diagnostics.push(
      diagnostic(
        "VALIDATE.CONFLICTING_M2M_TARGET",
        `Many-to-many relation "${entity.name}.${field.name}" cannot use both through: and map:`,
        "error",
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
  relations: Map<Field, RelationInfo>,
  fieldsByEntity: Map<string, Map<string, Field>>,
  relationFieldsByEntity: Map<string, Array<[Field, RelationInfo]>>,
  diagnostics: Diagnostic[]
): void {
  if (relation.from) {
    const source = fieldsByEntity.get(entity.name)?.get(relation.from);
    if (!source || relations.has(source)) {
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
    const referenced = fieldsByEntity
      .get(target.name)
      ?.get(relation.references);
    if (!referenced || relations.has(referenced)) {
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

  if (
    relation.name &&
    !hasPairedRelation(target, entity, relation, relationFieldsByEntity)
  ) {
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
  entities: Map<string, Entity>,
  entity: Entity,
  field: Field,
  relation: RelationInfo,
  target: Entity,
  relationFieldsByEntity: Map<string, Array<[Field, RelationInfo]>>,
  diagnostics: Diagnostic[]
): void {
  if (relation.through) {
    const through = entities.get(relation.through);

    if (!through) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.UNKNOWN_THROUGH_ENTITY",
          `Many-to-many relation "${entity.name}.${field.name}" references unknown through entity "${relation.through}"`,
          "error",
          field.loc
        )
      );
    } else {
      const foreignKeys =
        through.fields.filter((candidate) =>
          candidate.attributes.some((attr) => attr.name.toLowerCase() === "fk")
        ).length +
        getEntityAttributes(through).filter(
          (attr) => attr.name.toLowerCase() === "fk"
        ).length;

      if (foreignKeys < 2) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.INVALID_THROUGH_ENTITY",
            `Through entity "${through.name}" should define foreign keys to both sides of the relation`,
            "warning",
            through.loc
          )
        );
      }
    }
  }

  if (!hasPairedRelation(target, entity, relation, relationFieldsByEntity)) {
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
  relation: RelationInfo,
  relationFieldsByEntity: Map<string, Array<[Field, RelationInfo]>>
): boolean {
  const candidates = relationFieldsByEntity.get(target.name);
  /* v8 ignore next -- the target entity is already present in the namespace map @preserve */
  if (!candidates) return false;

  for (const [, paired] of candidates) {
    if (paired.target !== source.name) continue;

    if (relation.name) {
      return paired.name?.toLowerCase() === relation.name.toLowerCase();
    }

    return paired.kind === relation.kind;
  }

  return false;
}
