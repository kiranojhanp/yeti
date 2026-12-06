import { describe, it, expect } from "vitest";
import { compile, DIALECTS } from "../compile";
import { sampleSchema } from "../sample";

describe("playground compiler", () => {
  it("compiles the sample for every dialect", () => {
    for (const dialect of DIALECTS) {
      const result = compile(sampleSchema, dialect.id);

      expect(result.diagnostics).toEqual([]);
      expect(result.sql.length).toBeGreaterThan(0);
    }
  });

  it("emits dialect-specific SQL", () => {
    const postgres = compile(sampleSchema, "postgres").sql;
    const mysql = compile(sampleSchema, "mysql").sql;
    const sqlite = compile(sampleSchema, "sqlite").sql;
    const mssql = compile(sampleSchema, "mssql").sql;

    expect(postgres).toContain('CREATE TABLE "app"."users"');
    expect(mysql).toContain("CREATE TABLE `app`.`users`");
    expect(sqlite).toContain('CREATE TABLE "users"');
    expect(mssql).toContain("CREATE TABLE [app].[users]");
  });

  it("generates TypeScript and Zod output for the sample", () => {
    const result = compile(sampleSchema, "postgres");

    expect(result.types).toContain("export interface Users");
    expect(result.types).toContain("export type Role");
    expect(result.types).toContain("Free-form biography.");
    expect(result.types).toContain("created_at: string;");
    expect(result.zod).toContain("export const Users = z.object(");
    expect(result.zod).toContain(".email()");
    expect(result.zod).toContain(".min(2).max(80)");
    expect(result.zod).toContain("z.enum(");
    expect(result.zod).toContain("created_at: z.string(),");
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
    expect(result.types).toBe("");
    expect(result.zod).toBe("");
  });
});
