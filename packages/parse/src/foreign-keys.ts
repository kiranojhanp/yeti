import { splitAttributeParams } from "./attribute";
import { getEntityAttributes } from "./relations";
import type { Entity, Location } from "./types";

export interface CompositeForeignKey {
  localColumns: string[];
  targetNamespace?: string;
  targetTable: string;
  targetColumns: string[];
  /** Physical constraint name, from `name:` or `map:`. */
  name?: string;
  onDelete?: string;
  onUpdate?: string;
  loc?: Location;
}

export interface ParsedCompositeReference {
  namespace?: string;
  table: string;
  columns: string[];
}

/** Parse `(a, b, c)` into `["a", "b", "c"]`. */
export function parseColumnTuple(value: string): string[] | undefined {
  const match = value.trim().match(/^\(([^)]+)\)$/);
  if (!match) return undefined;

  return match[1]!
    .split(",")
    .map((column) => column.trim())
    .filter(Boolean);
}

/** Parse `> table.(a, b)` or `> schema.table.(a, b)`. */
export function parseCompositeReference(
  value: string
): ParsedCompositeReference | undefined {
  const trimmed = value.trim().replace(/^>\s*/, "");
  const match = trimmed.match(/^(.+)\.\(([^)]+)\)$/);
  if (!match) return undefined;

  const tableParts = match[1]!.split(".").filter(Boolean);
  const columns = match[2]!
    .split(",")
    .map((column) => column.trim())
    .filter(Boolean);

  if (tableParts.length === 0 || columns.length === 0) return undefined;
  if (tableParts.length > 2) return undefined;

  return tableParts.length === 2
    ? {
        namespace: tableParts[0]!,
        table: tableParts[1]!,
        columns,
      }
    : { table: tableParts[0]!, columns };
}

/**
 * Read entity-level `@fk` attributes whose target is a column tuple. The scalar
 * field-level form continues to use the existing single-column FK path.
 */
export function getCompositeForeignKeys(entity: Entity): CompositeForeignKey[] {
  const keys: CompositeForeignKey[] = [];

  for (const attr of getEntityAttributes(entity)) {
    if (attr.name.toLowerCase() !== "fk") continue;

    const { positional, options } = splitAttributeParams(attr);
    const reference = positional.find(
      (param) => parseCompositeReference(param) !== undefined
    );
    if (!reference) continue;

    const parsed = parseCompositeReference(reference)!;
    const localTuple = positional.find(
      (param) => param.trim().startsWith("(") && param.trim().endsWith(")")
    );
    const localColumns = localTuple
      ? (parseColumnTuple(localTuple) ?? parsed.columns)
      : parsed.columns;

    keys.push({
      localColumns,
      targetNamespace: parsed.namespace,
      targetTable: parsed.table,
      targetColumns: parsed.columns,
      name: options.map ?? options.name,
      onDelete: options.ondelete,
      onUpdate: options.onupdate,
      loc: attr.loc,
    });
  }

  return keys;
}

export function hasCompositeForeignKey(entity: Entity): boolean {
  return getCompositeForeignKeys(entity).length > 0;
}
