import { describe, expect, it } from "vitest";
import {
  layoutItems,
  layoutStatusText,
  symbolItems,
  symbolsStatusText,
} from "../diagram/status";

describe("diagram status", () => {
  it("shows the current layout and notation", () => {
    expect(layoutStatusText("snowflake")).toBe(
      "$(type-hierarchy-sub) Snowflake"
    );
    expect(symbolsStatusText("crows-foot", "always")).toBe(
      "$(symbol-structure) Crow’s Foot"
    );
  });

  it("marks the current layout and offers spacing, compare and reset", () => {
    const items = layoutItems({ layout: "vertical", spacing: 80 });
    expect(items.map((item) => item.action)).toEqual([
      "layout",
      "layout",
      "layout",
      "layout",
      "layout",
      "spacing",
      "compare",
      "reset",
    ]);
    expect(items[1]).toMatchObject({
      label: "Vertical",
      description: "Current",
      action: "layout",
      value: "vertical",
    });
    expect(items[5]!.label).toContain("Spacing");
  });

  it("groups notation and symbol choices with the current ones marked", () => {
    const items = symbolItems({ notation: "numeric", symbols: "auto" });
    expect(items[0]).toMatchObject({
      label: "Crow’s Foot",
      value: "crows-foot",
    });
    expect(items[1]).toMatchObject({
      label: "Numeric",
      description: "Current",
      value: "numeric",
    });
    expect(items[2]).toMatchObject({
      label: "On demand",
      description: "Current",
      value: "auto",
    });
    expect(items.map((item) => item.action)).toEqual([
      "notation",
      "notation",
      "symbols",
      "symbols",
      "symbols",
    ]);
  });
});
