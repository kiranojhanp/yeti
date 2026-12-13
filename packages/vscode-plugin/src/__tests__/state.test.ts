import { describe, expect, it } from "vitest";
import {
  isNotation,
  isSymbolsMode,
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

describe("setting guards", () => {
  it("accepts only known notations", () => {
    expect(isNotation("crows-foot")).toBe(true);
    expect(isNotation("numeric")).toBe(true);
    expect(isNotation("chalk")).toBe(false);
    expect(isNotation(undefined)).toBe(false);
  });

  it("accepts only known symbol modes", () => {
    expect(isSymbolsMode("auto")).toBe(true);
    expect(isSymbolsMode("always")).toBe(true);
    expect(isSymbolsMode("hidden")).toBe(true);
    expect(isSymbolsMode("sometimes")).toBe(false);
    expect(isSymbolsMode(undefined)).toBe(false);
  });
});
