import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";
import { expandPartials } from "../partials";

const schema = `
namespace app:
  /// Shared timestamps.
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updatedAt

  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    ~timestamps
`;

describe("partials", () => {
  test("parses partial declarations and includes", () => {
    const { ast, errors } = new YetiParser(schema).parse();

    expect(errors).toEqual([]);
    const namespace = ast[0];
    expect(namespace.partials).toHaveLength(1);

    const partial = namespace.partials![0];
    expect(partial.name).toBe("timestamps");
    expect(partial.fields.map((field) => field.name)).toEqual([
      "created_at",
      "updated_at",
    ]);
    expect(partial.docComment).toBe("Shared timestamps.");

    const entity = namespace.entities[0];
    expect(entity.fields.map((field) => field.name)).toEqual(["id", "email"]);
    expect(entity.includes?.map((include) => include.name)).toEqual([
      "timestamps",
    ]);
  });

  test("expands included fields in order", () => {
    const { ast } = new YetiParser(schema).parse();
    const expanded = expandPartials(ast);

    expect(expanded.errors).toEqual([]);
    expect(
      expanded.ast[0].entities[0].fields.map((field) => field.name)
    ).toEqual(["id", "email", "created_at", "updated_at"]);
  });

  test("supports nested partials", () => {
    const { ast } = new YetiParser(`
namespace app:
  partial timestamps:
    created_at: timestamp!
    updated_at: timestamp!

  partial audited:
    ~timestamps
    created_by: integer

  entity users:
    id: serial @pk
    ~audited
`).parse();

    const expanded = expandPartials(ast);

    expect(expanded.errors).toEqual([]);
    expect(
      expanded.ast[0].entities[0].fields.map((field) => field.name)
    ).toEqual(["id", "created_at", "updated_at", "created_by"]);
  });

  test("reports unknown partials", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
    ~missing
`).parse();

    const expanded = expandPartials(ast);

    expect(expanded.errors).toEqual([
      expect.objectContaining({ code: "VALIDATE.UNKNOWN_PARTIAL" }),
    ]);
  });

  test("reports include cycles", () => {
    const { ast } = new YetiParser(`
namespace app:
  partial a:
    ~b
  partial b:
    ~a
  entity users:
    id: serial @pk
    ~a
`).parse();

    const expanded = expandPartials(ast);

    expect(
      expanded.errors.some((error) => error.code === "VALIDATE.PARTIAL_CYCLE")
    ).toBe(true);
  });

  test("reports duplicate partial declarations", () => {
    const { ast } = new YetiParser(`
namespace app:
  partial timestamps:
    created_at: timestamp!
  partial timestamps:
    updated_at: timestamp!
  entity users:
    id: serial @pk
    ~timestamps
`).parse();

    const expanded = expandPartials(ast);

    expect(
      expanded.errors.some(
        (error) => error.code === "VALIDATE.DUPLICATE_PARTIAL"
      )
    ).toBe(true);
  });
});
