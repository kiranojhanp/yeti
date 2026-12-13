import type { Location, Namespace } from "@yeti-org/parse";
import { getEnumMembers } from "@yeti-org/parse";

export type YetiSymbolKind =
  | "namespace"
  | "entity"
  | "enum"
  | "partial"
  | "type"
  | "view"
  | "ref"
  | "enumValue"
  | "field";

export interface YetiSymbol {
  kind: YetiSymbolKind;
  name: string;
  detail?: string;
  docComment?: string;
  loc?: Location;
  namespace: string;
  entity?: string;
  enumName?: string;
}

export interface LspRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

export function collectSymbols(ast: Namespace[]): YetiSymbol[] {
  const symbols: YetiSymbol[] = [];

  for (const namespace of ast) {
    symbols.push({
      kind: "namespace",
      name: namespace.name,
      docComment: namespace.docComment,
      loc: namespace.loc,
      namespace: namespace.name,
    });

    for (const enumDef of namespace.enums) {
      const members = getEnumMembers(enumDef);
      symbols.push({
        kind: "enum",
        name: enumDef.name,
        detail: enumDef.values.join(" | "),
        docComment: enumDef.docComment,
        loc: enumDef.loc,
        namespace: namespace.name,
      });

      enumDef.values.forEach((value, index) => {
        symbols.push({
          kind: "enumValue",
          name: value,
          docComment: members[index]?.docComment,
          loc: enumDef.valueLocs?.[index],
          namespace: namespace.name,
          enumName: enumDef.name,
        });
      });
    }

    // The parser always materializes type declarations; the fallback is defensive.
    /* v8 ignore start */
    for (const type of namespace.types ?? []) {
      /* v8 ignore stop */
      symbols.push({
        kind: "type",
        name: type.name,
        detail: type.kind === "alias" ? type.type : undefined,
        docComment: type.docComment,
        loc: type.loc,
        namespace: namespace.name,
      });

      if (type.kind === "composite") {
        for (const field of type.fields) {
          symbols.push({
            kind: "field",
            name: field.name,
            detail: field.type,
            docComment: field.docComment,
            loc: field.loc,
            namespace: namespace.name,
            entity: type.name,
          });
        }
      }
    }

    // The parser always materializes refs and their column arrays.
    /* v8 ignore start */
    for (const ref of namespace.refs ?? []) {
      /* v8 ignore stop */
      if (!ref.left?.table || !ref.right?.table) continue;

      /* v8 ignore start */
      const leftColumns = Array.isArray(ref.left.columns)
        ? ref.left.columns.filter((column) => typeof column === "string")
        : [];
      const rightColumns = Array.isArray(ref.right.columns)
        ? ref.right.columns.filter((column) => typeof column === "string")
        : [];
      /* v8 ignore stop */

      symbols.push({
        kind: "ref",
        name: ref.name ?? `${ref.left.table}_${ref.right.table}`,
        detail: `${ref.left.table}.${leftColumns.join(",")} ${ref.operator} ${ref.right.table}.${rightColumns.join(",")}`,
        loc: ref.loc,
        namespace: namespace.name,
      });
    }

    // The parser always materializes views; the fallback is defensive.
    /* v8 ignore start */
    for (const view of namespace.views ?? []) {
      /* v8 ignore stop */
      symbols.push({
        kind: "view",
        name: view.name,
        detail: view.sql ? "sql view" : "existing view",
        docComment: view.docComment,
        loc: view.loc,
        namespace: namespace.name,
      });

      for (const field of view.fields) {
        symbols.push({
          kind: "field",
          name: field.name,
          detail: field.type,
          docComment: field.docComment,
          loc: field.loc,
          namespace: namespace.name,
          entity: view.name,
        });
      }
    }

    // The parser always materializes partials; the fallback is defensive.
    /* v8 ignore start */
    for (const partial of namespace.partials ?? []) {
      /* v8 ignore stop */
      symbols.push({
        kind: "partial",
        name: partial.name,
        docComment: partial.docComment,
        loc: partial.loc,
        namespace: namespace.name,
      });

      for (const field of partial.fields) {
        symbols.push({
          kind: "field",
          name: field.name,
          detail: field.type,
          docComment: field.docComment,
          loc: field.loc,
          namespace: namespace.name,
          entity: partial.name,
        });
      }
    }

    for (const entity of namespace.entities) {
      symbols.push({
        kind: "entity",
        name: entity.name,
        docComment: entity.docComment,
        loc: entity.loc,
        namespace: namespace.name,
      });

      for (const field of entity.fields) {
        symbols.push({
          kind: "field",
          name: field.name,
          detail: field.type,
          docComment: field.docComment,
          loc: field.loc,
          namespace: namespace.name,
          entity: entity.name,
        });
      }
    }
  }

  return symbols;
}

export function findSymbolAt(
  symbols: YetiSymbol[],
  line: number,
  column: number
): YetiSymbol | undefined {
  return symbols
    .filter((symbol) => symbol.loc && contains(symbol.loc, line, column))
    .sort((a, b) => area(a.loc!) - area(b.loc!))[0];
}

export function findSymbolByName(
  symbols: YetiSymbol[],
  name: string,
  namespace?: string,
  entity?: string
): YetiSymbol | undefined {
  return (
    symbols.find(
      (symbol) =>
        symbol.name === name &&
        (!namespace || symbol.namespace === namespace) &&
        (!entity || symbol.entity === entity)
    ) ?? symbols.find((symbol) => symbol.name === name)
  );
}

export function wordAt(
  text: string,
  offset: number
): { word: string; start: number; end: number } | null {
  let start = offset;
  let end = offset;

  while (start > 0 && /[A-Za-z0-9_]/.test(text[start - 1] ?? "")) {
    start -= 1;
  }
  while (end < text.length && /[A-Za-z0-9_]/.test(text[end] ?? "")) {
    end += 1;
  }

  return start === end ? null : { word: text.slice(start, end), start, end };
}

export function toLspRange(loc: Location): LspRange {
  return {
    start: {
      line: toZeroBased(loc.startLine),
      character: toZeroBased(loc.startColumn),
    },
    end: {
      line: toZeroBased(loc.endLine),
      character: toZeroBased(loc.endColumn),
    },
  };
}

function toZeroBased(value: number): number {
  // Parser recovery can produce locations without a line or column.
  return Number.isFinite(value) ? Math.max(0, value - 1) : 0;
}

function contains(loc: Location, line: number, column: number): boolean {
  if (line < loc.startLine || line > loc.endLine) return false;
  if (line === loc.startLine && column < loc.startColumn) return false;
  if (line === loc.endLine && column > loc.endColumn) return false;
  return true;
}

function area(loc: Location): number {
  return (
    (loc.endLine - loc.startLine) * 10_000 + (loc.endColumn - loc.startColumn)
  );
}
