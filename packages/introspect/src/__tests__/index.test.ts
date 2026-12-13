import { describe, it, expect } from "vitest";
import {
  buildRef,
  introspectMSSQL,
  introspectMySQL,
  introspectPostgres,
  introspectSQLite,
  quoteString,
  renderIdentifier,
  renderSchema,
} from "../index";

describe("package entry point", () => {
  it("exposes the renderer helpers", () => {
    expect(renderIdentifier("entity")).toBe('"entity"');
    expect(quoteString("it's")).toBe("'it\\'s'");
    expect(
      renderSchema([
        {
          name: "app",
          entities: [
            {
              name: "users",
              fields: [
                {
                  name: "id",
                  type: "integer",
                  attributes: [{ name: "pk", params: [] }],
                },
              ],
            },
          ],
          enums: [],
        },
      ])
    ).toContain("entity users:\n    id: integer @pk");
  });

  it("exposes the ref builder", () => {
    expect(
      buildRef({
        sourceTable: "posts",
        sourceColumns: ["user_id"],
        targetTable: "users",
        targetColumns: ["id"],
        options: ["onDelete: cascade"],
      })
    ).toMatchObject({
      operator: ">",
      left: { table: "posts", columns: ["user_id"] },
      right: { table: "users", columns: ["id"] },
    });
  });

  it("exposes an introspector for every dialect", () => {
    expect(typeof introspectPostgres).toBe("function");
    expect(typeof introspectSQLite).toBe("function");
    expect(typeof introspectMySQL).toBe("function");
    expect(typeof introspectMSSQL).toBe("function");
  });
});
