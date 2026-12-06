import type { Namespace } from "@yeti/parse";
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
  return [
    ...validateDuplicates(ast),
    ...validateAttributes(ast),
    ...validateTypes(ast, options.knownTypes),
    ...validateReferences(ast),
    ...validateKeys(ast),
    ...validateLifecycle(ast),
    ...validateValidationAttributes(ast),
  ];
}

export type { Diagnostic } from "./utils";
export { KNOWN_ATTRIBUTES, KNOWN_TYPES } from "./utils";
