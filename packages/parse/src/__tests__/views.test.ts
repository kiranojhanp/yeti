import { describe, test, expect } from "vitest";
import { YetiParser } from "../parse";

describe("views", () => {
  test("parses a view with a sql body", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  /// Active users.
  view active_users:
    sql('''
      SELECT id, email FROM app.users WHERE active
    ''')
`).parse();

    expect(errors).toEqual([]);
    const view = ast[0].views![0];
    expect(view.name).toBe("active_users");
    expect(view.docComment).toBe("Active users.");
    expect(view.sql).toContain("SELECT id, email");
    expect(view.fields).toEqual([]);
  });

  test("parses a view with columns and an existing view mapping", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  view active_users @map('active_users_v'):
    id: integer!
    email: text!
`).parse();

    expect(errors).toEqual([]);
    const view = ast[0].views![0];
    expect(view.attributes?.[0]).toMatchObject({
      name: "map",
      params: ["active_users_v"],
    });
    expect(view.fields.map((field) => field.name)).toEqual(["id", "email"]);
    expect(view.sql).toBeUndefined();
  });

  test("parses single-line sql", () => {
    const { ast, errors } = new YetiParser(`
namespace app:
  view active_users:
    sql('SELECT * FROM app.users WHERE active')
`).parse();

    expect(errors).toEqual([]);
    expect(ast[0].views![0].sql).toBe("SELECT * FROM app.users WHERE active");
  });
});
