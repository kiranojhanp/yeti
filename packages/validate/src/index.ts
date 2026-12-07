import type { Namespace } from "@yeti-org/parse";
import { analyzeRelations } from "@yeti-org/parse";
import {
  expandManyToMany,
  expandPartials,
  expandRefs,
  resolveTypeAliases,
} from "@yeti-org/parse";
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
import type { RelationIndexByNamespace } from "./utils";

export interface ValidateOptions {
  knownTypes?: Iterable<string>;
}

export function validate(
  ast: Namespace[],
  options: ValidateOptions = {}
): Diagnostic[] {
  const withPartials = expandPartials(ast);
  const withRefs = expandRefs(withPartials.ast);
  const withManyToMany = expandManyToMany(withRefs.ast);
  const expanded = resolveTypeAliases(withManyToMany.ast);
  const relationIndex: RelationIndexByNamespace = new Map(
    expanded.ast.map((namespace) => [namespace, analyzeRelations(namespace)])
  );

  return [
    ...withPartials.errors,
    ...withRefs.errors,
    ...withManyToMany.errors,
    ...expanded.errors,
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
}

export type { Diagnostic } from "./utils";
export type { RelationIndexByNamespace } from "./utils";
export { KNOWN_ATTRIBUTES, KNOWN_TYPES } from "./utils";
