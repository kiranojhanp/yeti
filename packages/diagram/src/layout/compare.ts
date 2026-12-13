/** Why the compare dialog cannot open, or undefined when it can. */
export function compareUnavailableReason(
  hasSchema: boolean,
  nodeCount: number
): string | undefined {
  if (!hasSchema) return "Open a Yeti schema before comparing layouts.";
  if (nodeCount > 250) return "Compare is limited to 250 tables.";
  return undefined;
}
