import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

const schema = `
/// Application users.
entity users:
  id: serial @pk
  /// Login email.
  email: varchar
  /// Display name.
  name: text @note('Explicit name note')
`;

describe("PostgreSQL doc comments", () => {
  it("emits comments for doc comments and prefers @note", () => {
    const { ast, errors } = new YetiParser(`namespace app:\n${schema}`).parse();
    expect(errors).toEqual([]);

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain(
      `COMMENT ON TABLE "app"."users" IS 'Application users.';`
    );
    expect(sql).toContain(
      `COMMENT ON COLUMN "app"."users"."email" IS 'Login email.';`
    );
    expect(sql).toContain(
      `COMMENT ON COLUMN "app"."users"."name" IS 'Explicit name note';`
    );
  });
});
