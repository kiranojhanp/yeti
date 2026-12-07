import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLGenerator } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("type aliases and composite types", () => {
  it("inlines simple aliases", () => {
    const sql = new MySQLGenerator().generateSQL(
      ast(`
namespace app:
  type email = varchar(255)
  entity users:
    id: int @pk
    email: email!
`)
    );

    expect(sql).toContain("`email` VARCHAR(255) NOT NULL");
  });

  it("rejects composite types", () => {
    expect(() =>
      new MySQLGenerator().generateSQL(
        ast(`
namespace app:
  type address:
    street: text
`)
      )
    ).toThrow(/Composite types are not supported by MySQL/);
  });
});
