import type { Notation, SymbolsMode } from "@yeti-org/diagram/layout";

/** Bump when the saved position semantics change. */
export const STATE_VERSION = 1;

export function needsPositionMigration(
  stored: number | undefined
): boolean {
  return stored !== STATE_VERSION;
}

const CHART_VARIABLE =
  /^var\(\s*--vscode-charts-[a-z-]+\s*,\s*(#[0-9a-f]{3}|#[0-9a-f]{6})\s*\)$/i;

/** Resolve a stored swatch color to a hex value the extension host can render. */
export function resolveStoredColor(
  value: string | undefined
): string | undefined {
  if (!value) return undefined;
  const variable = value.match(CHART_VARIABLE);
  if (variable) return variable[1]!.toLowerCase();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : undefined;
}

export function isNotation(value: unknown): value is Notation {
  return value === "crows-foot" || value === "numeric";
}

export function isSymbolsMode(value: unknown): value is SymbolsMode {
  return value === "auto" || value === "always" || value === "hidden";
}

export const positionsKey = (uri: string): string =>
  `yeti.diagram.positions.${uri}`;
export const collapsedKey = (uri: string): string =>
  `yeti.diagram.collapsed.${uri}`;
export const colorsKey = (uri: string): string =>
  `yeti.diagram.colors.${uri}`;
export const stateVersionKey = (uri: string): string =>
  `yeti.diagram.stateVersion.${uri}`;
