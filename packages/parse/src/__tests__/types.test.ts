import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { resolveTypeAliases } from "../type-resolution";

const schema = `
namespace app:
  /// A short email type.
  type email = varchar(255)

  type email_list = email[]

  /// A postal address.
  type address:
    street: text!
    city: text!
    postal_code: varchar(16)

  entity users:
    id: serial @pk
    email: email!
    backup: email_list
    home: address
`;

describe("type declarations", () => {
  test("parses aliases and composite types", () => {
    const { ast, errors } = new YetiParser(schema).parse();

    expect(errors).toEqual([]);
    const types = ast[0].types!;
    expect(types).toHaveLength(3);

    const email = types[0];
    expect(email.kind).toBe("alias");
    if (email.kind === "alias") {
      expect(email.name).toBe("email");
      expect(email.type).toBe("varchar");
      expect(email.typeArgs).toEqual(["255"]);
      expect(email.docComment).toBe("A short email type.");
    }

    const list = types[1];
    expect(list.kind).toBe("alias");
    if (list.kind === "alias") {
      expect(list.type).toBe("email");
      expect(list.isArray).toBe(true);
    }

    const address = types[2];
    expect(address.kind).toBe("composite");
    if (address.kind === "composite") {
      expect(address.docComment).toBe("A postal address.");
      expect(address.fields.map((field) => field.name)).toEqual([
        "street",
        "city",
        "postal_code",
      ]);
    }
  });

  test("inlines aliases into fields and resolves chains", () => {
    const { ast } = new YetiParser(schema).parse();
    const resolved = resolveTypeAliases(ast);

    expect(resolved.errors).toEqual([]);
    const fields = resolved.ast[0].entities[0].fields;

    expect(fields[1]).toMatchObject({
      name: "email",
      type: "varchar",
      typeArgs: ["255"],
    });
    expect(fields[2]).toMatchObject({
      name: "backup",
      type: "varchar",
      typeArgs: ["255"],
      isArray: true,
    });
    expect(fields[3]).toMatchObject({ name: "home", type: "address" });
  });

  test("resolves aliases inside composite fields", () => {
    const { ast } = new YetiParser(`
namespace app:
  type email = varchar(255)
  type contact:
    email: email!
`).parse();
    const resolved = resolveTypeAliases(ast);
    const type = resolved.ast[0].types![1];

    expect(type.kind).toBe("composite");
    if (type.kind === "composite") {
      expect(type.fields[0]).toMatchObject({
        type: "varchar",
        typeArgs: ["255"],
      });
    }
  });

  test("reports alias cycles", () => {
    const { ast } = new YetiParser(`
namespace app:
  type a = b
  type b = a
`).parse();
    const resolved = resolveTypeAliases(ast);

    expect(
      resolved.errors.some(
        (error) => error.code === "VALIDATE.TYPE_ALIAS_CYCLE"
      )
    ).toBe(true);
  });
});
