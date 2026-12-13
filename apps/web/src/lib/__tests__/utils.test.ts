import { describe, expect, it } from "vitest";

import { cn } from "../utils";

describe("cn", () => {
  it("joins plain class names", () => {
    expect(cn("flex", "items-center")).toBe("flex items-center");
  });

  it("drops falsy values", () => {
    expect(cn("flex", false, null, undefined, "", "gap-2")).toBe("flex gap-2");
  });

  it("supports conditional object and array inputs", () => {
    // `block` conflicts with `flex`, so the later display utility wins.
    expect(cn(["flex", ["p-2"]], { hidden: false, block: true })).toBe(
      "p-2 block"
    );
  });

  it("lets later conflicting utilities win", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-sm", "text-lg")).toBe("text-lg");
    expect(cn("bg-red-500", "bg-blue-500")).toBe("bg-blue-500");
  });

  it("keeps non-conflicting utilities side by side", () => {
    expect(cn("p-2", "m-4", "text-sm")).toBe("p-2 m-4 text-sm");
  });
});
