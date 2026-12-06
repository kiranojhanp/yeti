import type {
  CompositeType,
  Field,
  Namespace,
  TypeAlias,
  TypeDeclaration,
  YetiError,
} from "./types";

interface ResolvedType {
  type: string;
  typeArgs?: string[];
  isArray?: boolean;
}

/**
 * Inline simple `type name = ...` aliases into entity and composite fields so
 * SQL generators always see a concrete database type. Composite types are kept
 * as named types because they are emitted as `CREATE TYPE`.
 *
 * Returns a new AST and diagnostics for alias cycles.
 */
export function resolveTypeAliases(ast: Namespace[]): {
  ast: Namespace[];
  errors: YetiError[];
} {
  const errors: YetiError[] = [];

  const expanded = ast.map((namespace) => {
    const aliases = collectAliases(namespace);
    if (aliases.size === 0) return namespace;

    const cache = new Map<string, ResolvedType>();

    const resolve = (
      name: string,
      stack: string[],
      loc?: TypeAlias["loc"]
    ): ResolvedType => {
      const key = name.toLowerCase();
      const alias = aliases.get(key);

      if (!alias) return { type: name };

      const cached = cache.get(key);
      if (cached) return cached;

      if (stack.includes(key)) {
        errors.push({
          message: `Type alias "${alias.name}" includes itself (${[
            ...stack,
            key,
          ].join(" -> ")})`,
          severity: "error",
          code: "VALIDATE.TYPE_ALIAS_CYCLE",
          loc: loc ?? alias.loc,
        });
        return { type: name };
      }

      const target = resolve(alias.type, [...stack, key], alias.loc);
      const resolved: ResolvedType = {
        type: target.type,
        typeArgs: alias.typeArgs ?? target.typeArgs,
        isArray: alias.isArray || target.isArray ? true : undefined,
      };

      cache.set(key, resolved);
      return resolved;
    };

    // Resolve every alias up front so cycles are reported even when unused.
    for (const alias of aliases.values()) {
      resolve(alias.name, [], alias.loc);
    }

    const resolveField = (field: Field): Field => {
      const alias = aliases.get(field.type.toLowerCase());
      if (!alias) return field;

      const resolved = resolve(field.type, [], field.loc);
      return {
        ...field,
        type: resolved.type,
        typeArgs: resolved.typeArgs,
        isArray: field.isArray || resolved.isArray,
      };
    };

    const entities = namespace.entities.map((entity) => ({
      ...entity,
      fields: entity.fields.map(resolveField),
    }));

    const views = namespace.views?.map((view) => ({
      ...view,
      fields: view.fields.map(resolveField),
    }));

    const types = namespace.types?.map((type): TypeDeclaration => {
      if (type.kind === "alias") return type;

      const composite: CompositeType = {
        ...type,
        fields: type.fields.map(resolveField),
      };
      return composite;
    });

    return { ...namespace, entities, types, views };
  });

  return { ast: expanded, errors };
}

export function collectAliases(namespace: Namespace): Map<string, TypeAlias> {
  const aliases = new Map<string, TypeAlias>();

  for (const type of namespace.types ?? []) {
    if (type.kind === "alias") {
      aliases.set(type.name.toLowerCase(), type);
    }
  }

  return aliases;
}

export function collectCompositeTypes(
  namespace: Namespace
): Map<string, CompositeType> {
  const composites = new Map<string, CompositeType>();

  for (const type of namespace.types ?? []) {
    if (type.kind === "composite") {
      composites.set(type.name.toLowerCase(), type);
    }
  }

  return composites;
}
