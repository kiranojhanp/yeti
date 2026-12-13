import type {
  Entity,
  Field,
  Location,
  Namespace,
  Partial,
  PartialRef,
  YetiError,
} from "./types";

/**
 * Expand `partial` declarations into every entity (and partial) that includes
 * them with `~name`. The input AST keeps its `includes` arrays so the formatter
 * can preserve the source form, while generators and validators consume the
 * expanded AST.
 *
 * Returns a new AST. Diagnostics cover unknown partials and include cycles;
 * duplicate fields after expansion are reported by `@yeti-org/validate`.
 */
export function expandPartials(ast: Namespace[]): {
  ast: Namespace[];
  errors: YetiError[];
} {
  const errors: YetiError[] = [];
  const expanded = ast.map((namespace) => expandNamespace(namespace, errors));

  return { ast: expanded, errors };
}

function expandNamespace(namespace: Namespace, errors: YetiError[]): Namespace {
  const partials = namespace.partials ?? [];

  if (partials.length === 0 && !namespace.entities.some(hasIncludes)) {
    return namespace;
  }

  const byName = new Map<string, Partial>();
  for (const partial of partials) {
    if (byName.has(partial.name)) {
      errors.push({
        message: `Partial "${partial.name}" is defined more than once in namespace "${namespace.name}"`,
        severity: "error",
        code: "VALIDATE.DUPLICATE_PARTIAL",
        loc: partial.loc,
      });
      continue;
    }
    byName.set(partial.name, partial);
  }

  const cache = new Map<string, Field[]>();

  const resolve = (ref: PartialRef, stack: string[]): Field[] => {
    const partial = byName.get(ref.name);

    if (!partial) {
      errors.push({
        message: `Unknown partial "${ref.name}" in namespace "${namespace.name}"`,
        severity: "error",
        code: "VALIDATE.UNKNOWN_PARTIAL",
        loc: ref.loc,
      });
      return [];
    }

    if (stack.includes(ref.name)) {
      errors.push({
        message: `Partial "${ref.name}" includes itself (${[...stack, ref.name].join(" -> ")})`,
        severity: "error",
        code: "VALIDATE.PARTIAL_CYCLE",
        loc: ref.loc ?? partial.loc,
      });
      return [];
    }

    const cached = cache.get(ref.name);
    if (cached) return cached;

    const fields = mergeInSourceOrder(
      partial.fields,
      partial.includes ?? [],
      (include) => resolve(include, [...stack, ref.name])
    );

    cache.set(ref.name, fields);
    return fields;
  };

  // Resolve every partial up front so cycles are reported even when the
  // partial is never included by an entity.
  for (const partial of partials) {
    resolve({ name: partial.name, loc: partial.loc }, []);
  }

  const entities = namespace.entities.map((entity) => {
    if (!hasIncludes(entity)) return entity;

    const fields = mergeInSourceOrder(
      entity.fields,
      /* v8 ignore start -- hasIncludes guarantees includes is present */
      entity.includes ?? [],
      /* v8 ignore stop */
      (include) => resolve(include, [])
    );

    return { ...entity, fields };
  });

  return { ...namespace, entities };
}

type SourcePiece =
  | { kind: "field"; field: Field; loc?: Location }
  | { kind: "include"; include: PartialRef; loc?: Location };

/**
 * Merge written fields and includes in source order so expanded columns keep
 * the position the author chose for `~name`.
 */
function mergeInSourceOrder(
  fields: Field[],
  includes: PartialRef[],
  resolve: (include: PartialRef) => Field[]
): Field[] {
  const pieces: SourcePiece[] = [
    ...fields.map((field) => ({
      kind: "field" as const,
      field,
      loc: field.loc,
    })),
    ...includes.map((include) => ({
      kind: "include" as const,
      include,
      loc: include.loc,
    })),
  ];

  if (pieces.length > 0 && pieces.every((piece) => piece.loc !== undefined)) {
    pieces.sort(
      (a, b) =>
        a.loc!.startLine - b.loc!.startLine ||
        a.loc!.startColumn - b.loc!.startColumn
    );
  } else {
    // Programmatically built ASTs may not have locations. Keep the natural
    // order: written fields first, then includes.
    pieces.sort(
      (a, b) => (a.kind === "field" ? 0 : 1) - (b.kind === "field" ? 0 : 1)
    );
  }

  const merged: Field[] = [];
  for (const piece of pieces) {
    if (piece.kind === "field") {
      merged.push(piece.field);
    } else {
      merged.push(...resolve(piece.include));
    }
  }

  return merged;
}

function hasIncludes(value: Entity): boolean {
  return Boolean(value.includes && value.includes.length > 0);
}
