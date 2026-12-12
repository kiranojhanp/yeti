import { describe, expect, it } from "vitest";
import { compareUnavailableReason } from "../layout/compare";

describe("compareUnavailableReason", () => {
  it("asks for a schema when none is open", () => {
    expect(compareUnavailableReason(false, 0)).toBe(
      "Open a Yeti schema before comparing layouts."
    );
  });

  it("limits compare to 250 tables", () => {
    expect(compareUnavailableReason(true, 251)).toBe(
      "Compare is limited to 250 tables."
    );
    expect(compareUnavailableReason(true, 250)).toBeUndefined();
  });
});
