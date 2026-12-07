import type { Field, Namespace } from "@yeti/parse";
import {
  expandManyToMany,
  expandPartials,
  expandRefs,
  resolveTypeAliases,
} from "@yeti/parse";
import { validateAttributes } from "./rules/attributes";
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

export interface ValidateOptions {
  knownTypes?: Iterable<string>;
  /**
   * Optional relation-index provider, called once with the fully expanded AST.
   * It must return the set of relation fields keyed by namespace name.
   * Supplying this skips the per-entity `analyzeRelations` pass inside
   * reference validation (the dominant cost on large schemas).
   */
  relationFields?: (ast: Namespace[]) => Map<string, Set<Field>>;
}

export function validate(
  ast: Namespace[],
  options: ValidateOptions = {}
): Diagnostic[] {
  const withPartials = expandPartials(ast);
  const withRefs = expandRefs(withPartials.ast);
  const withManyToMany = expandManyToMany(withRefs.ast);
  const expanded = resolveTypeAliases(withManyToMany.ast);

  const referenceOptions = options.relationFields
    ? { relationFieldsByNamespace: options.relationFields(expanded.ast) }
    : undefined;

  return [
    ...withPartials.errors,
    ...withRefs.errors,
    ...withManyToMany.errors,
    ...expanded.errors,
    ...validateDuplicates(expanded.ast),
    ...validateAttributes(expanded.ast),
    ...validateTypes(expanded.ast, options.knownTypes),
    ...validateTypeDeclarations(expanded.ast),
    ...validateViews(expanded.ast),
    ...validateReferences(expanded.ast, referenceOptions),
    ...validateRelations(expanded.ast),
    ...validateKeys(expanded.ast),
    ...validateLifecycle(expanded.ast),
    ...validateValidationAttributes(expanded.ast),
  ];
}

export type { Diagnostic } from "./utils";
export { KNOWN_ATTRIBUTES, KNOWN_TYPES } from "./utils";
