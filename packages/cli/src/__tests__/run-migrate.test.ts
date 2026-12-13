import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMigrate } from "../commands/migrate";
import { EXIT } from "../errors";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "yeti-migrate-"));
}

const legacy = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
`;

describe("runMigrate", () => {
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

  it("rejects --write together with --out-file", () => {
    capture();
    const file = join(tempDir(), "schema.yeti");
    writeFileSync(file, legacy);

    expect(runMigrate(file, { write: true, outFile: "out.yeti" })).toBe(
      EXIT.USAGE
    );
    expect(stderr.join("")).toContain("Cannot use --write with --out-file");
  });

  it("rejects --json together with --write or --out-file", () => {
    capture();
    const file = join(tempDir(), "schema.yeti");
    writeFileSync(file, legacy);

    expect(runMigrate(file, { json: true, write: true })).toBe(EXIT.USAGE);
    expect(runMigrate(file, { json: true, outFile: "out.yeti" })).toBe(
      EXIT.USAGE
    );
    expect(stderr.join("")).toContain("Cannot use --json");
  });

  it("reports files that cannot be read", () => {
    capture();

    expect(runMigrate(join(tempDir(), "missing.yeti"))).toBe(EXIT.USAGE);
    expect(stderr.join("")).toContain("Failed to read");
  });

  it("reports parse errors on stderr", () => {
    capture();
    const file = join(tempDir(), "bad.yeti");
    writeFileSync(file, "namespace app:\n  entity");

    expect(runMigrate(file)).toBe(EXIT.FINDINGS);
    expect(stderr.join("")).toContain("PARSE.");
    expect(stdout.join("")).toBe("");
  });

  it("emits parse errors as JSON", () => {
    capture();
    const file = join(tempDir(), "bad.yeti");
    writeFileSync(file, "namespace app:\n  entity");

    expect(runMigrate(file, { json: true })).toBe(EXIT.FINDINGS);
    const payload = JSON.parse(stdout.join(""));
    expect(payload.ok).toBe(false);
    expect(payload.errors.length).toBeGreaterThan(0);
  });

  it("emits a JSON summary", () => {
    capture();
    const file = join(tempDir(), "schema.yeti");
    writeFileSync(file, legacy);

    expect(runMigrate(file, { json: true })).toBe(EXIT.OK);
    const payload = JSON.parse(stdout.join(""));
    expect(payload).toMatchObject({
      ok: true,
      changed: true,
      migrated: 1,
      errors: [],
    });
    expect(payload.code).toContain("ref posts.author_id > users.id");
  });

  it("writes in place only when the source changed", () => {
    capture();
    const dir = tempDir();
    const file = join(dir, "schema.yeti");
    writeFileSync(file, legacy);

    expect(runMigrate(file, { write: true })).toBe(EXIT.OK);
    expect(readFileSync(file, "utf8")).toContain("ref posts.author_id");
    expect(stdout.join("")).toContain("migrated 1, skipped 0");

    stdout.length = 0;
    expect(runMigrate(file, { write: true })).toBe(EXIT.OK);
    expect(stdout.join("")).toContain("migrated 0, skipped 0");
  });

  it("writes to --out-file and reports the summary on stderr", () => {
    capture();
    const file = join(tempDir(), "schema.yeti");
    writeFileSync(file, legacy);
    const outFile = join(tempDir(), "out.yeti");

    expect(runMigrate(file, { outFile })).toBe(EXIT.OK);
    expect(readFileSync(outFile, "utf8")).toContain(
      "ref posts.author_id > users.id"
    );
    expect(stderr.join("")).toContain("migrated 1, skipped 0");
    expect(stdout.join("")).toBe("");
  });

  it("prints migrated source and skip warnings by default", () => {
    capture();
    const file = join(tempDir(), "schema.yeti");
    writeFileSync(
      file,
      `namespace app:
  entity users:
    id: serial @pk
    friends: users[]
    friend_of: users[]
`
    );

    expect(runMigrate(file)).toBe(EXIT.OK);
    expect(stdout.join("")).toContain("namespace app:");
    expect(stderr.join("")).toContain("unsupported-relation");
  });
});
