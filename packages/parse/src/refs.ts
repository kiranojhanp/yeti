import { splitAttributeParams } from "./attribute";
import { getEntityAttributes } from "./relations";
import { resolveRelationships } from "./relationships";
import type { ResolvedRefEndpoint } from "./ref-endpoints";
import { isLogicalOperator } from "./ref-operators";
import type {
  Entity,
  Field,
  Namespace,
  Ref,
  RefOperator,
  YetiError,
} from "./types";

interface RefOptions {
  onDelete?: string;
  onUpdate?: string;
  map?: string;
  name?: string;
  through?: string;
}

export { isLogicalOperator } from "./ref-operators";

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
  const propertyCodes = new Set([
    "VALIDATE.RELATION_PROPERTY_COLLISION",
    "VALIDATE.RELATION_NAME_REQUIRED",
    "VALIDATE.INVALID_RELATION_PROPERTY_NAME",
    "VALIDATE.SELF_REF_INVERSE_MISSING",
  ]);

  for (const namespace of namespaces) {
    const refNames = new Set<string>();

    for (const ref of namespace.refs ?? []) {
      if (isLogicalOperator(ref.operator) || !ref.name) continue;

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
  }

  const resolved = resolveRelationships(namespaces);

  for (const error of resolved.errors) {
    /* v8 ignore start -- every resolver diagnostic carries a code */
    if (!propertyCodes.has(error.code ?? "")) errors.push(error);
    /* v8 ignore stop */
  }

  for (const relationship of resolved.relationships) {
    if (relationship.origin !== "ref" || relationship.logical) {
      continue;
    }

    const ref = relationship.ref;
    const left = relationship.left;
    const right = relationship.right;
    /* v8 ignore start -- ref-origin edges always carry ref and endpoints */
    if (!ref || !left || !right) continue;
    /* v8 ignore stop */

    if (ref.operator === "<>") {
      createManyToMany(left.namespace, left, right, ref, errors);
      continue;
    }

    if (relationship.through) continue;

    const source = ref.operator === ">" ? left : right;
    const target = ref.operator === ">" ? right : left;

    /* v8 ignore start -- resolveRelationships rejects count mismatches first */
    if (source.columns.length !== target.columns.length) continue;
    /* v8 ignore stop */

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

    const options = refOptions(ref);

    if (source.columns.length === 1) {
      addSingleColumnRef(source, target, ref, options, errors);
    } else {
      addCompositeRef(source, target, ref, options, errors);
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

function refOptions(ref: Ref): RefOptions {
  const attr = ref.attributes?.[0];
  if (!attr) return {};

  const { options } = splitAttributeParams(attr);
  return {
    onDelete: options.ondelete,
    onUpdate: options.onupdate,
    map: options.map,
    name: options.name,
    through: options.through,
  };
}

function addSingleColumnRef(
  source: ResolvedRefEndpoint,
  target: ResolvedRefEndpoint,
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

  if (ref.operator === "-" && !hasUnique(field, source.entity)) {
    field.attributes.push({ name: "unique", params: [] });
  }
}

function addCompositeRef(
  source: ResolvedRefEndpoint,
  target: ResolvedRefEndpoint,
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

  /* v8 ignore start -- parsed entities always define bodyAttributes */
  const duplicate = (source.entity.bodyAttributes ?? []).some((attr) => {
  /* v8 ignore stop */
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
    /* v8 ignore start -- parsed entities always define bodyAttributes */
    ...(source.entity.bodyAttributes ?? []),
    /* v8 ignore stop */
    { name: "fk", params },
  ];

  if (ref.operator === "-") {
    const target = [...local].sort();
    const hasCompositeUnique = [
      /* v8 ignore start -- parsed entities always define attributes */
      ...(source.entity.attributes ?? []),
      /* v8 ignore stop */
      /* v8 ignore start -- parsed entities always define bodyAttributes */
      ...(source.entity.bodyAttributes ?? []),
      /* v8 ignore stop */
    ].some((attr) => {
      const name = attr.name.toLowerCase();
      if (name !== "unique" && name !== "primary_key") return false;

      const { positional } = splitAttributeParams(attr);
      if (positional.length !== target.length) return false;

      return [...positional]
        .sort()
        .every((column, index) => column === target[index]);
    });
    if (!hasCompositeUnique) {
      source.entity.attributes = [
        /* v8 ignore start -- parsed entities always define attributes */
        ...(source.entity.attributes ?? []),
        /* v8 ignore stop */
        { name: "unique", params: local },
      ];
    }
  }
}

function createManyToMany(
  namespace: Namespace,
  left: ResolvedRefEndpoint,
  right: ResolvedRefEndpoint,
  ref: Ref,
  errors: YetiError[]
): void {
  const options = refOptions(ref);

  if (options.through) {
    const through = namespace.entities.find(
      (entity) => entity.name === options.through
    );
    if (!through) {
      errors.push({
        message: `Ref "${ref.name ?? "unnamed"}" references unknown through entity "${options.through}"`,
        severity: "error",
        code: "VALIDATE.UNKNOWN_THROUGH_ENTITY",
        loc: ref.loc,
      });
    }
    return;
  }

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

function referenceFor(endpoint: ResolvedRefEndpoint): string {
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

function hasUnique(field: Field, entity: Entity): boolean {
  if (
    field.attributes.some((attr) => {
      const name = attr.name.toLowerCase();
      return name === "unique" || name === "pk";
    })
  ) {
    return true;
  }

  return getEntityAttributes(entity).some((attr) => {
    const name = attr.name.toLowerCase();
    if (name !== "unique" && name !== "primary_key") return false;

    const { positional } = splitAttributeParams(attr);
    return positional.length === 1 && positional[0] === field.name;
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
