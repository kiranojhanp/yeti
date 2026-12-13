import { describe, it, expect } from "vitest";
import { YetiParser, parseIndexColumns } from "../index";
import type { Attribute } from "../types";

function indexAttr(params: string): Attribute {
  const { ast, errors } = new YetiParser(`
namespace app:
  entity users @index(${params}):
    id: serial @pk
    email: text
    created_at: timestamp
`).parse();

  expect(errors).toEqual([]);
  return ast[0]!.entities[0]!.attributes![0]!;
}

describe("parseIndexColumns", () => {
  it("reads positional columns", () => {
    expect(parseIndexColumns(indexAttr("email, created_at"))).toEqual([
      { name: "email", expression: false },
      { name: "created_at", expression: false },
    ]);
  });

  it("reads per-column sort modifiers", () => {
    expect(
      parseIndexColumns(indexAttr("created_at: desc, email: asc"))
    ).toEqual([
      {
        name: "created_at",
        expression: false,
        sort: "desc",
        viaOption: true,
      },
      { name: "email", expression: false, sort: "asc", viaOption: true },
    ]);
  });

  it("detects function and quoted expressions", () => {
    expect(
      parseIndexColumns(indexAttr("lower(email), 'upper(email)'"))
    ).toEqual([
      { name: "lower(email)", expression: true },
      { name: "upper(email)", expression: true },
    ]);
  });

  it("supports the expression option", () => {
    expect(parseIndexColumns(indexAttr("expression: 'lower(email)'"))).toEqual([
      { name: "lower(email)", expression: true },
    ]);
  });

  it("skips named options", () => {
    expect(
      parseIndexColumns(
        indexAttr("email, name: 'users_email_idx', where: 'email is not null'")
      )
    ).toEqual([{ name: "email", expression: false }]);
  });

  it("falls back to heuristics without param kinds", () => {
    expect(
      parseIndexColumns({
        name: "index",
        params: ["email", "created_at: desc", "lower(email)"],
      })
    ).toEqual([
      { name: "email", expression: false },
      {
        name: "created_at",
        expression: false,
        sort: "desc",
        viaOption: true,
      },
      { name: "lower(email)", expression: true },
    ]);
  });
});

describe("parseIndexColumns options", () => {
  it("drops malformed keyValue params and keeps option expressions", () => {
    const malformed: Attribute = {
      name: "index",
      params: ["not-an-option"],
      paramKinds: ["keyValue"],
    };
    expect(parseIndexColumns(malformed)).toEqual([]);

    const expression: Attribute = {
      name: "index",
      params: ["expression: 'lower(email)'"],
      paramKinds: ["keyValue"],
    };
    expect(parseIndexColumns(expression)).toEqual([
      { name: "'lower(email)'", expression: true },
    ]);

    const optionColumn: Attribute = {
      name: "index",
      params: ["created_at: desc", "email: asc"],
      paramKinds: ["keyValue", "keyValue"],
    };
    expect(parseIndexColumns(optionColumn)).toEqual([
      { name: "created_at", expression: false, sort: "desc", viaOption: true },
      { name: "email", expression: false, sort: "asc", viaOption: true },
    ]);
  });
});
