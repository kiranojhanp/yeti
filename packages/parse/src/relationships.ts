import { splitAttributeParams } from "./attribute";
import {
  buildRefIndex,
  isRefEndpoint,
  resolveRefEndpoint,
  type ResolvedRefEndpoint,
} from "./ref-endpoints";
import { isLogicalOperator } from "./ref-operators";
import { analyzeRelations } from "./relations-analysis";
import type { RelationInfo } from "./relations";
import type {
  Field,
  Location,
  Namespace,
  Ref,
  RefOperator,
  YetiError,
} from "./types";

export type RelationshipOrigin = "ref" | "relation-field";

export interface RelationshipEndpoint {
  namespace: string;
  entity: string;
  columns: string[];
}

export interface RelationshipProperty {
  /** Namespace and entity that owns the property. */
  namespace: string;
  entity: string;
  /** Property name in generated TypeScript/Zod. */
  name: string;
  targetNamespace: string;
  targetEntity: string;
  array: boolean;
  origin: RelationshipOrigin;
  /** JSDoc carried from the declaration. */
  docComment?: string;
}

export interface Relationship {
  /** The foreign-key side for refs; the owning side for legacy relations. */
  source: RelationshipEndpoint;
  /** The referenced side. */
  target: RelationshipEndpoint;
  properties: RelationshipProperty[];
  origin: RelationshipOrigin;
  /** Logical ref name (`ref PostAuthor`). */
  name?: string;
  onDelete?: string;
  onUpdate?: string;
  map?: string;
  through?: string;
  /** True for a logical ref with no database foreign key. */
  logical?: boolean;
  /** Ref operator for ref-origin edges. */
  operator?: RefOperator;
  /** Original ref declaration. */
  ref?: Ref;
  /** Resolved endpoints for DDL projection. */
  left?: ResolvedRefEndpoint;
  right?: ResolvedRefEndpoint;
  /** Legacy field this relationship came from. */
  field?: Field;
  /** Legacy relation metadata. */
  relation?: RelationInfo;
  loc?: Location;
}

interface RefOptions {
  as?: string;
  inverse?: string;
  onDelete?: string;
  onUpdate?: string;
  map?: string;
  through?: string;
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Resolve top-level refs and entity-typed relation fields into one canonical
 * relationship list. The AST is never cloned or mutated.
 */
export function resolveRelationships(ast: Namespace[]): {
  relationships: Relationship[];
  errors: YetiError[];
} {
  const errors: YetiError[] = [];
  const relationships: Relationship[] = [];
  const used = new Map<string, Set<string>>();

  for (const namespace of ast) {
    for (const entity of namespace.entities) {
      used.set(
        entityKey(namespace.name, entity.name),
        new Set(entity.fields.map((field) => field.name))
      );
    }
  }

  addFieldRelationships(ast, relationships);

  const index = buildRefIndex(ast);

  for (const namespace of ast) {
    for (const ref of namespace.refs ?? []) {
      if (isLogicalOperator(ref.operator)) {
        const leftEntity = namespace.entities.find(
          (entity) => entity.name === ref.left.table
        );
        const rightEntity = namespace.entities.find(
          (entity) => entity.name === ref.right.table
        );
        const options = refOptions(ref);
        const label = refLabel(ref);

        if (!leftEntity || ref.left.columns.length !== 1) {
          errors.push({
            message: `Logical ref "${label}" must start from an entity and property`,
            severity: "error",
            code: "VALIDATE.INCOMPLETE_REF",
            loc: ref.loc,
          });
          continue;
        }

        if (!rightEntity) {
          errors.push({
            message: `Logical ref "${label}" targets unknown entity "${ref.right.table}"`,
            severity: "error",
            code: "VALIDATE.UNKNOWN_REF_TABLE",
            loc: ref.loc,
          });
          continue;
        }

        const propertyName = options.as ?? ref.left.columns[0]!;
        const forward = addProperty({
          owner: {
            namespace: namespace.name,
            entity: leftEntity.name,
          },
          target: {
            namespace: namespace.name,
            entity: rightEntity.name,
          },
          name: propertyName,
          array: ref.operator === "~<",
          origin: "ref",
          label,
          loc: ref.loc,
          docComment: ref.docComment,
          used,
          errors,
        });

        const inverse = options.inverse
          ? addProperty({
              owner: {
                namespace: namespace.name,
                entity: rightEntity.name,
              },
              target: {
                namespace: namespace.name,
                entity: leftEntity.name,
              },
              name: options.inverse,
              array: ref.operator === "~>",
              origin: "ref",
              label,
              loc: ref.loc,
              docComment: ref.docComment,
              used,
              errors,
            })
          : undefined;

        const properties = [forward, inverse].filter(
          (property): property is RelationshipProperty => Boolean(property)
        );

        if (properties.length > 0) {
          relationships.push({
            source: {
              namespace: namespace.name,
              entity: leftEntity.name,
              columns: [],
            },
            target: {
              namespace: namespace.name,
              entity: rightEntity.name,
              columns: [],
            },
            properties,
            origin: "ref",
            name: ref.name,
            logical: true,
            loc: ref.loc,
          });
        }
        continue;
      }

      if (!isRefEndpoint(ref.left) || !isRefEndpoint(ref.right)) {
        errors.push({
          message: `Ref "${ref.name ?? "unnamed"}" is incomplete`,
          severity: "error",
          code: "VALIDATE.INCOMPLETE_REF",
          loc: ref.loc,
        });
        continue;
      }

      const left = resolveRefEndpoint(ref.left, namespace, index, errors);
      const right = resolveRefEndpoint(ref.right, namespace, index, errors);
      if (!left || !right) continue;

      const options = refOptions(ref);
      const label = refLabel(ref);

      if (ref.operator === "<>") {
        const selfReference = sameEntity(left, right);
        const forward = addProperty({
          owner: { namespace: left.namespace.name, entity: left.entity.name },
          target: {
            namespace: right.namespace.name,
            entity: right.entity.name,
          },
          name: options.as ?? right.entity.name,
          array: true,
          origin: "ref",
          docComment: ref.docComment,
          label,
          loc: ref.loc,
          used,
          errors,
        });

        let inverse: RelationshipProperty | undefined;
        if (!selfReference || options.inverse) {
          inverse = addProperty({
            owner: {
              namespace: right.namespace.name,
              entity: right.entity.name,
            },
            target: {
              namespace: left.namespace.name,
              entity: left.entity.name,
            },
            name: options.inverse ?? left.entity.name,
            array: true,
            origin: "ref",
            docComment: ref.docComment,
            label,
            loc: ref.loc,
            used,
            errors,
          });
        } else {
          errors.push({
            message: `Ref "${label}" is a self-reference; add inverse: to emit a back-relation`,
            severity: "warning",
            code: "VALIDATE.SELF_REF_INVERSE_MISSING",
            loc: ref.loc,
          });
        }

        const properties = [forward, inverse].filter(
          (property): property is RelationshipProperty => Boolean(property)
        );
        relationships.push({
          source: endpointOf(left),
          target: endpointOf(right),
          properties,
          origin: "ref",
          name: ref.name,
          onDelete: options.onDelete,
          onUpdate: options.onUpdate,
          map: options.map,
          through: options.through,
          operator: ref.operator,
          ref,
          left,
          right,
          loc: ref.loc,
        });
        continue;
      }

      const source = ref.operator === ">" ? left : right;
      const target = ref.operator === ">" ? right : left;

      if (source.columns.length !== target.columns.length) {
        errors.push({
          message: `Ref "${ref.name ?? "unnamed"}" has ${source.columns.length} source columns but ${target.columns.length} target columns`,
          severity: "error",
          code: "VALIDATE.REF_COLUMN_COUNT_MISMATCH",
          loc: ref.loc,
        });
        continue;
      }

      const forwardName = inferForwardName(
        source.columns,
        target.entity.name,
        options.as
      );
      const inverseName = inferInverseName(
        source,
        target,
        ref.operator,
        options.inverse,
        sameEntity(source, target)
      );

      if (forwardName === undefined) {
        errors.push({
          message: `Ref "${label}" cannot infer a property name on "${source.namespace.name}.${source.entity.name}"; add as:`,
          severity: "error",
          code: "VALIDATE.RELATION_NAME_REQUIRED",
          loc: ref.loc,
        });
      }

      if (options.inverse === undefined && sameEntity(source, target)) {
        errors.push({
          message: `Ref "${label}" is a self-reference; add inverse: to emit a back-relation`,
          severity: "warning",
          code: "VALIDATE.SELF_REF_INVERSE_MISSING",
          loc: ref.loc,
        });
      }

      const forward = forwardName
        ? addProperty({
            owner: {
              namespace: source.namespace.name,
              entity: source.entity.name,
            },
            target: {
              namespace: target.namespace.name,
              entity: target.entity.name,
            },
            name: forwardName,
            array: false,
            origin: "ref",
            docComment: ref.docComment,
            label,
            loc: ref.loc,
            used,
            errors,
          })
        : undefined;

      const inverse = inverseName
        ? addProperty({
            owner: {
              namespace: target.namespace.name,
              entity: target.entity.name,
            },
            target: {
              namespace: source.namespace.name,
              entity: source.entity.name,
            },
            name: inverseName,
            array: ref.operator !== "-",
            origin: "ref",
            docComment: ref.docComment,
            label,
            loc: ref.loc,
            used,
            errors,
          })
        : undefined;

      const properties = [forward, inverse].filter(
        (property): property is RelationshipProperty => Boolean(property)
      );

      relationships.push({
        source: endpointOf(source),
        target: endpointOf(target),
        properties,
        origin: "ref",
        name: ref.name,
        onDelete: options.onDelete,
        onUpdate: options.onUpdate,
        map: options.map,
        through: options.through,
        operator: ref.operator,
        ref,
        left,
        right,
        loc: ref.loc,
      });
    }
  }

  return { relationships, errors };
}

function addFieldRelationships(
  ast: Namespace[],
  relationships: Relationship[]
): void {
  for (const namespace of ast) {
    const relations = analyzeRelations(namespace);

    for (const entity of namespace.entities) {
      for (const field of entity.fields) {
        const relation = relations.get(field);
        if (!relation) continue;

        relationships.push({
          source: {
            namespace: namespace.name,
            entity: entity.name,
            columns: relation.from ? [relation.from] : [],
          },
          target: {
            namespace: namespace.name,
            entity: relation.target,
            columns: relation.references ? [relation.references] : [],
          },
          properties: [
            {
              namespace: namespace.name,
              entity: entity.name,
              name: field.name,
              targetNamespace: namespace.name,
              targetEntity: relation.target,
              array: Boolean(field.isArray),
              origin: "relation-field",
              docComment: field.docComment,
            },
          ],
          origin: "relation-field",
          name: relation.name,
          onDelete: relation.onDelete,
          onUpdate: relation.onUpdate,
          map: relation.map,
          field,
          relation,
          loc: field.loc,
        });
      }
    }
  }
}

function addProperty(input: {
  owner: { namespace: string; entity: string };
  target: { namespace: string; entity: string };
  name: string;
  array: boolean;
  origin: RelationshipOrigin;
  label: string;
  loc?: Location;
  docComment?: string;
  used: Map<string, Set<string>>;
  errors: YetiError[];
}): RelationshipProperty | undefined {
  if (!IDENTIFIER.test(input.name)) {
    input.errors.push({
      message: `Ref "${input.label}" uses an invalid relationship property name "${input.name}"`,
      severity: "error",
      code: "VALIDATE.INVALID_RELATION_PROPERTY_NAME",
      loc: input.loc,
    });
    return undefined;
  }

  const key = entityKey(input.owner.namespace, input.owner.entity);
  let names = input.used.get(key);
  /* v8 ignore start -- every entity is seeded into the used map up front */
  if (!names) {
    names = new Set();
    input.used.set(key, names);
  }
  /* v8 ignore stop */

  if (names.has(input.name)) {
    input.errors.push({
      message: `Ref "${input.label}" cannot use property "${input.name}" on "${input.owner.namespace}.${input.owner.entity}"; it is already used. Add or change as:/inverse:`,
      severity: "error",
      code: "VALIDATE.RELATION_PROPERTY_COLLISION",
      loc: input.loc,
    });
    return undefined;
  }

  names.add(input.name);

  return {
    namespace: input.owner.namespace,
    entity: input.owner.entity,
    name: input.name,
    targetNamespace: input.target.namespace,
    targetEntity: input.target.entity,
    array: input.array,
    origin: input.origin,
    docComment: input.docComment,
  };
}

function inferForwardName(
  columns: Field[],
  targetEntity: string,
  explicit?: string
): string | undefined {
  if (explicit) return explicit;

  if (columns.length === 1) {
    const column = columns[0]!.name;
    if (column.toLowerCase() !== "id") {
      const stripped = column.replace(/_id$/, "");
      if (stripped.length > 0) return stripped;
    }
  }

  const name = singularize(targetEntity);
  return name.length > 0 ? name : undefined;
}

function inferInverseName(
  source: { entity: { name: string } },
  target: { entity: { name: string } },
  operator: Ref["operator"],
  explicit?: string,
  selfReference = false
): string | undefined {
  if (explicit) return explicit;
  if (selfReference) return undefined;
  return operator === "-"
    ? singularize(source.entity.name)
    : source.entity.name;
}

function singularize(name: string): string {
  if (/ies$/i.test(name)) return `${name.slice(0, -3)}y`;
  if (/(ses|xes|zes|ches|shes)$/i.test(name)) return name.slice(0, -2);
  if (/s$/i.test(name) && !/ss$/i.test(name)) return name.slice(0, -1);
  return name;
}

function sameEntity(
  left: { namespace: Namespace; entity: { name: string } },
  right: { namespace: Namespace; entity: { name: string } }
): boolean {
  return (
    left.namespace.name === right.namespace.name &&
    left.entity.name.toLowerCase() === right.entity.name.toLowerCase()
  );
}

function endpointOf(endpoint: {
  namespace: Namespace;
  entity: { name: string };
  columns: Field[];
}): RelationshipEndpoint {
  return {
    namespace: endpoint.namespace.name,
    entity: endpoint.entity.name,
    columns: endpoint.columns.map((column) => column.name),
  };
}

function refOptions(ref: Ref): RefOptions {
  const attr = ref.attributes?.[0];
  if (!attr) return {};

  const { options } = splitAttributeParams(attr);
  return {
    as: options.as,
    inverse: options.inverse,
    onDelete: options.ondelete,
    onUpdate: options.onupdate,
    map: options.map,
    through: options.through,
  };
}

function refLabel(ref: Ref): string {
  if (ref.name) return ref.name;
  return `${ref.left.table}.${ref.left.columns.join(",")} ${ref.operator} ${ref.right.table}.${ref.right.columns.join(",")}`;
}

function entityKey(namespace: string, entity: string): string {
  return `${namespace}\u0000${entity.toLowerCase()}`;
}
