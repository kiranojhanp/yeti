import { describe, expect, it } from "vitest";
import {
  needsPositionMigration,
  resolveStoredColor,
  STATE_VERSION,
} from "../diagram/state";

describe("state migration", () => {
  it("migrates missing and older versions once", () => {
    expect(needsPositionMigration(undefined)).toBe(true);
    expect(needsPositionMigration(STATE_VERSION - 1)).toBe(true);
    expect(needsPositionMigration(STATE_VERSION)).toBe(false);
  });
});

describe("resolveStoredColor", () => {
  it("uses the fallback for a VS Code chart variable", () => {
    expect(resolveStoredColor("var(--vscode-charts-blue, #6b7cff)")).toBe(
      "#6b7cff"
    );
  });

  it("passes hex through and ignores invalid values", () => {
    expect(resolveStoredColor("#abc")).toBe("#abc");
    expect(resolveStoredColor("red")).toBeUndefined();
    expect(resolveStoredColor(undefined)).toBeUndefined();
  });
});
