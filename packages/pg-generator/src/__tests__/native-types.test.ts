import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "../index";

const schema = `
namespace app:
  entity t:
    id: serial @pk
    name: text @db.VarChar(100)
    created_at: timestamp @db.Timestamptz(3)
    price: decimal(10, 2) @db.Decimal(12, 4)
`;

describe("PostgreSQL native types", () => {
  it("uses the native type and its arguments", () => {
    const { ast, errors } = new YetiParser(schema).parse();
    expect(errors).toEqual([]);

    const sql = new PostgresGenerator().generateSQL(ast);

    expect(sql).toContain(`"name" VARCHAR(100)`);
    expect(sql).toContain(`"created_at" TIMESTAMPTZ(3)`);
    expect(sql).toContain(`"price" DECIMAL(12, 4)`);
  });
});
