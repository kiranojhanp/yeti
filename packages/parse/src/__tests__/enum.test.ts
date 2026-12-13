import { describe, it, expect } from "vitest";
import {
  getEnumMember,
  getEnumMembers,
  getEnumPhysicalValues,
} from "../enum";
import { YetiParser } from "../parse";
import type { Enum } from "../types";

function parseEnum(source: string): Enum {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return ast[0]!.enums[0]!;
}

describe("enum helpers", () => {
  it("returns parsed members", () => {
    const enumDef = parseEnum(`
namespace app:
  enum role:
    member
    admin @map('administrator')
`);

    expect(getEnumMembers(enumDef).map((member) => member.name)).toEqual([
      "member",
      "admin",
    ]);
    expect(getEnumPhysicalValues(enumDef)).toEqual([
      "member",
      "administrator",
    ]);
    expect(getEnumMember(enumDef, "admin")?.map).toBe("administrator");
    expect(getEnumMember(enumDef, "missing")).toBeUndefined();
  });

  it("synthesizes members for an older AST", () => {
    const enumDef: Enum = {
      name: "role",
      values: ["member", "admin"],
    };

    expect(getEnumMembers(enumDef)).toEqual([
      { name: "member", attributes: [] },
      { name: "admin", attributes: [] },
    ]);
    expect(getEnumPhysicalValues(enumDef)).toEqual(["member", "admin"]);
  });

  it("handles an empty enum", () => {
    const enumDef: Enum = { name: "role", values: [] };

    expect(getEnumMembers(enumDef)).toEqual([]);
    expect(getEnumPhysicalValues(enumDef)).toEqual([]);
  });
});
