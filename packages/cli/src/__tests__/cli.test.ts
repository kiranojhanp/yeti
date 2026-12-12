import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";

const cli = join(process.cwd(), "dist", "index.js");

function run(args: string[]) {
  const result = spawnSync("node", [cli, ...args], { encoding: "utf8" });

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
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

  it("generates MySQL SQL", () => {
    const result = run(["generate", schema, "--dialect", "mysql"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("CREATE TABLE `app`.`users`");
  });

  it("generates SQL Server SQL", () => {
    const result = run(["generate", schema, "--dialect", "mssql"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("CREATE TABLE [app].[users]");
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

  it("returns exit code 3 for semantic errors", () => {
    const bad = join(dir, "semantic.yeti");
    writeFileSync(
      bad,
      `namespace app:
  entity t:
    id: serial @pk
  entity t:
    id: serial @pk
`
    );

    const result = run(["validate", bad]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("VALIDATE.DUPLICATE_ENTITY");
  });

  it("blocks generation on semantic errors", () => {
    const bad = join(dir, "fk.yeti");
    writeFileSync(
      bad,
      `namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
`
    );

    const result = run(["generate", bad]);

    expect(result.status).toBe(3);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("VALIDATE.UNKNOWN_FK_TARGET");
  });

  it("warns but still exits 0 when only warnings exist", () => {
    const warn = join(dir, "warn.yeti");
    writeFileSync(
      warn,
      `namespace app:
  entity t:
    name: varchar
`
    );

    const result = run(["validate", warn]);

    expect(result.status).toBe(0);
    expect(result.stderr).toContain("VALIDATE.MISSING_PRIMARY_KEY");
  });

  it("prints the AST as JSON", () => {
    const result = run(["parse", schema]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)[0].name).toBe("app");
  });

  it("rejects unknown dialects with the usage exit code", () => {
    const result = run(["generate", schema, "--dialect", "oracle"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Unsupported dialect");
  });

  it("exposes the lsp command", () => {
    const result = run(["--help"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("lsp");
  });
});

describe("yeti types", () => {
  it("generates TypeScript types", () => {
    const result = run(["types", schema]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("export interface Users {");
    expect(result.stdout).toContain("id: number;");
  });

  it("generates Zod schemas", () => {
    const result = run(["types", schema, "--zod"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('import { z } from "zod";');
    expect(result.stdout).toContain("export const Users = z.object({");
  });

  it("writes generated types to a file", () => {
    const out = join(dir, "types.ts");
    const result = run(["types", schema, "-o", out]);

    expect(result.status).toBe(0);
    expect(readFileSync(out, "utf8")).toContain("export interface Users");
  });

  it("returns exit code 3 for invalid relationship names", () => {
    const bad = join(dir, "types-bad-ref.yeti");
    writeFileSync(
      bad,
      `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id [as: "bad-name"]
`
    );

    const result = run(["types", bad]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("VALIDATE.INVALID_RELATION_PROPERTY_NAME");
  });

  it("reports collisions introduced by partials", () => {
    const bad = join(dir, "types-partial-collision.yeti");
    writeFileSync(
      bad,
      `namespace app:
  entity users:
    id: serial @pk
  partial authored:
    author: text
  entity posts:
    id: serial @pk
    author_id: integer!
    ~authored
  ref posts.author_id > users.id
`
    );

    const result = run(["types", bad]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("VALIDATE.RELATION_PROPERTY_COLLISION");
  });

  it("returns exit code 3 for invalid schemas", () => {
    const bad = join(dir, "types-bad.yeti");
    writeFileSync(
      bad,
      `namespace app:
  entity t:
    id: serial @pk
  entity t:
    id: serial @pk
`
    );

    const result = run(["types", bad]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("VALIDATE.DUPLICATE_ENTITY");
  });
});

describe("yeti migrate refs", () => {
  const legacySchema = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
`;

  function writeLegacy(name: string, source: string): string {
    const file = join(dir, name);
    writeFileSync(file, source);
    return file;
  }

  it("prints migrated source", () => {
    const file = writeLegacy("migrate-print.yeti", legacySchema);
    const result = run(["migrate", "refs", file]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("ref posts.author_id > users.id");
    expect(result.stdout).not.toContain("@fk");
  });

  it("rewrites the input with --write", () => {
    const file = writeLegacy("migrate-write.yeti", legacySchema);
    const result = run(["migrate", "refs", file, "--write"]);

    expect(result.status).toBe(0);
    const source = readFileSync(file, "utf8");
    expect(source).toContain("ref posts.author_id > users.id");
    expect(source).not.toContain("@fk");
  });

  it("writes to -o without touching the input", () => {
    const file = writeLegacy("migrate-out.yeti", legacySchema);
    const out = join(dir, "migrate-out-result.yeti");
    const result = run(["migrate", "refs", file, "-o", out]);

    expect(result.status).toBe(0);
    expect(readFileSync(out, "utf8")).toContain(
      "ref posts.author_id > users.id"
    );
    expect(readFileSync(file, "utf8")).toContain("@fk");
  });

  it("reports skipped declarations in JSON", () => {
    const file = writeLegacy(
      "migrate-skip.yeti",
      `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author: users
`
    );
    const result = run(["migrate", "refs", file, "--json"]);
    const payload = JSON.parse(result.stdout);

    expect(result.status).toBe(0);
    expect(payload.migrated).toBe(0);
    expect(payload.skipped[0].reason).toBe("logical-only");
  });

  it("returns exit code 3 for parse errors", () => {
    const file = writeLegacy("migrate-bad.yeti", "namespace app:\n  entity");
    const result = run(["migrate", "refs", file, "--json"]);
    const payload = JSON.parse(result.stdout);

    expect(result.status).toBe(3);
    expect(payload.ok).toBe(false);
    expect(payload.errors.length).toBeGreaterThan(0);
  });

  it("rejects --json with --write or -o", () => {
    const file = writeLegacy("migrate-flags.yeti", legacySchema);

    const withWrite = run(["migrate", "refs", file, "--json", "--write"]);
    expect(withWrite.status).toBe(2);
    expect(withWrite.stderr).toContain("Cannot use --json");

    const withOut = run([
      "migrate",
      "refs",
      file,
      "--json",
      "-o",
      join(dir, "unused.yeti"),
    ]);
    expect(withOut.status).toBe(2);
    expect(withOut.stderr).toContain("Cannot use --json");
  });
});

describe("plugins", () => {
  const pluginDir = mkdtempSync(join(tmpdir(), "yeti-cli-plugins-"));

  const transformPlugin = join(pluginDir, "transform.mjs");
  writeFileSync(
    transformPlugin,
    `export default {
  name: "add-created-at",
  transformAst(ast) {
    for (const namespace of ast) {
      for (const entity of namespace.entities) {
        if (!entity.fields.some((field) => field.name === "created_at")) {
          entity.fields.push({
            name: "created_at",
            type: "timestamp",
            nullability: "not_null",
            attributes: [
              { name: "default", params: ["now()"], paramKinds: ["expression"] }
            ]
          });
        }
      }
    }
  }
};`
  );

  const validatePlugin = join(pluginDir, "validate.mjs");
  writeFileSync(
    validatePlugin,
    `export default {
  name: "plugin-check",
  validate() {
    return [
      { message: "Plugin says no", severity: "error", code: "PLUGIN.NO" }
    ];
  }
};`
  );

  const generatePlugin = join(pluginDir, "generate.mjs");
  writeFileSync(
    generatePlugin,
    `export default {
  name: "extra-sql",
  generate({ sql }) {
    return sql + "\\n-- extra";
  }
};`
  );

  it("transforms ASTs during generation", () => {
    const result = run(["generate", schema, "--plugin", transformPlugin]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      '"created_at" TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL'
    );
  });

  it("includes plugin diagnostics in validation", () => {
    const result = run(["validate", schema, "--plugin", validatePlugin]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("PLUGIN.NO");
  });

  it("applies generation plugins", () => {
    const result = run(["generate", schema, "--plugin", generatePlugin]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("-- extra");
  });

  it("applies plugins to generated TypeScript types", () => {
    const result = run(["types", schema, "--plugin", transformPlugin]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("created_at: string;");
  });
});

describe("yeti format", () => {
  it("prints formatted output", () => {
    const file = join(dir, "format.yeti");
    writeFileSync(
      file,
      `namespace app:
  entity users:
    id:serial @pk
`
    );

    const result = run(["format", file]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("id: serial @pk");
  });

  it("checks formatting", () => {
    const file = join(dir, "format-check.yeti");
    writeFileSync(
      file,
      `namespace app:
  entity users:
    id:serial @pk
`
    );

    const result = run(["format", file, "--check"]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("not formatted");
  });

  it("writes formatted output in place", () => {
    const file = join(dir, "format-write.yeti");
    writeFileSync(
      file,
      `namespace app:
  entity users:
    id:serial @pk
`
    );

    const result = run(["format", file, "--write"]);

    expect(result.status).toBe(0);
    expect(readFileSync(file, "utf8")).toContain("id: serial @pk");

    const check = run(["format", file, "--check"]);
    expect(check.status).toBe(0);
  });
});

describe("multi-file schemas", () => {
  it("generates from imported files", () => {
    const projectDir = mkdtempSync(join(tmpdir(), "yeti-cli-project-"));
    writeFileSync(
      join(projectDir, "base.yeti"),
      `namespace app:
  entity users:
    id: serial @pk
`
    );

    const main = join(projectDir, "main.yeti");
    writeFileSync(
      main,
      `use * from './base'

namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
`
    );

    const result = run(["generate", main]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('CREATE TABLE "app"."users"');
    expect(result.stdout).toContain('CREATE TABLE "app"."posts"');
  });

  it("reports imported-file diagnostics with the source path", () => {
    const projectDir = mkdtempSync(join(tmpdir(), "yeti-cli-project-"));
    const bad = join(projectDir, "bad.yeti");
    writeFileSync(
      bad,
      `namespace app:
  entity t:
    x: ;;;
`
    );

    const main = join(projectDir, "main.yeti");
    writeFileSync(main, `use * from './bad'\n`);

    const result = run(["validate", main]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain(bad);
    expect(result.stderr).toContain("PARSE.LEXER_ERROR");
  });
});

describe("yeti pull", () => {
  function createDatabase() {
    const dbPath = join(
      dir,
      `pull-${Math.random().toString(36).slice(2)}.sqlite`
    );
    const db = new Database(dbPath);
    db.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE
      );
    `);
    db.close();
    return dbPath;
  }

  it("introspects a SQLite database", () => {
    const dbPath = createDatabase();
    const out = join(dir, "pulled.yeti");

    const result = run([
      "pull",
      "--dialect",
      "sqlite",
      "--path",
      dbPath,
      "-o",
      out,
    ]);

    expect(result.status).toBe(0);

    const source = readFileSync(out, "utf8");
    expect(source).toContain("namespace main:");
    expect(source).toContain("id: serial @pk");
    expect(source).toContain("email: text! @unique");
  });

  it("emits the AST as JSON", () => {
    const dbPath = createDatabase();
    const result = run([
      "pull",
      "--dialect",
      "sqlite",
      "--path",
      dbPath,
      "--json",
    ]);

    expect(result.status).toBe(0);
    const ast = JSON.parse(result.stdout);
    expect(ast[0].name).toBe("main");
  });

  it("requires a SQLite path", () => {
    const result = run(["pull", "--dialect", "sqlite"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("requires --path");
  });

  it("requires a MySQL url", () => {
    const result = run(["pull", "--dialect", "mysql"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("requires --url");
  });

  it("requires a SQL Server url", () => {
    const result = run(["pull", "--dialect", "mssql"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("requires --url");
  });
});

describe("yeti diff", () => {
  const oldSchema = join(dir, "diff-old.yeti");
  const newSchema = join(dir, "diff-new.yeti");

  writeFileSync(
    oldSchema,
    `namespace app:
  entity users:
    id: serial @pk
`
  );
  writeFileSync(
    newSchema,
    `namespace app:
  entity users:
    id: serial @pk
    email: varchar
`
  );

  it("emits additive changes", () => {
    const result = run(["diff", oldSchema, newSchema]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('ADD COLUMN "email"');
  });

  it("refuses destructive changes by default", () => {
    const destructiveOld = join(dir, "diff-destructive-old.yeti");
    const destructiveNew = join(dir, "diff-destructive-new.yeti");

    writeFileSync(
      destructiveOld,
      `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
`
    );
    writeFileSync(
      destructiveNew,
      `namespace app:
  entity users:
    id: serial @pk
`
    );

    const result = run(["diff", destructiveOld, destructiveNew]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("Refusing destructive changes");
  });

  it("includes destructive changes with --allow-destructive", () => {
    const destructiveOld = join(dir, "diff-destructive-old.yeti");
    const destructiveNew = join(dir, "diff-destructive-new.yeti");

    const result = run([
      "diff",
      destructiveOld,
      destructiveNew,
      "--allow-destructive",
    ]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('DROP TABLE "app"."posts"');
  });

  it("wraps output in a transaction", () => {
    const result = run(["diff", oldSchema, newSchema, "--transaction"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("BEGIN;");
    expect(result.stdout).toContain("COMMIT;");
  });

  it("diffs SQLite schemas", () => {
    const sqliteOld = join(dir, "diff-sqlite-old.yeti");
    const sqliteNew = join(dir, "diff-sqlite-new.yeti");

    writeFileSync(
      sqliteOld,
      `namespace main:
  entity users:
    id: serial @pk
`
    );
    writeFileSync(
      sqliteNew,
      `namespace main:
  entity users:
    id: serial @pk
    email: text
`
    );

    const result = run(["diff", sqliteOld, sqliteNew, "--dialect", "sqlite"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      'ALTER TABLE "users" ADD COLUMN "email" TEXT;'
    );
    expect(result.stdout).not.toContain('"main".');
  });
});
