import type { Attribute, Entity, Field, Namespace, YetiError } from "./types";
import { analyzeRelations } from "./relations-analysis";
import { getEntityAttributes } from "./relations";

interface JoinRelation {
  namespace: Namespace;
  source: Entity;
  target: Entity;
  sourceField: Field;
  targetField?: Field;
  map?: string;
  through?: string;
  name?: string;
}

/**
 * Expand implicit many-to-many relations into join entities for SQL generation
 * and diffing. The input AST is not mutated.
 */
export function expandManyToMany(ast: Namespace[]): {
  ast: Namespace[];
  errors: YetiError[];
} {
  const errors: YetiError[] = [];

  // Scalar arrays (PostgreSQL `text[]`) cannot be many-to-many, but they are
  // rare enough that a single cheap scan is worth avoiding the analysis.
  if (
    !ast.some((namespace) =>
      namespace.entities.some((entity) =>
        entity.fields.some((field) => field.isArray)
      )
    )
  ) {
    return { ast, errors };
  }

  const expanded = ast.map((namespace) => expandNamespace(namespace, errors));

  return { ast: expanded, errors };
}

function expandNamespace(namespace: Namespace, errors: YetiError[]): Namespace {
  const entities = new Map(
    namespace.entities.map((entity) => [entity.name, entity])
  );
  const resolvedRelations = analyzeRelations(namespace);
  const relations = new Map<string, JoinRelation>();

  for (const source of namespace.entities) {
    for (const field of source.fields) {
      const relation = resolvedRelations.get(field);
      if (!relation || relation.kind !== "manyToMany") continue;

      const target = entities.get(relation.target);
      if (!target) continue;

      const key = joinKey(source, target, relation.name);
      const existing = relations.get(key);

      if (existing) {
        existing.targetField = field;

        if (
          existing.map !== undefined &&
          relation.map !== undefined &&
          existing.map !== relation.map
        ) {
          errors.push({
            message: `Many-to-many relation "${relation.name ?? key}" uses conflicting @map names "${existing.map}" and "${relation.map}"`,
            severity: "error",
            code: "VALIDATE.M2M_CONFLICTING_MAP",
            loc: field.loc,
          });
        } else {
          existing.map ??= relation.map;
        }

        if (
          existing.through !== undefined &&
          relation.through !== undefined &&
          existing.through !== relation.through
        ) {
          errors.push({
            message: `Many-to-many relation "${relation.name ?? key}" uses conflicting through entities "${existing.through}" and "${relation.through}"`,
            severity: "error",
            code: "VALIDATE.M2M_CONFLICTING_THROUGH",
            loc: field.loc,
          });
        } else {
          existing.through ??= relation.through;
        }
      } else {
        relations.set(key, {
          namespace,
          source,
          target,
          sourceField: field,
          map: relation.map,
          through: relation.through,
          name: relation.name,
        });
      }
    }
  }

  const joins: Entity[] = [];
  const usedNames = new Set(namespace.entities.map((entity) => entity.name));

  for (const relation of relations.values()) {
    if (relation.through) continue;

    const sourceKey = primaryKeyField(relation.source, resolvedRelations);
    const targetKey = primaryKeyField(relation.target, resolvedRelations);

    if (!sourceKey || !targetKey) {
      errors.push({
        message: `Implicit many-to-many "${relation.name ?? joinKey(relation.source, relation.target, relation.name)}" needs a single-column primary key on both entities`,
        severity: "error",
        code: "VALIDATE.M2M_TARGET_KEY",
        loc: relation.sourceField.loc,
      });
      continue;
    }

    const tableName =
      relation.map ?? joinTableName(relation.source, relation.target);

    if (usedNames.has(tableName)) {
      errors.push({
        message: `Implicit many-to-many join table "${tableName}" collides with an existing entity`,
        severity: "error",
        code: "VALIDATE.M2M_TABLE_COLLISION",
        loc: relation.sourceField.loc,
      });
      continue;
    }

    usedNames.add(tableName);

    const self = relation.source.name === relation.target.name;
    const sourceColumn = self ? "source_id" : `${relation.source.name}_id`;
    const targetColumn = self ? "target_id" : `${relation.target.name}_id`;

    joins.push({
      name: tableName,
      fields: [
        foreignKeyColumn(sourceColumn, relation.source, sourceKey),
        foreignKeyColumn(targetColumn, relation.target, targetKey),
      ],
      attributes: [
        { name: "primary_key", params: [sourceColumn, targetColumn] },
        { name: "index", params: [targetColumn] },
      ],
      docComment: `Implicit many-to-many join for ${relation.source.name} and ${relation.target.name}.`,
    });
  }

  if (joins.length === 0) return namespace;

  return { ...namespace, entities: [...namespace.entities, ...joins] };
}

function joinKey(
  source: Entity,
  target: Entity,
  name: string | undefined
): string {
  return `${[source.name, target.name].sort().join("|")}|${name ?? ""}`;
}

function joinTableName(source: Entity, target: Entity): string {
  return [source.name, target.name].sort().join("_");
}

function primaryKeyField(
  entity: Entity,
  relations: Map<Field, unknown>
): Field | undefined {
  const field = entity.fields.find(
    (candidate) =>
      !relations.has(candidate) &&
      candidate.attributes.some((attr) => attr.name.toLowerCase() === "pk")
  );

  if (field) return field;

  const composite = getEntityAttributes(entity).find(
    (attr) => attr.name.toLowerCase() === "primary_key"
  );
  if (composite?.params.length !== 1) return undefined;

  return entity.fields.find(
    (candidate) =>
      candidate.name === composite.params[0] && !relations.has(candidate)
  );
}

function foreignKeyColumn(
  name: string,
  target: Entity,
  targetKey: Field
): Field {
  const attributes: Attribute[] = [
    {
      name: "fk",
      params: [`> ${target.name}.${targetKey.name}`, "onDelete: cascade"],
    },
  ];

  return {
    name,
    type: joinColumnType(targetKey.type),
    typeArgs: targetKey.typeArgs,
    nullability: "not_null",
    attributes,
  };
}

function joinColumnType(type: string): string {
  switch (type.toLowerCase()) {
    case "serial":
      return "integer";
    case "bigserial":
      return "bigint";
    case "smallserial":
      return "smallint";
    default:
      return type;
  }
}
