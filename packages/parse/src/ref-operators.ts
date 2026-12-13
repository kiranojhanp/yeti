import type { RefOperator } from "./types";

export function isLogicalOperator(operator: RefOperator): boolean {
  return operator === "~>" || operator === "~<" || operator === "~-";
}
