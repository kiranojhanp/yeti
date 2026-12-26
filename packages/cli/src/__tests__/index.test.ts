import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { createProgram } from "../index";
import { runLsp } from "../commands/lsp";

vi.mock("../commands/lsp", () => ({ runLsp: vi.fn() }));

function tempDir() {
  return mkdtempSync(join(tmpdir(), "yeti-index-"));
}

const valid = `namespace app:
  entity users:
    id: serial @pk
`;

function schemaFile(source = valid) {
  const file = join(tempDir(), "schema.yeti");
  writeFileSync(file, source);
  return file;
}

const stdout: string[] = [];
const stderr: string[] = [];

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
    stdout.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
    stderr.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  stdout.length = 0;
  stderr.length = 0;
  process.exitCode = 0;
});

async function run(args: string[]): Promise<number> {
  process.exitCode = 0;
  const program = createProgram();
  program.exitOverride();
  try {
    await program.parseAsync(["node", "yeti", ...args]);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "commander.helpDisplayed"
    ) {
      return 0;
    }
    throw error;
  }
  return process.exitCode ?? 0;
}

describe("createProgram", () => {
  it("registers metadata and help", async () => {
    const program = createProgram();

    expect(program.name()).toBe("yeti");
    expect(program.version()).toBe("0.0.6");
    expect(program.commands.map((command) => command.name())).toEqual([
      "generate",
      "validate",
      "parse",
      "types",
      "lsp",
      "format",
      "migrate",
      "pull",
      "diff",
    ]);

    expect(await run(["--help"])).toBe(0);
    expect(stdout.join("")).toContain("Generate SQL from Yeti schemas");
  });

  it("runs generate", async () => {
    expect(await run(["generate", schemaFile()])).toBe(0);
    expect(stdout.join("")).toContain('CREATE TABLE "app"."users"');
  });

  it("runs validate", async () => {
    expect(await run(["validate", schemaFile()])).toBe(0);
    expect(stdout.join("")).toContain(": OK");
  });

  it("runs parse", async () => {
    expect(await run(["parse", schemaFile()])).toBe(0);
    expect(JSON.parse(stdout.join(""))[0].name).toBe("app");
  });

  it("runs types", async () => {
    expect(await run(["types", schemaFile(), "--zod"])).toBe(0);
    expect(stdout.join("")).toContain("z.object");
  });

  it("runs the lsp command", async () => {
    expect(await run(["lsp"])).toBe(0);
    expect(runLsp).toHaveBeenCalledTimes(1);
  });

  it("runs format", async () => {
    const file = schemaFile(`namespace app:\n  entity users:\n    id:serial @pk\n`);
    expect(await run(["format", file, "--write"])).toBe(0);
    expect(stdout.join("")).toBe("");
  });

  it("runs migrate refs", async () => {
    const file = join(tempDir(), "legacy.yeti");
    writeFileSync(
      file,
      `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
`
    );

    expect(await run(["migrate", "refs", file, "--json"])).toBe(0);
    expect(JSON.parse(stdout.join("")).migrated).toBe(1);
  });

  it("runs pull against SQLite", async () => {
    const dbPath = join(tempDir(), "pull.sqlite");
    const db = new Database(dbPath);
    db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL);");
    db.close();

    expect(await run(["pull", "--dialect", "sqlite", "--path", dbPath])).toBe(
      0
    );
    expect(stdout.join("")).toContain("namespace main:");
  });

  it("runs diff", async () => {
    const file = schemaFile();
    expect(await run(["diff", file, file])).toBe(0);
    expect(stdout.join("")).toContain("No schema changes detected");
  });

  it("collects repeated plugin flags", async () => {
    expect(
      await run([
        "validate",
        schemaFile(),
        "--plugin",
        "./missing-a.mjs",
        "--plugin",
        "./missing-b.mjs",
      ])
    ).toBe(1);
  });

  it("runs as the CLI entrypoint", async () => {
    const originalArgv = process.argv;
    const originalExit = process.exit;
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    process.argv = [
      process.execPath,
      fileURLToPath(new URL("../index.ts", import.meta.url)),
      "--version",
    ];

    vi.resetModules();
    try {
      await import("../index");
      expect(stdout.join("")).toContain("0.0.6");
    } finally {
      process.argv = originalArgv;
      process.exit = originalExit;
      exitSpy.mockRestore();
    }
  });

  it("runs when invoked through a symlinked bin", async () => {
    const originalArgv = process.argv;
    const originalExit = process.exit;
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    const link = join(tempDir(), "yeti");
    symlinkSync(fileURLToPath(new URL("../index.ts", import.meta.url)), link);
    process.argv = [process.execPath, link, "--version"];

    vi.resetModules();
    try {
      await import("../index");
      expect(stdout.join("")).toContain("0.0.6");
    } finally {
      process.argv = originalArgv;
      process.exit = originalExit;
      exitSpy.mockRestore();
    }
  });

  it("does not run without an entry argument", async () => {
    const originalArgv = process.argv;
    process.argv = [];
    vi.resetModules();
    try {
      await import("../index");
      expect(stdout.join("")).toBe("");
    } finally {
      process.argv = originalArgv;
    }
  });

  it("fails for unknown commands", async () => {
    await expect(run(["nope"])).rejects.toThrow("unknown command");
  });
});
