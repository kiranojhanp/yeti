import { afterEach, describe, expect, it, vi } from "vitest";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectDiagnostics, hasErrors, reportDiagnostics } from "../diagnostics";
import { DIALECTS, generateSQL, isDialect } from "../generators";
import { parseSchemaFile, writeOutput } from "../io";
import { loadPlugins } from "../plugins";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "yeti-cli-unit-"));
}

const valid = `namespace app:
  entity users:
    id: serial @pk
`;

describe("diagnostics helpers", () => {
  const stdout: string[] = [];
  const stderr: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    stdout.length = 0;
    stderr.length = 0;
  });

  function capture() {
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
      stdout.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
      stderr.push(String(chunk));
      return true;
    });
  }

  it("combines parse errors, extra errors, and validation results", () => {
    const ast = parseSchemaFile(
      (() => {
        const file = join(tempDir(), "schema.yeti");
        writeFileSync(file, valid);
        return file;
      })()
    ).ast;
    const diagnostics = collectDiagnostics(
      ast,
      [
        {
          message: "parse",
          severity: "error",
          code: "PARSE.X",
        },
      ],
      [
        {
          message: "plugin",
          severity: "warning",
          code: "PLUGIN.X",
        },
      ]
    );

    expect(diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      "PARSE.X",
      "PLUGIN.X",
    ]);
    expect(hasErrors(diagnostics)).toBe(true);
    expect(
      hasErrors([{ message: "warn", severity: "warning" }])
    ).toBe(false);
  });

  it("reports diagnostics as text", () => {
    capture();
    reportDiagnostics("entry.yeti", [
      {
        message: "bad",
        severity: "error",
        code: "PARSE.X",
        loc: {
          startLine: 1,
          startColumn: 1,
          endLine: 1,
          endColumn: 2,
        },
      },
    ]);

    expect(stderr.join("")).toContain("entry.yeti:1:1: error [PARSE.X]: bad");
    expect(stdout.join("")).toBe("");
  });

  it("reports diagnostics as JSON", () => {
    capture();
    reportDiagnostics("entry.yeti", [
      { message: "warn", severity: "warning" },
    ], true);

    expect(JSON.parse(stdout.join(""))).toEqual({
      ok: true,
      errors: [{ message: "warn", severity: "warning" }],
    });
  });
});

describe("generators", () => {
  it("recognizes supported dialects", () => {
    expect(DIALECTS).toEqual(["postgres", "sqlite", "mysql", "mssql"]);
    expect(isDialect("postgres")).toBe(true);
    expect(isDialect("oracle")).toBe(false);
  });

  it("generates SQL for every dialect", async () => {
    const file = join(tempDir(), "schema.yeti");
    writeFileSync(file, valid);
    const ast = parseSchemaFile(file).ast;

    expect(await generateSQL(ast, "postgres")).toContain(
      'CREATE TABLE "app"."users"'
    );
    expect(await generateSQL(ast, "sqlite")).toContain(
      'CREATE TABLE "users"'
    );
    expect(await generateSQL(ast, "mysql")).toContain(
      "CREATE TABLE `app`.`users`"
    );
    expect(await generateSQL(ast, "mssql")).toContain(
      "CREATE TABLE [app].[users]"
    );
  });
});

describe("io helpers", () => {
  const stdout: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    stdout.length = 0;
  });

  it("parses a schema file and returns diagnostics", () => {
    const file = join(tempDir(), "bad.yeti");
    writeFileSync(file, "namespace app:\n  entity t:\n    x: ;;;");

    const result = parseSchemaFile(file);

    expect(result.errors.length).toBeGreaterThan(0);
    expect(Array.isArray(result.ast)).toBe(true);
  });

  it("writes to stdout or a file", () => {
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
      stdout.push(String(chunk));
      return true;
    });
    writeOutput("hello");
    expect(stdout.join("")).toBe("hello");

    const out = join(tempDir(), "out.txt");
    writeOutput("world", out);
    expect(readFileSync(out, "utf8")).toBe("world");
  });
});

describe("plugin loading", () => {
  it("returns no plugins for an omitted list", async () => {
    expect(await loadPlugins(undefined)).toEqual([]);
  });

  it("loads relative, absolute, default, named, and array exports", async () => {
    const dir = tempDir();
    const relative = join(dir, "default.mjs");
    writeFileSync(
      relative,
      `export default { name: "default-plugin" };`
    );
    const named = join(dir, "named.mjs");
    writeFileSync(named, `export const plugin = { name: "named-plugin" };`);
    const array = join(dir, "array.mjs");
    writeFileSync(
      array,
      `export default [{ name: "one" }, { name: "two" }];`
    );

    const plugins = await loadPlugins(
      ["./default.mjs", named, "./array.mjs"],
      dir
    );

    expect(plugins.map((plugin) => plugin.name)).toEqual([
      "default-plugin",
      "named-plugin",
      "one",
      "two",
    ]);
  });

  it("rejects modules without a plugin object", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "empty.mjs"), `export default 42;`);

    await expect(loadPlugins(["./empty.mjs"], dir)).rejects.toThrow(
      'must export a plugin object with a "name" property'
    );
  });

  it("resolves bare specifiers through the runtime resolver", async () => {
    await expect(loadPlugins(["node:path"])).rejects.toThrow(
      'must export a plugin object with a "name" property'
    );
  });
});
