import { beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as vscode from "vscode";
import { makeDocument, resetVscodeMock, state, Uri } from "./helpers/vscode";
import { exportDiagram } from "../export-diagram";
import { collapsedKey, colorsKey, positionsKey } from "../diagram/state";

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

const SCHEMA = `namespace app:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id, onDelete: cascade)
`;

function context(values: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(values));
  return {
    workspaceState: {
      get: vi.fn((key: string) => store.get(key)),
      update: vi.fn(async (key: string, value: unknown) => {
        store.set(key, value);
      }),
    },
    store,
  } as any;
}

function fileDocument(dir: string, text = SCHEMA, name = "schema") {
  const file = join(dir, `${name}.yeti`);
  writeFileSync(file, text);
  const uri = Uri.file(file);
  return { file, uri, document: makeDocument(text, { uri, fileName: file }) };
}

function lastSvg(): string {
  const written = state.writtenFiles.at(-1);
  if (!written) throw new Error("nothing was written");
  return new TextDecoder().decode(written.content);
}

function svgHeight(svg: string): number {
  const match = svg.match(/<svg [^>]*height="(\d+)"/);
  if (!match) throw new Error("SVG has no height");
  return Number(match[1]);
}

function saveDialogOptions() {
  return (vscode.window.showSaveDialog as any).mock.calls.at(-1)![0];
}

beforeEach(() => {
  resetVscodeMock();
});

describe("exportDiagram", () => {
  it("writes the stored layout, colors and collapsed cards to the chosen SVG", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yeti-export-"));
    const { uri, document } = fileDocument(dir);
    const target = Uri.file(join(dir, "users.svg"));
    state.saveDialogResult = target;
    state.configuration.yeti = {
      "diagram.layout": "vertical",
      "diagram.spacing": 100,
      "diagram.notation": "numeric",
      "diagram.symbols": "hidden",
    };

    const ctx = context({
      [positionsKey(uri.toString())]: {
        "entity:app.users": { x: 40, y: 40 },
        "entity:app.posts": { x: 40, y: 260 },
      },
      [collapsedKey(uri.toString())]: ["entity:app.posts"],
      [colorsKey(uri.toString())]: {
        "entity:app.users": "var(--vscode-charts-blue, #6B7CFF)",
      },
    });

    await expect(exportDiagram(ctx, document as any)).resolves.toBe(true);

    expect(state.writtenFiles).toHaveLength(1);
    expect(state.writtenFiles[0]!.uri).toBe(target);
    const svg = lastSvg();
    expect(svg).toContain("<svg");
    expect(svg).toContain(">users</text>");
    expect(svg).toContain(">posts</text>");
    expect(svg).toContain(`fill="#6b7cff"`);
    expect(svg).toContain("<title>hierarchical ER diagram</title>");
    expect(svg).not.toContain(`class="cardinality"`);

    const options = saveDialogOptions();
    expect(options.filters).toEqual({ "SVG image": ["svg"] });
    expect(options.saveLabel).toBe("Export SVG");
    expect(options.defaultUri.fsPath).toBe(join(dir, "schema-vertical.svg"));
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      "Yeti: Exported SVG."
    );
  });

  it("lays out from scratch and stops when the save dialog is cancelled", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yeti-export-"));
    const { document } = fileDocument(dir);
    state.saveDialogResult = undefined;
    state.configuration.yeti = {
      "diagram.layout": "snowflake",
      "diagram.spacing": 120,
    };

    await expect(exportDiagram(context(), document as any)).resolves.toBe(
      false
    );

    expect(state.writtenFiles).toHaveLength(0);
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    const options = saveDialogOptions();
    expect(options.defaultUri.fsPath).toBe(join(dir, "schema-snowflake.svg"));
  });

  it("uses stored positions for manual layouts on untitled documents", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yeti-export-"));
    const target = Uri.file(join(dir, "manual.svg"));
    state.saveDialogResult = target;
    state.configuration.yeti = {
      "diagram.layout": "manual",
      "diagram.spacing": Number.NaN,
      "diagram.notation": "sketch",
      "diagram.symbols": "sometimes",
    };
    const uri = Uri.from({ scheme: "untitled", path: "/schema.yeti" });
    const document = makeDocument(SCHEMA, { uri, fileName: "" });
    const ctx = context({
      [positionsKey(uri.toString())]: {
        "entity:app.users": { x: 50, y: 60 },
      },
    });

    await expect(exportDiagram(ctx, document as any)).resolves.toBe(true);

    const svg = lastSvg();
    expect(svg).toContain(">users</text>");
    expect(svg).toContain(">posts</text>");
    expect(svg).toContain("<title>hierarchical ER diagram</title>");
    expect(svg).toContain(`class="cardinality"`);
    expect(saveDialogOptions().defaultUri).toBeUndefined();
  });

  it("maps every supported layout setting to an algorithm and file name", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yeti-export-"));
    const cases = [
      ["top-down", "hierarchical", "schema-vertical.svg"],
      ["left-right", "hierarchical", "schema-horizontal.svg"],
      ["elk-layered", "radial", "schema-snowflake.svg"],
      ["horizontal", "hierarchical", "schema-horizontal.svg"],
      ["force-directed", "force-directed", "schema-force-directed.svg"],
      ["snowflake", "radial", "schema-snowflake.svg"],
      ["unknown-layout", "radial", "schema-snowflake.svg"],
    ] as const;

    for (const [layout, algorithm, defaultName] of cases) {
      state.saveDialogResult = Uri.file(join(dir, `${layout}.svg`));
      state.configuration.yeti = { "diagram.layout": layout };
      const { document } = fileDocument(dir);

      await expect(exportDiagram(context(), document as any)).resolves.toBe(
        true
      );

      expect(lastSvg()).toContain(`<title>${algorithm} ER diagram</title>`);
      expect(saveDialogOptions().defaultUri.fsPath).toBe(
        join(dir, defaultName)
      );
    }

    expect(state.writtenFiles).toHaveLength(cases.length);
  });

  it("refuses to export non-Yeti documents and schemas without entities", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yeti-export-"));
    state.saveDialogResult = Uri.file(join(dir, "out.svg"));

    const sql = makeDocument("select 1", { languageId: "sql" });
    await expect(exportDiagram(context(), sql as any)).resolves.toBe(false);
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Yeti: Open a Yeti schema or diagram first."
    );

    const empty = makeDocument("namespace app:\n", {
      uri: Uri.from({ scheme: "untitled", path: "/empty.yeti" }),
      fileName: "",
    });
    await expect(exportDiagram(context(), empty as any)).resolves.toBe(false);
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Yeti: This schema has no entities to export."
    );

    expect(state.writtenFiles).toHaveLength(0);
    expect(vscode.window.showSaveDialog).not.toHaveBeenCalled();
  });

  it("increases the rendered diagram as spacing grows and clamps bad values", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yeti-export-"));
    const uri = Uri.from({ scheme: "untitled", path: "/spacing.yeti" });
    const document = makeDocument(SCHEMA, { uri, fileName: "schema.yeti" });

    const heights = new Map<number | string, number>();
    for (const spacing of [10, 24, 80, 200, 500, Number.NaN]) {
      state.writtenFiles = [];
      state.saveDialogResult = Uri.file(join(dir, `spacing-${spacing}.svg`));
      state.configuration.yeti = {
        "diagram.layout": "vertical",
        "diagram.spacing": spacing,
      };
      await expect(exportDiagram(context(), document as any)).resolves.toBe(
        true
      );
      heights.set(Number.isNaN(spacing) ? "nan" : (spacing as number), svgHeight(lastSvg()));
    }

    expect(heights.get(24)!).toBeLessThan(heights.get(80)!);
    expect(heights.get(80)!).toBeLessThan(heights.get(200)!);
    expect(heights.get(10)).toBe(heights.get(24));
    expect(heights.get(500)).toBe(heights.get(200));
    expect(heights.get("nan")).toBe(heights.get(80));
  });
});
