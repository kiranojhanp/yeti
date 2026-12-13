import type { Field, Namespace, RelationInfo } from "@yeti-org/parse";
import {
  expandManyToMany,
  expandPartials,
  expandRefs,
  resolveRelationships,
  resolveTypeAliases,
} from "@yeti-org/parse";
import { validateAttributes } from "./rules/attributes";
import { validateDeprecations } from "./rules/deprecations";
import { validateDuplicates } from "./rules/duplicates";
import { validateKeys } from "./rules/keys";
import { validateLifecycle } from "./rules/lifecycle";
import { validateReferences } from "./rules/references";
import { validateRelations } from "./rules/relations";
import { validateTypeDeclarations } from "./rules/type-declarations";
import { validateTypes } from "./rules/types";
import { validateValidationAttributes } from "./rules/validation-attributes";
import { validateViews } from "./rules/views";
import type { Diagnostic } from "./utils";
import type { RelationIndexByNamespace } from "./utils";

export interface ValidateOptions {
  knownTypes?: Iterable<string>;
  /** Emit deprecation warnings for legacy relationship syntax. */
  deprecations?: boolean;
}

export function validate(
  ast: Namespace[],
  options: ValidateOptions = {}
): Diagnostic[] {
  const withPartials = expandPartials(ast);
  const resolved = resolveRelationships(withPartials.ast);
  const withRefs = expandRefs(withPartials.ast);
  const withManyToMany = expandManyToMany(withRefs.ast);
  const expanded = resolveTypeAliases(withManyToMany.ast);
  const expandedResolved = resolveRelationships(expanded.ast);
  const relationIndex: RelationIndexByNamespace = new Map(
    expanded.ast.map((namespace) => [namespace, new Map<Field, RelationInfo>()])
  );

  for (const relationship of expandedResolved.relationships) {
    if (!relationship.field || !relationship.relation) continue;
    const namespace = expanded.ast.find(
      (candidate) => candidate.name === relationship.source.namespace
    );
    /* v8 ignore else -- relationships always resolve to a namespace in the expanded AST @preserve */
    if (namespace) {
      relationIndex
        .get(namespace)
        ?.set(relationship.field, relationship.relation);
    }
  }

  const diagnostics = [
    ...withPartials.errors,
    ...withRefs.errors,
    ...withManyToMany.errors,
    ...resolved.errors,
    ...expanded.errors,
    ...(options.deprecations ? validateDeprecations(withPartials.ast) : []),
    ...validateDuplicates(expanded.ast),
    ...validateAttributes(expanded.ast, relationIndex),
    ...validateTypes(expanded.ast, options.knownTypes, relationIndex),
    ...validateTypeDeclarations(expanded.ast),
    ...validateViews(expanded.ast),
    ...validateReferences(expanded.ast, relationIndex),
    ...validateRelations(expanded.ast, relationIndex),
    ...validateKeys(expanded.ast, relationIndex),
    ...validateLifecycle(expanded.ast, relationIndex),
    ...validateValidationAttributes(expanded.ast, relationIndex),
  ];

  const seen = new Set<string>();

  return diagnostics.filter((diagnostic) => {
    /* v8 ignore next -- every diagnostic emitted above supplies a code @preserve */
    const key = `${diagnostic.code ?? ""}\u0000${
      diagnostic.loc?.startLine ?? 0
    }\u0000${diagnostic.loc?.startColumn ?? 0}\u0000${diagnostic.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type { Diagnostic } from "./utils";
export type { RelationIndexByNamespace } from "./utils";
export { KNOWN_ATTRIBUTES, KNOWN_TYPES } from "./utils";
