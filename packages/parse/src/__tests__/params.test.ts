import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

function parseAttribute(body: string) {
  const input = `namespace app:\n  entity t:\n    ${body}`;
  const { ast, errors } = new YetiParser(input).parse();
  return {
    attribute: ast[0]?.entities[0]?.fields[0]?.attributes[0],
    errors,
  };
}

describe("typed attribute params", () => {
  test.each([
    ["x: text @default('null')", ["string"], ["null"]],
    ["x: integer @default(42)", ["number"], ["42"]],
    ["x: boolean @default(true)", ["boolean"], ["true"]],
    ["x: text @default(null)", ["null"], ["null"]],
    ["x: uuid @default(uuid())", ["expression"], ["uuid()"]],
    [
      "x: timestamp @default(CURRENT_TIMESTAMP)",
      ["identifier"],
      ["CURRENT_TIMESTAMP"],
    ],
    [
      "x: text @default(https://example.com)",
      ["string"],
      ["https://example.com"],
    ],
    [
      "x: integer @fk(> users.id, onDelete: cascade)",
      ["reference", "keyValue"],
      ["> users.id", "onDelete: cascade"],
    ],
  ])("classifies %s", (body, kinds, params) => {
    const { attribute, errors } = parseAttribute(body);

    expect(errors).toEqual([]);
    expect(attribute?.params).toEqual(params);
    expect(attribute?.paramKinds).toEqual(kinds);
  });

  test("classifies entity-level columns as identifiers", () => {
    const input = `namespace app:
  entity bookings @primary_key(id, country):
    id: integer
    country: varchar
`;
    const { ast, errors } = new YetiParser(input).parse();

    expect(errors).toEqual([]);
    expect(
      ast[0]?.entities[0]?.attributes?.[0].paramKinds
    ).toEqual(["identifier", "identifier"]);
  });
});
