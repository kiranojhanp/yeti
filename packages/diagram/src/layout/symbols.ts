import {
  CARDINALITY_LABELS,
  DEPTH_COLORS,
  type Box,
  type Cardinality,
} from "./model";

export type Notation = "crows-foot" | "numeric";
export type SymbolsMode = "auto" | "always" | "hidden";

/** Keep endpoint glyphs proportional to the 1.4 px connector and 24 px rows. */
export const SYMBOL_SCALE = 0.62;

/**
 * Return an endpoint glyph in local coordinates. The table is at x=0 and the
 * connector runs towards +x. The outer fork or bar is the maximum, the inner
 * circle or bar is the minimum.
 */
export function crowFootSymbol(
  cardinality: Cardinality,
  color = "currentColor",
  background = "#ffffff"
): string {
  if (!Object.prototype.hasOwnProperty.call(CARDINALITY_LABELS, cardinality)) {
    throw Error("Unknown cardinality.");
  }

  const max = cardinality.endsWith("*")
    ? '<path d="M1  -9 L14 0 L1 9"/>'
    : '<path d="M6 -8 V8"/>';
  const min = cardinality.startsWith("0")
    ? `<circle cx="21" cy="0" r="5" fill="${background}"/>`
    : '<path d="M20 -8 V8"/>';

  return `<g fill="none" stroke="${color}" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round"><path d="M1 0 H27"/>${max}${min}</g>`;
}

/** Header color, preferring a valid stored value over the depth palette. */
export function tableColor(box: Pick<Box, "header" | "depth">): string {
  return box.header && /^#([a-f0-9]{3}|[a-f0-9]{6})$/i.test(box.header)
    ? box.header
    : DEPTH_COLORS[box.depth % DEPTH_COLORS.length]!;
}
