import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

function parse(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return ast[0]!;
}

describe("comment attachment extras", () => {
  test("attaches leading and header comments to declarations", () => {
    const namespace = parse(`
# namespace leading
namespace app: # namespace header
  # partial leading
  partial ts: # partial header
    created_at: timestamp!
  # type leading
  type email = varchar(255) # type header
  # view leading
  view v: # view header
    # field leading
    id: integer
  # enum leading
  enum role: # enum header
    admin
`);

    expect(namespace.comments?.map((comment) => comment.text)).toEqual([
      "namespace leading",
    ]);
    expect(namespace.headerComment?.text).toBe("namespace header");

    const partial = namespace.partials![0]!;
    expect(partial.comments?.map((comment) => comment.text)).toEqual([
      "partial leading",
    ]);
    expect(partial.headerComment?.text).toBe("partial header");

    const type = namespace.types![0]!;
    expect(type.comments?.map((comment) => comment.text)).toEqual([
      "type leading",
    ]);
    expect(type.headerComment?.text).toBe("type header");

    const view = namespace.views![0]!;
    expect(view.comments?.map((comment) => comment.text)).toEqual([
      "view leading",
    ]);
    expect(view.headerComment?.text).toBe("view header");
    expect(view.fields[0]!.comments?.map((comment) => comment.text)).toEqual([
      "field leading",
    ]);

    const enumDef = namespace.enums[0]!;
    expect(enumDef.comments?.map((comment) => comment.text)).toEqual([
      "enum leading",
    ]);
    expect(enumDef.headerComment?.text).toBe("enum header");
  });

  test("attaches leading and header comments to an entity", () => {
    const namespace = parse(`
namespace app:
  # entity leading
  entity users: # entity header
    id: serial @pk
`);

    expect(
      namespace.entities[0]!.comments?.map((comment) => comment.text)
    ).toEqual(["entity leading"]);
    expect(namespace.entities[0]!.headerComment?.text).toBe("entity header");
  });

  test("joins consecutive doc comment lines", () => {
    const namespace = parse(`
namespace app:
  /// line one
  /// line two
  entity users:
    id: serial @pk
`);

    expect(namespace.entities[0]!.docComment).toBe("line one\nline two");
  });

  test("attaches leading and trailing comments to enum values", () => {
    const namespace = parse(`
namespace app:
  enum role:
    # first
    admin # trailing admin
    # second
    member
`);
    const enumDef = namespace.enums[0]!;

    expect(
      enumDef.valueComments?.map((comments) =>
        comments.map((comment) => comment.text)
      )
    ).toEqual([["first"], ["second"]]);
    expect(enumDef.valueTrailingComments?.[0]?.text).toBe("trailing admin");
    expect(enumDef.valueTrailingComments?.[1]).toBeUndefined();
  });

  test("drops an inline comment on a sql body line", () => {
    const namespace = parse(`
namespace app:
  view v: # header
    sql('SELECT 1') # sql note
`);
    const view = namespace.views![0]!;

    expect(view.headerComment?.text).toBe("header");
    expect(view.comments).toBeUndefined();
    expect(view.trailingComments).toBeUndefined();
  });

  test("attaches trailing ref-block comments to the containing namespace", () => {
    const ast = new YetiParser(`
namespace a:
  entity users:
    id: serial @pk
namespace b:
  entity users:
    id: serial @pk
  ref PostAuthor {
    users.id > users.id
    # trailing one
    # trailing two
    /// trailing doc
  }
`).parse();
    expect(ast.errors).toEqual([]);

    expect(
      ast.ast[1]!.trailingComments?.map((comment) => comment.text)
    ).toEqual(["trailing one", "trailing two", "trailing doc"]);
    expect(ast.ast[0]!.trailingComments).toBeUndefined();
  });

  test("handles multiple declarations on one line", () => {
    const namespace = parse(`
namespace app:
  entity t: entity u: a: integer b: integer # note
`);

    expect(namespace.entities.map((entity) => entity.name)).toEqual(["t", "u"]);
    expect(namespace.entities[1]!.fields.map((field) => field.name)).toEqual([
      "a",
      "b",
    ]);
    expect(namespace.entities[1]!.fields[1]!.trailingComment?.text).toBe("note");
  });
});
