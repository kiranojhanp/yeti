import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

function parseField(body: string) {
  const input = `namespace app:\n  entity t:\n    ${body}`;
  const { ast, errors } = new YetiParser(input).parse();
  return { field: ast[0]?.entities[0]?.fields[0], errors };
}

describe("foreign key parameters", () => {
  test("parses same-namespace references", () => {
    const { field, errors } = parseField(
      "user_id: integer @fk(> users.id)"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual(["> users.id"]);
  });

  test("parses cross-namespace references", () => {
    const { field, errors } = parseField(
      "user_id: integer @fk(> auth.users.id)"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual(["> auth.users.id"]);
  });

  test("parses named options", () => {
    const { field, errors } = parseField(
      "user_id: integer @fk(> users.id, onDelete: cascade, onUpdate: no_action)"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual([
      "> users.id",
      "onDelete: cascade",
      "onUpdate: no_action",
    ]);
  });

  test("parses quoted option values", () => {
    const { field, errors } = parseField(
      "user_id: integer @fk(> users.id, onDelete: 'set null')"
    );

    expect(errors).toEqual([]);
    expect(field?.attributes[0].params).toEqual([
      "> users.id",
      "onDelete: set null",
    ]);
  });
});

describe("attribute helpers", () => {
  test("returns options case-insensitively", async () => {
    const { attributeOption } = await import("../attribute");
    const attribute = {
      name: "note",
      params: ["hello"],
      paramKinds: ["string" as const],
    };

    expect(attributeOption(attribute, "NOTE")).toBeUndefined();
  });

  test("reads key/value options and ignores malformed keyValue params", async () => {
    const { attributeOption, splitAttributeParams } = await import(
      "../attribute"
    );

    expect(
      attributeOption(
        {
          name: "check",
          params: ["name: 'users_name_check'"],
          paramKinds: ["keyValue"],
        },
        "NAME"
      )
    ).toBe("'users_name_check'");

    expect(
      splitAttributeParams({
        name: "check",
        params: ["not-an-option"],
        paramKinds: ["keyValue"],
      })
    ).toEqual({ positional: [], options: {} });

    expect(
      splitAttributeParams({
        name: "check",
        params: ["name: x", "value"],
        paramKinds: ["keyValue", "string"],
      })
    ).toEqual({ positional: ["value"], options: { name: "x" } });
  });
});
