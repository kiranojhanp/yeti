import { beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  makeDocument,
  resetVscodeMock,
  state,
  Uri,
} from "./helpers/vscode";
import {
  configuredDialect,
  currentDialect,
  selectDialect,
  setDialect,
} from "../dialect-state";
import { compileActiveDocument, compileDocument } from "../compile";
import { DIALECTS, generateSQL, isDialect } from "../dialects";

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

vi.mock("../dialects", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../dialects")>();
  return { ...actual, generateSQL: vi.fn(actual.generateSQL) };
});

function context(stored?: unknown) {
  const values = new Map<string, unknown>();
  if (stored !== undefined) values.set("yeti.dialect", stored);
  return {
    workspaceState: {
      get: vi.fn((key: string) => values.get(key)),
      update: vi.fn(async (key: string, value: unknown) => {
        values.set(key, value);
      }),
    },
  } as any;
}

beforeEach(() => {
  resetVscodeMock();
  vi.mocked(generateSQL).mockClear();
});

describe("dialect state", () => {
  it("reads a valid configured dialect and falls back to postgres", () => {
    state.configuration.yeti = { defaultDialect: "sqlite" };
    expect(configuredDialect()).toBe("sqlite");

    state.configuration.yeti = { defaultDialect: "oracle" };
    expect(configuredDialect()).toBe("postgres");
  });

  it("prefers a stored workspace dialect", () => {
    state.configuration.yeti = { defaultDialect: "sqlite" };
    expect(currentDialect(context("mssql"))).toBe("mssql");
    expect(currentDialect(context("invalid"))).toBe("sqlite");
  });

  it("stores dialect choices", async () => {
    const ctx = context();
    await setDialect(ctx, "mysql");
    expect(ctx.workspaceState.update).toHaveBeenCalledWith("yeti.dialect", "mysql");
  });

  it("selects a dialect from the quick picker", async () => {
    state.configuration.yeti = { defaultDialect: "postgres" };
    state.quickPickResult = {
      label: "SQLite",
      dialect: "sqlite",
    };
    const ctx = context();

    expect(await selectDialect(ctx)).toBe("sqlite");
    expect(ctx.workspaceState.update).toHaveBeenCalledWith(
      "yeti.dialect",
      "sqlite"
    );
    const items = (await import("vscode")).window.showQuickPick as any;
    expect(items.mock.calls.at(-1)![0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "PostgreSQL", description: "Current" }),
        expect.objectContaining({ dialect: "mysql" }),
      ])
    );
  });

  it("returns undefined when the picker is dismissed", async () => {
    state.quickPickResult = undefined;
    expect(await selectDialect(context())).toBeUndefined();
  });
});

describe("dialects", () => {
  it("validates dialect names", () => {
    expect(DIALECTS).toEqual(["postgres", "mysql", "sqlite", "mssql"]);
    expect(isDialect("sqlite")).toBe(true);
    expect(isDialect(42)).toBe(false);
    expect(isDialect("oracle")).toBe(false);
  });

  it("generates SQL for each dialect", () => {
    const ast = [
      {
        name: "app",
        entities: [
          {
            name: "users",
            fields: [
              {
                name: "id",
                type: "serial",
                attributes: [{ name: "pk", params: [] }],
              },
            ],
            attributes: [],
          },
        ],
        enums: [],
        partials: [],
        types: [],
        views: [],
        refs: [],
      },
    ] as any;

    expect(generateSQL(ast, "postgres")).toContain('CREATE TABLE "app"."users"');
    expect(generateSQL(ast, "mysql")).toContain("CREATE TABLE `app`.`users`");
    expect(generateSQL(ast, "sqlite")).toContain('CREATE TABLE "users"');
    expect(generateSQL(ast, "mssql")).toContain("CREATE TABLE [app].[users]");
  });
});

describe("compileDocument", () => {
  it("reports a missing active editor", async () => {
    state.activeTextEditor = undefined;
    expect(await compileActiveDocument("postgres")).toEqual({ kind: "no-editor" });
  });

  it("compiles the active Yeti document", async () => {
    const document = makeDocument(
      `namespace app:\n  entity users:\n    id: serial @pk\n`
    );
    state.activeTextEditor = { document };

    const outcome = await compileActiveDocument("postgres");
    expect(outcome.kind).toBe("compiled");
    if (outcome.kind === "compiled") {
      expect(outcome.sql).toContain('CREATE TABLE "app"."users"');
      expect(outcome.filePath).toBe("/workspace/schema.yeti");
      expect(outcome.dirty).toBe(false);
    }
  });

  it("reports non-Yeti documents", async () => {
    expect(
      await compileDocument(makeDocument("select 1", { languageId: "sql" }), "postgres")
    ).toEqual({ kind: "not-yeti" });
  });

  it("parses unsaved documents in memory", async () => {
    const document = makeDocument(
      `namespace app:\n  entity users:\n    id: serial @pk\n`,
      { isDirty: true }
    );
    const outcome = await compileDocument(document, "sqlite");

    expect(outcome.kind).toBe("compiled");
    if (outcome.kind === "compiled") {
      expect(outcome.sql).toContain('CREATE TABLE "users"');
      expect(outcome.dirty).toBe(true);
    }
  });

  it("parses in-memory imports for non-file documents", async () => {
    const document = makeDocument(
      `use * from './base'\nnamespace app:\n  entity posts:\n    id: serial @pk\n`,
      { isDirty: true, uri: Uri.from({ scheme: "untitled", path: "/main.yeti" }) }
    );
    const outcome = await compileDocument(document, "postgres");

    expect(outcome.kind).toBe("compiled");
    if (outcome.kind === "compiled") {
      expect(outcome.filePath).toBeNull();
      expect(outcome.dirty).toBe(true);
    }
  });

  it("loads saved projects from disk", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yeti-compile-"));
    const base = join(dir, "base.yeti");
    writeFileSync(base, `namespace app:\n  entity users:\n    id: serial @pk\n`);
    const main = join(dir, "main.yeti");
    writeFileSync(
      main,
      `use * from './base'\nnamespace app:\n  entity posts:\n    id: serial @pk\n`
    );
    const document = makeDocument(`use * from './base'\n`, {
      fileName: main,
      uri: Uri.file(main),
    });

    const outcome = await compileDocument(document, "postgres");
    expect(outcome.kind).toBe("compiled");
    if (outcome.kind === "compiled") {
      expect(outcome.sql).toContain('CREATE TABLE "app"."users"');
      expect(outcome.errors).toEqual([]);
    }
  });

  it("asks before generating from a dirty import document", async () => {
    const document = makeDocument(
      `use * from './base'\nnamespace app:\n  entity posts:\n    id: serial @pk\n`,
      {
        fileName: "/workspace/main.yeti",
        uri: Uri.file("/workspace/main.yeti"),
        isDirty: true,
      }
    );

    state.warningResult = undefined;
    expect(await compileDocument(document, "postgres")).toEqual({
      kind: "cancelled",
    });

    state.warningResult = "Save and Generate";
    let saved = false;
    document.save = vi.fn(async () => {
      saved = true;
      return true;
    });
    const savedOutcome = await compileDocument(document, "postgres");
    expect(saved).toBe(true);
    expect(savedOutcome.kind).toBe("compiled");

    state.warningResult = "Save and Generate";
    document.save = vi.fn(async () => false);
    expect(await compileDocument(document, "postgres")).toEqual({
      kind: "cancelled",
    });

    state.warningResult = "Generate From Editor";
    document.save = vi.fn(async () => true);
    const memoryOutcome = await compileDocument(document, "postgres");
    expect(memoryOutcome.kind).toBe("compiled");
    expect(document.save).not.toHaveBeenCalled();
  });

  it("surfaces parse errors without generating SQL", async () => {
    const document = makeDocument(`namespace app:\n  entity`, {
      fileName: "",
      isDirty: true,
    });
    const outcome = await compileDocument(document, "postgres");

    expect(outcome.kind).toBe("compiled");
    if (outcome.kind === "compiled") {
      expect(outcome.fileName).toBe("schema.yeti");
      expect(outcome.sql).toBeNull();
      expect(outcome.errors.length).toBeGreaterThan(0);
    }
  });

  it("captures generation failures", async () => {
    vi.mocked(generateSQL).mockImplementationOnce(() => {
      throw new Error("generator exploded");
    });
    const document = makeDocument(
      `namespace app:\n  entity users:\n    id: serial @pk\n`,
      { isDirty: true }
    );

    const outcome = await compileDocument(document, "postgres");
    expect(outcome.kind).toBe("compiled");
    if (outcome.kind === "compiled") {
      expect(outcome.sql).toBeNull();
      expect(outcome.generationError).toBe("generator exploded");
    }
  });

  it("stringifies non-Error generation failures", async () => {
    vi.mocked(generateSQL).mockImplementationOnce(() => {
      throw "string failure";
    });
    const document = makeDocument(
      `namespace app:\n  entity users:\n    id: serial @pk\n`,
      { isDirty: true }
    );

    const outcome = await compileDocument(document, "postgres");
    expect(outcome.kind).toBe("compiled");
    if (outcome.kind === "compiled") {
      expect(outcome.generationError).toBe("string failure");
    }
  });
});
