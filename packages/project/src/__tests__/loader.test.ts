import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject } from "../loader";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "yeti-project-"));
}

describe("multi-file projects", () => {
  it("merges imported namespaces", () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, "base.yeti"),
      `namespace app:
  entity users:
    id: serial @pk
`
    );
    writeFileSync(
      join(dir, "main.yeti"),
      `use * from './base'

namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
`
    );

    const { ast, errors } = loadProject(join(dir, "main.yeti"));

    expect(errors).toEqual([]);
    expect(ast).toHaveLength(1);
    expect(ast[0]?.entities.map((entity) => entity.name).sort()).toEqual([
      "posts",
      "users",
    ]);
  });

  it("resolves nested imports and extensionless paths", () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, "base.yeti"),
      `namespace app:
  entity users:
    id: serial @pk
`
    );
    writeFileSync(
      join(dir, "mid.yeti"),
      `use * from './base'
namespace app:
  entity posts:
    id: serial @pk
`
    );
    writeFileSync(
      join(dir, "main.yeti"),
      `import './mid'
namespace app:
  entity comments:
    id: serial @pk
`
    );

    const { ast, errors } = loadProject(join(dir, "main.yeti"));

    expect(errors).toEqual([]);
    expect(ast[0]?.entities.map((entity) => entity.name).sort()).toEqual([
      "comments",
      "posts",
      "users",
    ]);
  });

  it("reports missing imports with a location", () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, "main.yeti"),
      `use * from './missing'

namespace app:
  entity t:
    id: serial @pk
`
    );

    const { errors } = loadProject(join(dir, "main.yeti"));
    const missing = errors.find(
      (error) => error.code === "PROJECT.IMPORT_NOT_FOUND"
    );

    expect(missing).toBeDefined();
    expect(missing?.loc?.startLine).toBe(1);
    expect(missing?.loc?.file).toBe(join(dir, "main.yeti"));
  });

  it("detects import cycles", () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, "a.yeti"),
      `use * from './b'
namespace app:
  entity a:
    id: serial @pk
`
    );
    writeFileSync(
      join(dir, "b.yeti"),
      `use * from './a'
namespace app:
  entity b:
    id: serial @pk
`
    );

    const { errors } = loadProject(join(dir, "a.yeti"));

    expect(errors.some((error) => error.code === "PROJECT.IMPORT_CYCLE")).toBe(
      true
    );
  });

  it("keeps the source file on imported parse errors", () => {
    const dir = tempDir();
    const bad = join(dir, "bad.yeti");
    writeFileSync(
      bad,
      `namespace app:
  entity t:
    x: ;;;
`
    );
    writeFileSync(join(dir, "main.yeti"), `use * from './bad'\n`);

    const { errors } = loadProject(join(dir, "main.yeti"));
    const lexerError = errors.find(
      (error) => error.code === "PARSE.LEXER_ERROR"
    );

    expect(lexerError).toBeDefined();
    expect(lexerError?.loc?.file).toBe(bad);
  });

  it("uses provided contents for the entry file", () => {
    const dir = tempDir();
    const main = join(dir, "main.yeti");
    writeFileSync(
      main,
      `namespace app:
  entity saved:
    id: serial @pk
`
    );

    const { ast, errors } = loadProject(main, {
      readFile: (file) =>
        file === main
          ? `namespace app:
  entity unsaved:
    id: serial @pk
`
          : undefined,
    });

    expect(errors).toEqual([]);
    expect(ast[0]?.entities[0]?.name).toBe("unsaved");
    expect(ast[0]?.entities[0]?.loc?.file).toBe(main);
  });

  it("annotates views, partials, types, refs, and enum values with their file", () => {
    const dir = tempDir();
    const main = join(dir, "main.yeti");
    writeFileSync(
      main,
      `namespace app:
  enum role:
    admin
  partial audit:
    created_at: timestamp
  type address:
    street: text!
  view active:
    sql('SELECT 1')
  ref SelfRef: users.id > users.id
  entity users:
    id: serial @pk
`
    );

    const { ast, errors } = loadProject(main);
    const namespace = ast[0];

    expect(errors).toEqual([]);
    expect(namespace?.views?.[0]?.loc?.file).toBe(main);
    expect(namespace?.partials?.[0]?.loc?.file).toBe(main);
    expect(namespace?.types?.[0]?.loc?.file).toBe(main);
    expect(namespace?.refs?.[0]?.loc?.file).toBe(main);
    expect(namespace?.enums[0]?.valueLocs?.[0]?.file).toBe(main);
  });
});
