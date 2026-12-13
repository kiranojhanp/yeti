import { describe, it, expect } from "vitest";
import type { Namespace } from "@yeti-org/parse";
import {
  analyze,
  compile,
  compileFromAnalysis,
  DIALECTS,
  isDialect,
} from "../compile";
import { EXAMPLES } from "../examples";
import { sampleSchema } from "../sample";

describe("playground compiler", () => {
  it("compiles every example for PostgreSQL", () => {
    for (const example of EXAMPLES) {
      const result = compile(example.source, "postgres");

      expect(result.diagnostics, example.id).toEqual([]);
      expect(result.sql.length, example.id).toBeGreaterThan(0);
      expect(result.types.length, example.id).toBeGreaterThan(0);
      expect(result.zod.length, example.id).toBeGreaterThan(0);
    }
  });
  it("compiles the sample for every dialect", () => {
    for (const dialect of DIALECTS) {
      const result = compile(sampleSchema, dialect.id);

      if (dialect.id === "postgres") {
        expect(result.diagnostics).toEqual([]);
        expect(result.sql.length).toBeGreaterThan(0);
      } else {
        // Composite types are PostgreSQL-only; SQL is skipped but the other
        // outputs stay available.
        expect(result.diagnostics).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ code: "GENERATE.ERROR" }),
          ])
        );
        expect(result.types.length).toBeGreaterThan(0);
        expect(result.zod.length).toBeGreaterThan(0);
      }
    }
  });

  it("orders examples from basic to advanced", () => {
    expect(EXAMPLES[0]?.id).toBe("minimal");
    expect(EXAMPLES.at(-1)?.id).toBe("kitchen-sink");
    expect(EXAMPLES.map((example) => example.id)).toEqual([
      "minimal",
      "blog",
      "shop",
      "saas",
      "analytics",
      "indexes",
      "kitchen-sink",
    ]);
  });

  it("covers the language surface across examples", () => {
    const all = EXAMPLES.map((example) => example.source).join("\n");
    const features = [
      "namespace",
      "entity",
      "enum",
      "partial ",
      "~timestamps",
      "~publishable",
      "type money =",
      "type address:",
      "view ",
      "sql('''",
      "@map('existing_roles_v')",
      "///",
      "# Start",
      "@note('''",
      'entity "audit log"',
      "namespace reporting",
      "varchar(255)",
      "[]",
      "?",
      "!",
      "@not_null",
      "@null",
      "@pk",
      "@unique",
      "@index",
      "@default",
      "@note",
      "@map",
      "@renamed_from",
      "@primary_key",
      "@check",
      "@unique(map:",
      "type: gin",
      "sort: desc",
      "length: 12",
      "clustered: false",
      "author_id: desc",
      "lower(",
      "where: ",
      "fulltext: true",
      "language: ",
      "@length",
      "@email",
      "@url",
      "@uuid",
      "@regex",
      "@startsWith",
      "@endsWith",
      "@contains",
      "@gt(",
      "@gte(",
      "@lt(",
      "@lte(",
      "@trim",
      "@lower",
      "@upper",
      "@date",
      "@time",
      "@datetime",
      "@phone",
      "@updated_at",
      "@on_create",
      "@on_update",
      "autoincrement()",
      "dbgenerated(",
      "nanoid()",
      "@db.Uuid",
      "@db.JsonB",
      "@db.Text",
      "@db.Timestamptz(",

      "ref PostAuthor:",
      "ref PostTags:",
      "ref OrderCustomer:",
      "ref OrderWarehouse:",
      "ref UserManager:",
      "ref AuditEvent:",
      "as: manager",
      "inverse: reports",
      "inverse: audit_records",
      "shipments.(region_code, warehouse_code)",
      "<>",
      "through:",
      "map: '",

      "@map('ADMIN')",
      "@note('Full access')",
      "@min(",
      "@max(",
      "@between(",
      "@positive",
      "@int",
      "@multipleOf",
      "@in(",
      "@notIn(",
      "@notBlank",
      "@noWhitespace",
      "@equals(",
      "@minItems(",
      "@maxItems(",
      "@nonEmpty",
      "@past",
      "@future",
      "@pastOrPresent",
      "@futureOrPresent",
      "@beforeDate(",
      "@afterDate(",
      "@slug",
      "@hostname",
      "@ipv4",
      "@ipv6",
      "@json",
      "@base64",
      "@hex",
      "@semver",
      "@lowercase",
      "@uppercase",
      "@equalsField(",
      "@compareField(",
      "@afterField(",
      "@beforeField(",
      "@requiredIf(",
      "@exactlyOneOf(",
      "@atLeastOneOf(",
    ];

    for (const feature of features) {
      expect(all, `missing example coverage for ${feature}`).toContain(feature);
    }
  });

  it("emits dialect-specific SQL", () => {
    const schema = `namespace app:\n  entity users:\n    id: integer @pk\n    name: varchar(50)!`;
    const postgres = compile(schema, "postgres").sql;
    const mysql = compile(schema, "mysql").sql;
    const sqlite = compile(schema, "sqlite").sql;
    const mssql = compile(schema, "mssql").sql;

    expect(postgres).toContain('CREATE TABLE "app"."users"');
    expect(mysql).toContain("CREATE TABLE `app`.`users`");
    expect(sqlite).toContain('CREATE TABLE "users"');
    expect(mssql).toContain("CREATE TABLE [app].[users]");
  });

  it("generates TypeScript and Zod output for the sample", () => {
    const result = compile(sampleSchema, "postgres");

    expect(result.types).toContain("export interface Users");
    expect(result.types).toContain("export type Role");
    expect(result.types).toContain("export type Slug = string;");
    expect(result.types).toContain("export interface Address");
    expect(result.types).toContain("export interface PublishedPosts");
    expect(result.types).toContain("readonly title: string;");
    expect(result.types).toContain("posts?: Posts[];");
    expect(result.types).toContain("author?: Users;");
    expect(result.types).toContain("Free-form biography.");
    expect(result.types).toContain("created_at: string;");
    expect(result.zod).toContain("export const Users = z.object(");
    expect(result.zod).toContain(".email()");
    expect(result.zod).toContain(".min(2).max(80)");
    expect(result.zod).toContain("z.enum(");
    expect(result.zod).toContain("created_at: z.string(),");
    expect(result.sql).toContain('CREATE TYPE "app"."address" AS (');
    expect(result.sql).toContain('CREATE TABLE "app"."posts_tags"');
    expect(result.sql).toContain(
      'CREATE VIEW "app"."published_posts" AS SELECT'
    );
  });

  it("reports parse errors and skips output", () => {
    const result = compile(
      "namespace app:\n  entity users:\n    id serial",
      "postgres"
    );

    expect(
      result.diagnostics.some((diagnostic) => diagnostic.severity === "error")
    ).toBe(true);
    expect(result.sql).toBe("");
    expect(result.types).toBe("");
    expect(result.zod).toBe("");
  });

  it("recognises exactly the supported dialects", () => {
    expect(DIALECTS.map((dialect) => dialect.id)).toEqual([
      "postgres",
      "mysql",
      "sqlite",
      "mssql",
    ]);
    expect(DIALECTS.map((dialect) => dialect.file)).toEqual([
      "postgres.sql",
      "mysql.sql",
      "sqlite.sql",
      "mssql.sql",
    ]);

    for (const dialect of DIALECTS) {
      expect(isDialect(dialect.id)).toBe(true);
    }
    for (const value of ["oracle", "Postgres", "", null, undefined, 1, {}]) {
      expect(isDialect(value)).toBe(false);
    }
  });

  it("separates parse and validation diagnostics from generation", () => {
    const analysis = analyze(
      "namespace app:\n  entity users:\n    name: text"
    );

    expect(analysis.ast.map((namespace) => namespace.name)).toEqual(["app"]);
    expect(analysis.diagnostics).toEqual([
      expect.objectContaining({
        severity: "warning",
        code: "VALIDATE.MISSING_PRIMARY_KEY",
      }),
    ]);

    // Warnings are reported but do not blank the generated output.
    const result = compileFromAnalysis(analysis, "postgres");
    expect(result.diagnostics).toEqual(analysis.diagnostics);
    expect(result.sql).toContain('CREATE TABLE "app"."users"');
    expect(result.types).toContain("export interface Users");
  });

  it("caches generated output per analysis and dialect", () => {
    const analysis = analyze(
      "namespace app:\n  entity users:\n    id: serial @pk"
    );

    const postgres = compileFromAnalysis(analysis, "postgres");
    const again = compileFromAnalysis(analysis, "postgres");
    const mysql = compileFromAnalysis(analysis, "mysql");

    expect(again).toBe(postgres);
    expect(mysql).not.toBe(postgres);
    expect(mysql.sql).toContain("CREATE TABLE `app`.`users`");
    expect(compileFromAnalysis(analysis, "mysql")).toBe(mysql);
  });

  it("caches the skipped result for an analysis with errors", () => {
    const analysis = {
      ast: [],
      diagnostics: [
        { message: "boom", severity: "error" as const, code: "PARSE.ERROR" },
      ],
    };

    const first = compileFromAnalysis(analysis, "postgres");
    const second = compileFromAnalysis(analysis, "postgres");

    expect(second).toBe(first);
    expect(first.sql).toBe("");
    expect(first.types).toBe("");
    expect(first.zod).toBe("");
    expect(first.diagnostics).toEqual(analysis.diagnostics);
  });

  it("stringifies non-Error generator failures", () => {
    const throwingNamespace = {
      name: "app",
      get entities(): never {
        throw "generator exploded";
      },
    } as unknown as Namespace;
    const result = compileFromAnalysis(
      { ast: [throwingNamespace], diagnostics: [] },
      "postgres"
    );

    expect(result.sql).toBe("");
    expect(result.types).toBe("");
    expect(result.zod).toBe("");
    expect(result.diagnostics).toEqual([
      {
        message: "SQL: generator exploded",
        severity: "error",
        code: "GENERATE.ERROR",
      },
      {
        message: "TypeScript: generator exploded",
        severity: "error",
        code: "GENERATE.ERROR",
      },
      {
        message: "Zod: generator exploded",
        severity: "error",
        code: "GENERATE.ERROR",
      },
    ]);
  });

  it("turns generator failures into diagnostics", () => {
    const result = compile(
      "namespace app:\n  entity t:\n    tags: text[]",
      "mysql"
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "GENERATE.ERROR",
          severity: "error",
        }),
      ])
    );
    expect(result.sql).toBe("");
    // A dialect-specific SQL failure must not blank the other outputs.
    expect(result.types).toContain("export interface T");
    expect(result.zod).toContain("export const T = z.object(");
  });
});
