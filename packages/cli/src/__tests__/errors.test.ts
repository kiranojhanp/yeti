import { describe, expect, it } from "vitest";
import { formatDiagnostic, formatReadError } from "../errors";

describe("formatDiagnostic", () => {
  it("uses the location file, line, and column when available", () => {
    expect(
      formatDiagnostic("entry.yeti", {
        message: "bad token",
        severity: "error",
        code: "PARSE.LEXER_ERROR",
        loc: {
          file: "imported.yeti",
          startLine: 3,
          startColumn: 5,
          endLine: 3,
          endColumn: 8,
        },
      })
    ).toBe("imported.yeti:3:5: error [PARSE.LEXER_ERROR]: bad token");
  });

  it("falls back to the entry file and omits missing codes", () => {
    expect(
      formatDiagnostic("entry.yeti", {
        message: "no location",
        severity: "warning",
        loc: {
          startLine: 1,
          startColumn: 2,
          endLine: 1,
          endColumn: 3,
        },
      })
    ).toBe("entry.yeti:1:2: warning: no location");
  });

  it("uses the entry file when no location exists", () => {
    expect(
      formatDiagnostic("entry.yeti", {
        message: "unreadable",
        severity: "error",
        code: "PROJECT.READ_ERROR",
      })
    ).toBe("entry.yeti: error [PROJECT.READ_ERROR]: unreadable");
  });
});

describe("formatReadError", () => {
  it("uses the message from Error instances", () => {
    expect(formatReadError("a.yeti", new Error("ENOENT"))).toBe(
      'Failed to read "a.yeti": ENOENT'
    );
  });

  it("stringifies non-Error values", () => {
    expect(formatReadError("a.yeti", 42)).toBe(
      'Failed to read "a.yeti": 42'
    );
  });
});
