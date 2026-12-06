import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = join(process.cwd(), "src", "index.ts");

function run(args: string[]) {
  try {
    const stdout = execFileSync("bun", [cli, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout, stderr: "" };
  } catch (error: any) {
    return {
      status: typeof error.status === "number" ? error.status : 1,
      stdout: error.stdout?.toString() ?? "",
      stderr: error.stderr?.toString() ?? "",
    };
  }
}

const dir = mkdtempSync(join(tmpdir(), "yeti-cli-"));
const schema = join(dir, "schema.yeti");
writeFileSync(
  schema,
  `namespace app:
  entity users:
    id: serial @pk
    email: varchar @unique
`
);

describe("yeti CLI", () => {
  it("generates PostgreSQL SQL", () => {
    const result = run(["generate", schema]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('CREATE TABLE "app"."users"');
  });

  it("generates SQLite SQL to a file", () => {
    const out = join(dir, "schema.sql");
    const result = run(["generate", schema, "--dialect", "sqlite", "-o", out]);

    expect(result.status).toBe(0);
    expect(readFileSync(out, "utf8")).toContain("PRAGMA foreign_keys = ON;");
  });

  it("validates a schema", () => {
    const result = run(["validate", schema]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("OK");
  });

  it("returns exit code 3 for parse errors", () => {
    const bad = join(dir, "bad.yeti");
    writeFileSync(bad, "namespace app:\n  entity t:\n    x: ;;;");

    const result = run(["validate", bad]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("PARSE.LEXER_ERROR");
  });

  it("prints the AST as JSON", () => {
    const result = run(["parse", schema]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)[0].name).toBe("app");
  });

  it("rejects unknown dialects with the usage exit code", () => {
    const result = run(["generate", schema, "--dialect", "mysql"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Unsupported dialect");
  });
});
