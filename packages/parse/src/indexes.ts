import type { Attribute, AttributeParamKind } from "./types";

/** A single key part of an index: a column reference or a raw SQL expression. */
export interface IndexColumn {
  /** Logical field name, or the raw SQL expression text. */
  name: string;
  /** True when `name` is SQL to emit verbatim instead of a column reference. */
  expression: boolean;
  /** Per-column sort order. Falls back to the index-level `sort` option. */
  sort?: "asc" | "desc";
  /** True when the column came from a `column: sort` modifier. */
  viaOption?: boolean;
}

/**
 * Named index options. Any other `key: value` parameter is treated as a
 * per-column sort modifier such as `created_at: desc`.
 */
export const INDEX_OPTION_NAMES = new Set([
  "name",
  "map",
  "type",
  "sort",
  "length",
  "clustered",
  "where",
  "fulltext",
  "language",
  "expression",
]);

const OPTION_SHAPE = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([\s\S]*)$/;
const FUNCTION_SHAPE = /^[A-Za-z_][A-Za-z0-9_]*\s*\([\s\S]*\)$/;

function isExpression(param: string, kind: AttributeParamKind | undefined) {
  if (kind === "expression" || kind === "string") return true;
  if (kind !== undefined) return false;

  const trimmed = param.trim();
  return (
    FUNCTION_SHAPE.test(trimmed) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  );
}

/**
 * Read `@index` key parts in source order.
 *
 * - `email` is a column reference.
 * - `created_at: desc` is a column reference with a per-column sort.
 * - `lower(email)` or `'lower(email)'` is a raw SQL expression.
 *
 * Named options are skipped; `expression: '...'` is treated as one expression
 * for callers that prefer the option form.
 */
export function parseIndexColumns(attr: Attribute): IndexColumn[] {
  const columns: IndexColumn[] = [];
  let expressionOption: string | undefined;

  attr.params.forEach((param, index) => {
    const kind = attr.paramKinds?.[index];
    const looksLikeOption = OPTION_SHAPE.test(param);
    const isOption =
      kind === "keyValue" || (kind === undefined && looksLikeOption);

    if (isOption) {
      const match = param.match(OPTION_SHAPE);
      if (!match) return;

      const key = match[1];
      const value = match[2].trim();
      if (key.toLowerCase() === "expression") {
        expressionOption = value;
      }
      if (INDEX_OPTION_NAMES.has(key.toLowerCase())) return;

      const normalized = value.toLowerCase();
      columns.push({
        name: key,
        expression: false,
        sort:
          normalized === "asc" || normalized === "desc"
            ? normalized
            : undefined,
        viaOption: true,
      });
      return;
    }

    columns.push({
      name: param,
      expression: isExpression(param, kind),
    });
  });

  if (expressionOption?.trim()) {
    columns.push({ name: expressionOption.trim(), expression: true });
  }

  return columns;
}
