/**
 * Core geometry and relationship types shared by the layout engine, the
 * webview renderer and the SVG exporter. No DOM or VS Code imports belong here.
 */

export type Cardinality = "0..1" | "1" | "0..*" | "1..*";

export const CARDINALITY_LABELS: Record<Cardinality, string> = {
  "0..1": "Zero or one",
  "1": "Exactly one",
  "0..*": "Zero or many",
  "1..*": "One or many",
};

/** Card header height in unscaled pixels. */
export const HEAD = 36;
/** Field row height in unscaled pixels. */
export const ROW = 24;
/** Bottom padding below the last field row in unscaled pixels. */
export const PAD = 6;

export const DEPTH_COLORS = ["#316998", "#16a085", "#c0392b", "#ed9815"] as const;

export type Orientation = "horizontal" | "vertical";

export interface Point {
  x: number;
  y: number;
}

export interface LayoutField {
  name: string;
  type: string;
  pk: boolean;
  fk: boolean;
  required: boolean;
  unique: boolean;
}

export interface LayoutTable {
  name: string;
  namespace?: string;
  header?: string;
  fields: LayoutField[];
  w: number;
  h: number;
  collapsed?: boolean;
}

export interface LayoutEnd {
  /** Zero-based index in the tables or boxes array. */
  id: number;
  fields: string[];
  many: boolean;
  relation: Cardinality;
}

export interface LayoutLink {
  a: LayoutEnd;
  b: LayoutEnd;
  name?: string;
  inactive?: boolean;
}

export interface LayoutSchema {
  tables: LayoutTable[];
  links: LayoutLink[];
}

export interface Box extends LayoutTable, Point {
  id: number;
  depth: number;
  role: number;
}

/**
 * Vertical offset of a relationship port from the box centre. Field rows start
 * below the header; collapsed cards and unknown fields attach to the header
 * centre.
 */
export function offset(b: Box, e: LayoutEnd): number {
  if (b.collapsed) return -b.h / 2 + HEAD / 2;
  const index = b.fields.findIndex((field) => field.name === e.fields[0]);
  if (index < 0) return -b.h / 2 + HEAD / 2;
  return -b.h / 2 + HEAD + ROW * (0.5 + index);
}
