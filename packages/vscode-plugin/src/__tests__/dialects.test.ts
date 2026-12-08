import { YetiParser } from "@yeti-org/parse";
import { describe, expect, it } from "vitest";
import { DIALECTS, DIALECT_LABELS, generateSQL, isDialect } from "../dialects";

const source = `namespace app:
  entity users:
    id: integer @pk
    email: text!
    active: boolean! @default(true)

  entity posts:
    id: integer @pk
    author_id: integer! @fk(> app.users.id, onDelete: cascade)
    title: text!
`;

const ast = new YetiParser(source).parse().ast;

describe("generateSQL", () => {
  for (const dialect of DIALECTS) {
    it(`generates SQL for ${dialect}`, () => {
      const sql = generateSQL(ast, dialect);

      expect(sql).toContain("CREATE TABLE");
      expect(sql).toContain("users");
      expect(sql).toContain("posts");
    });
  }
});

describe("dialect helpers", () => {
  it("accepts every supported dialect", () => {
    for (const dialect of DIALECTS) {
      expect(isDialect(dialect)).toBe(true);
    }
  });

  it("rejects unknown values", () => {
    for (const value of ["oracle", "", null, undefined, 1, {}]) {
      expect(isDialect(value)).toBe(false);
    }
  });

  it("has a label for every dialect", () => {
    for (const dialect of DIALECTS) {
      expect(DIALECT_LABELS[dialect]).toBeTruthy();
    }
  });
});
