import type {
  Attribute,
  Entity,
  Enum,
  Field,
  Namespace,
  RelationshipProperty,
  TypeDeclaration,
} from "@yeti-org/parse";
import { resolveRelationships } from "@yeti-org/parse";
import { applyValidation } from "./validation";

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

const NUMBER_TYPES = new Set([
  ...INTEGER_TYPES,
  "float",
  "float4",
  "float8",
  "real",
  "double",
  "decimal",
  "numeric",
  "money",
]);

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

const BOOLEAN_TYPES = new Set(["boolean", "bool"]);
const JSON_TYPES = new Set(["json", "jsonb"]);
const BINARY_TYPES = new Set(["bytea", "blob"]);

export interface TypeNames {
  entities: Map<string, string>;
  enums: Map<string, string>;
  types: Map<string, string>;
  views: Map<string, string>;
  enumDefs: Map<string, Enum>;
  typeDefs: Map<string, TypeDeclaration>;
}

export function pascalCase(value: string): string {
  const parts = value.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  const result = parts
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

  if (!result) return "Anonymous";
  return /^[0-9]/.test(result) ? `_${result}` : result;
}

export function attrParam(
  attributes: Attribute[] | undefined,
  name: string
): string | undefined {
  const attr = attributes?.find(
    (candidate) => candidate.name.toLowerCase() === name
  );
  return attr?.params?.[0];
}

export function hasAttr(field: Field, name: string): boolean {
  return field.attributes.some((attr) => attr.name.toLowerCase() === name);
}

export function isPrimaryKey(entity: Entity, field: Field): boolean {
  if (hasAttr(field, "pk")) return true;

  const composite = entity.attributes?.find(
    (attr) => attr.name.toLowerCase() === "primary_key"
  );
  return Boolean(composite?.params.includes(field.name));
}

export function isNotNull(entity: Entity, field: Field): boolean {
  if (field.nullability === "not_null") return true;
  return isPrimaryKey(entity, field);
}

export function propertyName(name: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

export function buildTypeNames(ast: Namespace[], prefix: boolean): TypeNames {
  const entities = new Map<string, string>();
  const enums = new Map<string, string>();
  const types = new Map<string, string>();
  const views = new Map<string, string>();
  const enumDefs = new Map<string, Enum>();
  const typeDefs = new Map<string, TypeDeclaration>();

  for (const namespace of ast) {
    const namespacePrefix = prefix ? pascalCase(namespace.name) : "";

    for (const entity of namespace.entities) {
      entities.set(
        `${namespace.name}.${entity.name}`,
        `${namespacePrefix}${pascalCase(entity.name)}`
      );
    }

    for (const enumDef of namespace.enums) {
      enums.set(
        `${namespace.name}.${enumDef.name}`,
        `${namespacePrefix}${pascalCase(enumDef.name)}`
      );
      enumDefs.set(
        `${namespace.name}\u0000${enumDef.name.toLowerCase()}`,
        enumDef
      );
    }

    for (const type of namespace.types ?? []) {
      types.set(
        `${namespace.name}.${type.name}`,
        `${namespacePrefix}${pascalCase(type.name)}`
      );
      typeDefs.set(`${namespace.name}\u0000${type.name.toLowerCase()}`, type);
    }

    for (const view of namespace.views ?? []) {
      views.set(
        `${namespace.name}.${view.name}`,
        `${namespacePrefix}${pascalCase(view.name)}`
      );
    }
  }

  return { entities, enums, types, views, enumDefs, typeDefs };
}

/* v8 ignore next @preserve -- legacy helper; generators resolve enums through TypeNames */
export function findEnum(namespace: Namespace, type: string): Enum | undefined {
  return namespace.enums.find(
    (enumDef) => enumDef.name.toLowerCase() === type.toLowerCase()
  );
}

/* v8 ignore next @preserve -- legacy helper; generators resolve types through TypeNames */
export function findTypeDeclaration(
  namespace: Namespace,
  name: string
): TypeDeclaration | undefined {
  return (namespace.types ?? []).find(
    (type) => type.name.toLowerCase() === name.toLowerCase()
  );
}

/* v8 ignore next @preserve -- legacy helper; generators resolve names through TypeNames */
export function typeName(
  namespace: Namespace,
  type: string,
  names: TypeNames
): string | undefined {
  const declaration = findTypeDeclaration(namespace, type);
  if (!declaration) return undefined;

  return (
    names.types.get(`${namespace.name}.${declaration.name}`) ??
    pascalCase(declaration.name)
  );
}

export function tsBaseType(
  field: Field,
  namespace: Namespace,
  names: TypeNames
): string {
  const normalized = field.type.toLowerCase();
  const typeKey = `${namespace.name}\u0000${normalized}`;
  const enumDef = names.enumDefs.get(typeKey);
  const declaration = names.typeDefs.get(typeKey);
  const declared = declaration
    ? (/* v8 ignore next -- buildTypeNames indexes every declaration @preserve */ names.types.get(
        `${namespace.name}.${declaration.name}`
      ) ?? pascalCase(declaration.name))
    : undefined;

  let base: string;
  if (declared) {
    base = declared;
  } else if (enumDef) {
    base =
      /* v8 ignore next -- buildTypeNames indexes every enum @preserve */
      names.enums.get(`${namespace.name}.${enumDef.name}`) ??
      pascalCase(enumDef.name);
  } else if (NUMBER_TYPES.has(normalized)) {
    base = "number";
  } else if (STRING_TYPES.has(normalized)) {
    base = "string";
  } else if (BOOLEAN_TYPES.has(normalized)) {
    base = "boolean";
  } else if (JSON_TYPES.has(normalized)) {
    base = "unknown";
  } else if (BINARY_TYPES.has(normalized)) {
    base = "Uint8Array";
  } else {
    base = "unknown";
  }

  return field.isArray ? `${base}[]` : base;
}

export function tsFieldType(
  entity: Entity,
  field: Field,
  namespace: Namespace,
  names: TypeNames
): string {
  const base = tsBaseType(field, namespace, names);

  if (base === "unknown" && !field.isArray) return "unknown";
  return isNotNull(entity, field) ? base : `${base} | null`;
}

export function zodBaseType(
  field: Field,
  namespace: Namespace,
  names: TypeNames
): string {
  const normalized = field.type.toLowerCase();
  const typeKey = `${namespace.name}\u0000${normalized}`;
  const enumDef = names.enumDefs.get(typeKey);
  const declaration = names.typeDefs.get(typeKey);
  const declared = declaration
    ? (/* v8 ignore next -- buildTypeNames indexes every declaration @preserve */ names.types.get(
        `${namespace.name}.${declaration.name}`
      ) ?? pascalCase(declaration.name))
    : undefined;

  let base: string;
  if (declared) {
    base = declared;
  } else if (enumDef) {
    base =
      /* v8 ignore next -- buildTypeNames indexes every enum @preserve */
      names.enums.get(`${namespace.name}.${enumDef.name}`) ??
      pascalCase(enumDef.name);
  } else if (INTEGER_TYPES.has(normalized)) {
    base = "z.number().int()";
  } else if (NUMBER_TYPES.has(normalized)) {
    base = "z.number()";
  } else if (STRING_TYPES.has(normalized)) {
    base = "z.string()";
  } else if (BOOLEAN_TYPES.has(normalized)) {
    base = "z.boolean()";
  } else if (JSON_TYPES.has(normalized)) {
    base = "z.unknown()";
  } else if (BINARY_TYPES.has(normalized)) {
    base = "z.instanceof(Uint8Array)";
  } else {
    base = "z.unknown()";
  }

  return field.isArray ? `z.array(${base})` : base;
}

export function zodFieldType(
  entity: Entity,
  field: Field,
  namespace: Namespace,
  names: TypeNames
): string {
  const base = applyValidation(field, zodBaseType(field, namespace, names));
  return isNotNull(entity, field) ? base : `${base}.nullable()`;
}

export function escapeComment(value: string): string {
  return value.replace(/\*\//g, "* /");
}

export function lifecycleNote(field: Field): string | undefined {
  const names = field.attributes.map((attr) =>
    attr.name.toLowerCase().replace(/_/g, "")
  );

  if (names.includes("updatedat")) {
    return "Application-managed update timestamp.";
  }
  if (names.includes("oncreate")) {
    return "Set by the application on create.";
  }
  if (names.includes("onupdate")) {
    return "Set by the application on update.";
  }

  const defaultValue = field.attributes.find(
    (attr) => attr.name.toLowerCase() === "default"
  )?.params?.[0];

  return defaultValue && /^(cuid|nanoid|ulid)\s*\(/i.test(defaultValue)
    ? "Generated by the application."
    : undefined;
}

export function renderJsDoc(text: string): string[] {
  const lines = text.split("\n");

  if (lines.length === 1) {
    return [`/** ${escapeComment(lines[0]!)} */`];
  }

  return ["/**", ...lines.map((line) => ` * ${escapeComment(line)}`), " */"];
}

/**
 * Ref-origin relationship properties grouped by their owning entity. Legacy
 * entity-typed relation fields are handled by the generators' existing loop.
 */
export function refPropertiesByEntity(
  ast: Namespace[]
): Map<string, RelationshipProperty[]> {
  const properties = new Map<string, RelationshipProperty[]>();

  for (const relationship of resolveRelationships(ast).relationships) {
    if (relationship.origin !== "ref") continue;

    for (const property of relationship.properties) {
      const key = `${property.namespace}\u0000${property.entity}`;
      const list = properties.get(key);
      if (list) list.push(property);
      else properties.set(key, [property]);
    }
  }

  return properties;
}
