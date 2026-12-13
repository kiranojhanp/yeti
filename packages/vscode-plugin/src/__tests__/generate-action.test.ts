import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  makeDocument,
  resetVscodeMock,
  state,
  Uri,
} from "./helpers/vscode";
import { compileDocument, type CompileOutcome } from "../compile";
import { showGeneratedSql } from "../generated";
import { generateActive, generateForDocument } from "../generate-action";

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

vi.mock("../compile", () => ({
  compileDocument: vi.fn(),
}));

vi.mock("../generated", () => ({
  showGeneratedSql: vi.fn(),
}));

const document = makeDocument(`namespace app:\n  entity users:\n    id: serial @pk\n`);

const compiled = (overrides: Partial<Extract<CompileOutcome, { kind: "compiled" }>> = {}) =>
  ({
    kind: "compiled" as const,
    dialect: "postgres" as const,
    documentUri: Uri.file("/workspace/schema.yeti"),
    fileName: "schema.yeti",
    filePath: "/workspace/schema.yeti",
    dirty: false,
    sql: "CREATE TABLE users (id serial);",
    errors: [],
    generationError: null,
    ...overrides,
  });

beforeEach(() => {
  resetVscodeMock();
  vi.mocked(compileDocument).mockReset();
  vi.mocked(showGeneratedSql).mockReset();
});

describe("generateActive", () => {
  it("requires an active editor", async () => {
    state.activeTextEditor = undefined;
    expect(await generateActive("postgres")).toEqual({
      ok: false,
      errorCount: 0,
      message: "Open a .yeti file first.",
    });
  });

  it("delegates to the active document", async () => {
    state.activeTextEditor = { document };
    vi.mocked(compileDocument).mockResolvedValue(compiled());

    expect(await generateActive("postgres")).toMatchObject({ ok: true });
    expect(compileDocument).toHaveBeenCalledWith(document, "postgres");
  });
});

describe("generateForDocument", () => {
  it("handles missing editors and non-Yeti documents", async () => {
    vi.mocked(compileDocument).mockResolvedValueOnce({ kind: "no-editor" });
    expect(await generateForDocument(document, "postgres")).toMatchObject({
      message: "Open a .yeti file first.",
    });

    vi.mocked(compileDocument).mockResolvedValueOnce({ kind: "not-yeti" });
    expect(await generateForDocument(document, "postgres")).toMatchObject({
      message: "The active editor is not a .yeti file.",
    });

    vi.mocked(compileDocument).mockResolvedValueOnce({ kind: "cancelled" });
    expect(await generateForDocument(document, "postgres")).toMatchObject({
      message: "Cancelled.",
    });
  });

  it("reports parse errors with locations and opens the problems view", async () => {
    vi.mocked(compileDocument).mockResolvedValueOnce(
      compiled({
        errors: [
          {
            message: "bad token",
            severity: "error",
            code: "PARSE.X",
            loc: {
              file: "/workspace/imported.yeti",
              startLine: 3,
              startColumn: 5,
              endLine: 3,
              endColumn: 6,
            },
          },
        ],
      })
    );
    state.errorResult = "Show Problems";

    const result = await generateForDocument(document, "postgres");

    const vscode = await import("vscode");
    expect(result).toEqual({
      ok: false,
      errorCount: 1,
      message: "1 problem",
    });
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("imported.yeti:3:5 bad token"),
      "Show Problems"
    );
    expect(state.executedCommands).toContainEqual({
      command: "workbench.actions.view.problems",
      args: [],
    });
    expect(showGeneratedSql).not.toHaveBeenCalled();
  });

  it("falls back to the compiled file name for locations without a file", async () => {
    vi.mocked(compileDocument).mockResolvedValueOnce(
      compiled({
        errors: [
          {
            message: "bad token",
            severity: "error",
            code: "PARSE.X",
            loc: {
              startLine: 4,
              startColumn: 2,
              endLine: 4,
              endColumn: 3,
            },
          },
        ],
      })
    );
    state.errorResult = undefined;

    await generateForDocument(document, "postgres");
    const vscode = await import("vscode");
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("schema.yeti:4:2 bad token"),
      "Show Problems"
    );
  });

  it("reports multiple errors without a location", async () => {
    vi.mocked(compileDocument).mockResolvedValueOnce(
      compiled({
        errors: [
          { message: "first", severity: "error", code: "A" },
          { message: "second", severity: "error", code: "B" },
        ],
      })
    );
    state.errorResult = undefined;

    const result = await generateForDocument(document, "postgres");
    const vscode = await import("vscode");
    expect(result).toMatchObject({ errorCount: 2, message: "2 problems" });
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("Yeti: 2 parse errors."),
      "Show Problems"
    );
    expect(state.executedCommands).toHaveLength(0);
  });

  it("reports generation failures", async () => {
    vi.mocked(compileDocument).mockResolvedValueOnce(
      compiled({ sql: null, generationError: "boom" })
    );

    const result = await generateForDocument(document, "mysql");
    const vscode = await import("vscode");
    expect(result).toEqual({
      ok: false,
      errorCount: 0,
      message: "Generation failed.",
    });
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Yeti: MySQL generation failed: boom"
    );
  });

  it("handles missing SQL", async () => {
    vi.mocked(compileDocument).mockResolvedValueOnce(
      compiled({ sql: null, generationError: null })
    );
    expect(await generateForDocument(document, "postgres")).toMatchObject({
      message: "No SQL generated.",
    });
  });

  it("shows generated SQL on success", async () => {
    vi.mocked(compileDocument).mockResolvedValueOnce(compiled());

    const result = await generateForDocument(document, "postgres");
    expect(result).toEqual({
      ok: true,
      errorCount: 0,
      message: "Generated PostgreSQL SQL.",
    });
    expect(showGeneratedSql).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "compiled" }),
      "CREATE TABLE users (id serial);"
    );
  });
});
