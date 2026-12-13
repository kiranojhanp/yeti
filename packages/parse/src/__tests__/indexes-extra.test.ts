import { describe, it, expect } from "vitest";
import { YetiParser } from "../parse";
import { parseIndexColumns } from "../indexes";

describe("parseIndexColumns heuristics", () => {
  it("treats quoted params as expressions without param kinds", () => {
    expect(
      parseIndexColumns({
        name: "index",
        params: ["'lower(email)'"],
      })
    ).toEqual([{ name: "'lower(email)'", expression: true }]);
  });

  it("keeps an unknown column modifier as a column without a sort", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  entity users @index(created_at: sideways):
    id: serial @pk
    created_at: timestamp
`).parse();

    expect(errors).toEqual([]);
    const attr = ast[0]!.entities[0]!.attributes![0]!;

    expect(parseIndexColumns(attr)).toEqual([
      {
        name: "created_at",
        expression: false,
        sort: undefined,
        viaOption: true,
      },
    ]);
  });
});
