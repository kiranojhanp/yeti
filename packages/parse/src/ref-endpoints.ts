import { analyzeRelations } from "./relations-analysis";
import type {
  Entity,
  Field,
  Namespace,
  RefEndpoint,
  YetiError,
} from "./types";

export interface RefIndex {
  namespaces: Map<string, Namespace>;
  entities: Map<string, Map<string, Entity>>;
  fields: WeakMap<Entity, Map<string, Field>>;
  relations: Map<string, Map<Field, unknown>>;
}

export interface ResolvedRefEndpoint {
  namespace: Namespace;
  entity: Entity;
  columns: Field[];
  raw: RefEndpoint;
}

/**
 * Build the namespace, entity, field, and relation indexes used to resolve a
 * ref endpoint. The input AST is not mutated.
 */
export function buildRefIndex(ast: Namespace[]): RefIndex {
  const namespaces = new Map(
    ast.map((namespace) => [namespace.name, namespace])
  );
  const entities = new Map<string, Map<string, Entity>>();
  for (const namespace of ast) {
    const entityIndex = new Map<string, Entity>();
    for (const entity of namespace.entities) {
      if (!entityIndex.has(entity.name)) entityIndex.set(entity.name, entity);
    }
    entities.set(namespace.name, entityIndex);
  }

  return {
    namespaces,
    entities,
    fields: new WeakMap<Entity, Map<string, Field>>(),
    relations: new Map(
      ast.map((namespace) => [
        namespace.name,
        analyzeRelations(namespace),
      ])
    ),
  };
}

export function isRefEndpoint(endpoint: unknown): endpoint is RefEndpoint {
  if (!endpoint || typeof endpoint !== "object") return false;
  const candidate = endpoint as Partial<RefEndpoint>;
  return (
    typeof candidate.table === "string" &&
    candidate.table.length > 0 &&
    Array.isArray(candidate.columns) &&
    candidate.columns.length > 0 &&
    candidate.columns.every(
      (column) => typeof column === "string" && column.length > 0
    )
  );
}

/**
 * Resolve a ref endpoint to its namespace, entity, and fields. Relation fields
 * are not valid foreign-key columns.
 */
export function resolveRefEndpoint(
  endpoint: RefEndpoint,
  current: Namespace,
  index: RefIndex,
  errors: YetiError[]
): ResolvedRefEndpoint | undefined {
  const namespace = endpoint.namespace
    ? index.namespaces.get(endpoint.namespace)
    : current;

  if (!namespace) {
    errors.push({
      message: `Ref endpoint references unknown namespace "${endpoint.namespace}"`,
      severity: "error",
      code: "VALIDATE.UNKNOWN_REF_NAMESPACE",
      loc: endpoint.loc,
    });
    return undefined;
  }

  const entity = index.entities.get(namespace.name)?.get(endpoint.table);
  if (!entity) {
    errors.push({
      message: `Ref endpoint references unknown table "${endpoint.table}" in namespace "${namespace.name}"`,
      severity: "error",
      code: "VALIDATE.UNKNOWN_REF_TABLE",
      loc: endpoint.loc,
    });
    return undefined;
  }

  const relationFields = index.relations.get(namespace.name);
  const fields = fieldMapFor(entity, index.fields);
  const columns: Field[] = [];

  for (const column of endpoint.columns) {
    const field = fields.get(column);
    if (!field || relationFields?.has(field)) {
      errors.push({
        message: `Ref endpoint references unknown column "${endpoint.table}.${column}"`,
        severity: "error",
        code: "VALIDATE.UNKNOWN_REF_COLUMN",
        loc: endpoint.loc,
      });
      return undefined;
    }
    columns.push(field);
  }

  return { namespace, entity, columns, raw: endpoint };
}

function fieldMapFor(
  entity: Entity,
  cache: WeakMap<Entity, Map<string, Field>>
): Map<string, Field> {
  let fields = cache.get(entity);
  if (!fields) {
    fields = new Map(entity.fields.map((field) => [field.name, field]));
    cache.set(entity, fields);
  }
  return fields;
}
