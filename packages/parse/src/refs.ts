import { splitAttributeParams } from "./attribute";
import { analyzeRelations } from "./relations-analysis";
import type {
  Attribute,
  Entity,
  Field,
  Namespace,
  Ref,
  RefEndpoint,
  RefOperator,
  YetiError,
} from "./types";

interface ResolvedEndpoint {
  namespace: Namespace;
  entity: Entity;
  columns: Field[];
  raw: RefEndpoint;
}

interface RefOptions {
  onDelete?: string;
  onUpdate?: string;
  map?: string;
  name?: string;
}

/**
 * Expand top-level `ref` declarations into the same FK attributes and synthetic
 * join entities that field-level declarations use. The original refs stay on the
 * AST so the formatter can preserve them.
 */
export function expandRefs(ast: Namespace[]): {
  ast: Namespace[];
  errors: YetiError[];
} {
  const errors: YetiError[] = [];

  if (!ast.some((namespace) => (namespace.refs?.length ?? 0) > 0)) {
    return { ast, errors };
  }

  const namespaces = ast.map((namespace) => cloneNamespace(namespace));
  const byName = new Map(
    namespaces.map((namespace) => [namespace.name, namespace])
  );
  const entityIndex = new Map<string, Map<string, Entity>>();
  for (const namespace of namespaces) {
    const entities = new Map<string, Entity>();
    for (const entity of namespace.entities) {
      if (!entities.has(entity.name)) entities.set(entity.name, entity);
    }
    entityIndex.set(namespace.name, entities);
  }
  const fieldIndex = new WeakMap<Entity, Map<string, Field>>();
  const relations = new Map(
    namespaces.map((namespace) => [namespace.name, analyzeRelations(namespace)])
  );

  for (const namespace of namespaces) {
    const refNames = new Set<string>();

    for (const ref of namespace.refs ?? []) {
      if (ref.name) {
        const key = ref.name.toLowerCase();
        if (refNames.has(key)) {
          errors.push({
            message: `Ref "${ref.name}" is defined more than once in namespace "${namespace.name}"`,
            severity: "error",
            code: "VALIDATE.DUPLICATE_REF_NAME",
            loc: ref.loc,
          });
        }
        refNames.add(key);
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

      const left = resolveEndpoint(
        ref.left,
        namespace,
        byName,
        entityIndex,
        fieldIndex,
        relations,
        errors
      );
      const right = resolveEndpoint(
        ref.right,
        namespace,
        byName,
        entityIndex,
        fieldIndex,
        relations,
        errors
      );

      if (!left || !right) continue;

      if (ref.operator === "<>") {
        createManyToMany(namespace, left, right, ref, errors);
        continue;
      }

      const source = ref.operator === ">" ? left : right;
      const target = ref.operator === ">" ? right : left;
      const options = refOptions(ref);

      if (source.columns.length !== target.columns.length) {
        errors.push({
          message: `Ref "${ref.name ?? "unnamed"}" has ${source.columns.length} source columns but ${target.columns.length} target columns`,
          severity: "error",
          code: "VALIDATE.REF_COLUMN_COUNT_MISMATCH",
          loc: ref.loc,
        });
        continue;
      }

      for (let index = 0; index < source.columns.length; index += 1) {
        const sourceField = source.columns[index]!;
        const targetField = target.columns[index]!;
        if (normalizedType(sourceField) !== normalizedType(targetField)) {
          errors.push({
            message: `Ref "${ref.name ?? "unnamed"}" column "${sourceField.name}" (${sourceField.type}) does not match "${targetField.name}" (${targetField.type})`,
            severity: "warning",
            code: "VALIDATE.REF_TYPE_MISMATCH",
            loc: ref.loc,
          });
        }
      }

      if (source.columns.length === 1) {
        addSingleColumnRef(source, target, ref, options, errors);
      } else {
        addCompositeRef(source, target, ref, options, errors);
      }
    }
  }

  return { ast: namespaces, errors };
}

function cloneNamespace(namespace: Namespace): Namespace {
  return {
    ...namespace,
    entities: namespace.entities.map((entity) => ({
      ...entity,
      attributes: [...(entity.attributes ?? [])],
      bodyAttributes: [...(entity.bodyAttributes ?? [])],
      fields: entity.fields.map((field) => ({
        ...field,
        attributes: [...field.attributes],
      })),
    })),
  };
}

function isRefEndpoint(endpoint: unknown): endpoint is RefEndpoint {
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

function resolveEndpoint(
  endpoint: RefEndpoint,
  current: Namespace,
  namespaces: Map<string, Namespace>,
  entityIndex: Map<string, Map<string, Entity>>,
  fieldIndex: WeakMap<Entity, Map<string, Field>>,
  relations: Map<string, Map<Field, unknown>>,
  errors: YetiError[]
): ResolvedEndpoint | undefined {
  const namespace = endpoint.namespace
    ? namespaces.get(endpoint.namespace)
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

  const entity = entityIndex.get(namespace.name)?.get(endpoint.table);
  if (!entity) {
    errors.push({
      message: `Ref endpoint references unknown table "${endpoint.table}" in namespace "${namespace.name}"`,
      severity: "error",
      code: "VALIDATE.UNKNOWN_REF_TABLE",
      loc: endpoint.loc,
    });
    return undefined;
  }

  const relationFields = relations.get(namespace.name);
  const fields = fieldMapFor(entity, fieldIndex);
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

function refOptions(ref: Ref): RefOptions {
  const attr = ref.attributes?.[0];
  if (!attr) return {};

  const { options } = splitAttributeParams(attr);
  return {
    onDelete: options.ondelete,
    onUpdate: options.onupdate,
    map: options.map,
    name: options.name,
  };
}

function addSingleColumnRef(
  source: ResolvedEndpoint,
  target: ResolvedEndpoint,
  ref: Ref,
  options: RefOptions,
  errors: YetiError[]
): void {
  const field = source.columns[0]!;

  if (field.attributes.some((attr) => attr.name.toLowerCase() === "fk")) {
    errors.push({
      message: `Ref "${ref.name ?? "unnamed"}" duplicates the existing @fk on "${source.entity.name}.${field.name}"`,
      severity: "error",
      code: "VALIDATE.DUPLICATE_REF_FK",
      loc: ref.loc,
    });
    return;
  }

  field.attributes.push({
    name: "fk",
    params: [referenceFor(target), ...optionParams(options)],
  });

  if (ref.operator === "-" && !hasUnique(field)) {
    field.attributes.push({ name: "unique", params: [] });
  }
}

function addCompositeRef(
  source: ResolvedEndpoint,
  target: ResolvedEndpoint,
  ref: Ref,
  options: RefOptions,
  errors: YetiError[]
): void {
  const local = source.columns.map((field) => field.name);
  const params = [
    `(${local.join(", ")})`,
    referenceFor(target),
    ...optionParams(options),
  ];

  const duplicate = (source.entity.bodyAttributes ?? []).some((attr) => {
    if (attr.name.toLowerCase() !== "fk") return false;
    const tuple = attr.params.find((param) => param.trim().startsWith("("));
    return tuple === params[0];
  });

  if (duplicate) {
    errors.push({
      message: `Ref "${ref.name ?? "unnamed"}" duplicates an existing composite @fk on "${source.entity.name}"`,
      severity: "error",
      code: "VALIDATE.DUPLICATE_REF_FK",
      loc: ref.loc,
    });
    return;
  }

  source.entity.bodyAttributes = [
    ...(source.entity.bodyAttributes ?? []),
    { name: "fk", params },
  ];

  if (ref.operator === "-") {
    const hasCompositeUnique = (source.entity.attributes ?? []).some(
      (attr) =>
        attr.name.toLowerCase() === "unique" &&
        local.every((column) => attr.params.includes(column))
    );
    if (!hasCompositeUnique) {
      source.entity.attributes = [
        ...(source.entity.attributes ?? []),
        { name: "unique", params: local },
      ];
    }
  }
}

function createManyToMany(
  namespace: Namespace,
  left: ResolvedEndpoint,
  right: ResolvedEndpoint,
  ref: Ref,
  errors: YetiError[]
): void {
  const options = refOptions(ref);
  const tableName =
    options.map ?? [left.entity.name, right.entity.name].sort().join("_");

  if (namespace.entities.some((entity) => entity.name === tableName)) {
    errors.push({
      message: `Ref "${ref.name ?? "unnamed"}" join table "${tableName}" collides with an existing entity`,
      severity: "error",
      code: "VALIDATE.REF_JOIN_COLLISION",
      loc: ref.loc,
    });
    return;
  }

  const used = new Set<string>();
  const leftColumns = left.columns.map((field) => {
    const name = uniqueName(`${left.entity.name}_${field.name}`, used);
    used.add(name);
    return { name, field, endpoint: left };
  });
  const rightColumns = right.columns.map((field) => {
    const name = uniqueName(`${right.entity.name}_${field.name}`, used);
    used.add(name);
    return { name, field, endpoint: right };
  });

  const fields: Field[] = [...leftColumns, ...rightColumns].map(
    ({ name, field, endpoint }) => ({
      name,
      type: joinColumnType(field.type),
      typeArgs: field.typeArgs,
      nullability: "not_null",
      attributes: [
        {
          name: "fk",
          params: [
            referenceFor({
              namespace: endpoint.namespace,
              entity: endpoint.entity,
              columns: [field],
              raw: endpoint.raw,
            }),
            "onDelete: cascade",
          ],
        },
      ],
    })
  );

  namespace.entities.push({
    name: tableName,
    fields,
    attributes: [
      { name: "primary_key", params: fields.map((field) => field.name) },
      { name: "index", params: rightColumns.map((column) => column.name) },
    ],
    docComment: `Many-to-many join for ${left.entity.name} and ${right.entity.name}.`,
  });
}

function referenceFor(endpoint: ResolvedEndpoint): string {
  const qualified = endpoint.raw.namespace
    ? `${endpoint.raw.namespace}.${endpoint.entity.name}`
    : endpoint.entity.name;

  if (endpoint.columns.length === 1) {
    return `> ${qualified}.${endpoint.columns[0]!.name}`;
  }

  return `> ${qualified}.(${endpoint.columns
    .map((field) => field.name)
    .join(", ")})`;
}

function optionParams(options: RefOptions): string[] {
  const params: string[] = [];
  if (options.onDelete) params.push(`onDelete: ${options.onDelete}`);
  if (options.onUpdate) params.push(`onUpdate: ${options.onUpdate}`);
  if (options.map) params.push(`map: ${options.map}`);
  if (options.name) params.push(`name: ${options.name}`);
  return params;
}

function hasUnique(field: Field): boolean {
  return field.attributes.some((attr) => {
    const name = attr.name.toLowerCase();
    return name === "unique" || name === "pk";
  });
}

function normalizedType(field: Field): string {
  const type = field.type.toLowerCase();
  if (type === "serial") return "integer";
  if (type === "bigserial") return "bigint";
  if (type === "smallserial") return "smallint";
  return type;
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

function uniqueName(base: string, used: Set<string>): string {
  if (!used.has(base)) return base;

  let index = 2;
  let candidate = `${base}_${index}`;
  while (used.has(candidate)) {
    index += 1;
    candidate = `${base}_${index}`;
  }
  return candidate;
}
