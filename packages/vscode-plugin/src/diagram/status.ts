import type { DiagramLayout } from "@yeti-org/diagram";
import type { Notation, SymbolsMode } from "@yeti-org/diagram/layout";

const LAYOUT_LABELS: Record<DiagramLayout, string> = {
  snowflake: "Snowflake",
  vertical: "Vertical",
  horizontal: "Horizontal",
  "force-directed": "Force-directed",
  manual: "Manual",
};

const NOTATION_LABELS: Record<Notation, string> = {
  "crows-foot": "Crow’s Foot",
  numeric: "Numeric",
};

const SYMBOL_LABELS: Record<SymbolsMode, string> = {
  auto: "On demand",
  always: "Always",
  hidden: "Hidden",
};

const LAYOUT_ORDER: DiagramLayout[] = [
  "snowflake",
  "vertical",
  "horizontal",
  "force-directed",
  "manual",
];

const NOTATION_ORDER: Notation[] = ["crows-foot", "numeric"];
const SYMBOL_ORDER: SymbolsMode[] = ["auto", "always", "hidden"];

export type StatusAction =
  | "layout"
  | "spacing"
  | "compare"
  | "reset"
  | "notation"
  | "symbols";

export interface StatusItem {
  label: string;
  description?: string;
  action: StatusAction;
  value?: string;
}

/** Status-bar text for the current diagram layout. */
export function layoutStatusText(layout: DiagramLayout): string {
  return `$(type-hierarchy-sub) ${LAYOUT_LABELS[layout]}`;
}

/** Status-bar text for the current relationship notation. */
export function symbolsStatusText(
  notation: Notation,
  _symbols: SymbolsMode
): string {
  return `$(symbol-structure) ${NOTATION_LABELS[notation]}`;
}

/** Layout choices, current layout marked, plus spacing, compare and reset. */
export function layoutItems(state: {
  layout: DiagramLayout;
  spacing: number;
}): StatusItem[] {
  const layouts = LAYOUT_ORDER.map<StatusItem>((layout) => ({
    label: LAYOUT_LABELS[layout],
    description: layout === state.layout ? "Current" : undefined,
    action: "layout",
    value: layout,
  }));

  return [
    ...layouts,
    {
      label: "Spacing…",
      description: `${state.spacing} px`,
      action: "spacing",
    },
    { label: "Compare layouts…", action: "compare" },
    { label: "Re-arrange cards", action: "reset" },
  ];
}

/** Notation and symbol choices, current values marked. */
export function symbolItems(state: {
  notation: Notation;
  symbols: SymbolsMode;
}): StatusItem[] {
  const notations = NOTATION_ORDER.map<StatusItem>((notation) => ({
    label: NOTATION_LABELS[notation],
    description: notation === state.notation ? "Current" : undefined,
    action: "notation",
    value: notation,
  }));

  const symbols = SYMBOL_ORDER.map<StatusItem>((symbols) => ({
    label: SYMBOL_LABELS[symbols],
    description: symbols === state.symbols ? "Current" : undefined,
    action: "symbols",
    value: symbols,
  }));

  return [...notations, ...symbols];
}
