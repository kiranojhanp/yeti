import type { Namespace } from "@yeti/parse";
import { expandPartials } from "@yeti/parse";
import { validateAttributes } from "./rules/attributes";
import { validateDuplicates } from "./rules/duplicates";
import { validateKeys } from "./rules/keys";
import { validateLifecycle } from "./rules/lifecycle";
import { validateReferences } from "./rules/references";
import { validateTypes } from "./rules/types";
import { validateValidationAttributes } from "./rules/validation-attributes";
import type { Diagnostic } from "./utils";

export interface ValidateOptions {
  knownTypes?: Iterable<string>;
}

export function validate(
  ast: Namespace[],
  options: ValidateOptions = {}
): Diagnostic[] {
  const expanded = expandPartials(ast);

  return [
    ...expanded.errors,
    ...validateDuplicates(expanded.ast),
    ...validateAttributes(expanded.ast),
    ...validateTypes(expanded.ast, options.knownTypes),
    ...validateReferences(expanded.ast),
    ...validateKeys(expanded.ast),
    ...validateLifecycle(expanded.ast),
    ...validateValidationAttributes(expanded.ast),
  ];
}

export type { Diagnostic } from "./utils";
export { KNOWN_ATTRIBUTES, KNOWN_TYPES } from "./utils";
