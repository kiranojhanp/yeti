import type { Algorithm, Orientation } from "./layout";
import type { LayoutSchema } from "./model";

export interface PlacementKey {
  schema: string;
  algorithm: Algorithm;
  orientation: Orientation;
  spacing: number;
}

/**
 * Identity of a placement request. Card sizes, collapsed state and drag
 * positions are deliberately excluded: those only change routing, not where
 * the cards belong.
 */
export function placementKey(
  schema: LayoutSchema,
  placement: { algorithm: Algorithm; orientation: Orientation },
  spacing: number
): PlacementKey {
  const tables = schema.tables
    .map((table) => `${table.name}:${table.fields.length}`)
    .join("|");
  const links = schema.links
    .map(
      (link) =>
        `${link.a.id}.${link.a.fields.join("+")}>${link.b.id}.${link.b.fields.join("+")}`
    )
    .join("|");

  return {
    schema: `${tables}//${links}`,
    algorithm: placement.algorithm,
    orientation: placement.orientation,
    spacing,
  };
}

export function samePlacement(
  a: PlacementKey | null,
  b: PlacementKey
): boolean {
  return (
    !!a &&
    a.schema === b.schema &&
    a.algorithm === b.algorithm &&
    a.orientation === b.orientation &&
    a.spacing === b.spacing
  );
}
