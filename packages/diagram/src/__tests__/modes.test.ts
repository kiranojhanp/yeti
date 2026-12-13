import { describe, expect, it } from "vitest";
import { layoutModeToPlacement } from "../layout/modes";

describe("layoutModeToPlacement", () => {
  it("maps Yeti modes to the engine", () => {
    expect(layoutModeToPlacement("snowflake")).toEqual({ algorithm: "radial", orientation: "horizontal" });
    expect(layoutModeToPlacement("vertical")).toEqual({ algorithm: "hierarchical", orientation: "vertical" });
    expect(layoutModeToPlacement("horizontal")).toEqual({ algorithm: "hierarchical", orientation: "horizontal" });
    expect(layoutModeToPlacement("force-directed")).toEqual({ algorithm: "force-directed", orientation: "horizontal" });
    expect(layoutModeToPlacement("manual")).toBeNull();
  });
});
