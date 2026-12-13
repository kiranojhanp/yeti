import { describe, it, expect } from "vitest";
import {
  constraintName,
  indexOptions,
  isApplicationDefault,
  isAutoincrement,
  namedConstraint,
  unwrapDbGenerated,
} from "../constraint";
import type { Attribute } from "@yeti-org/parse";

function attr(name: string, params: string[] = []): Attribute {
  return { name, params };
}

const quote = (identifier: string) => `"${identifier}"`;

describe("constraintName", () => {
  it("prefers the map option", () => {
    expect(constraintName(attr("unique", ["map: users_email_key"]))).toBe(
      "users_email_key"
    );
  });

  it("falls back to the name option", () => {
    expect(constraintName(attr("unique", ["name: users_email_key"]))).toBe(
      "users_email_key"
    );
  });

  it("returns undefined when no naming option is present", () => {
    expect(constraintName(attr("unique", ["email"]))).toBeUndefined();
  });
});

describe("namedConstraint", () => {
  it("prefixes a quoted constraint name when one is available", () => {
    expect(
      namedConstraint(attr("unique", ["map: users_email_key"]), "UNIQUE (email)", quote)
    ).toBe('CONSTRAINT "users_email_key" UNIQUE (email)');
  });

  it("leaves the SQL untouched when there is no name", () => {
    expect(namedConstraint(attr("unique", ["email"]), "UNIQUE (email)", quote)).toBe(
      "UNIQUE (email)"
    );
  });
});

describe("indexOptions", () => {
  it("returns an object with only defined values for an empty attribute", () => {
    expect(indexOptions(attr("index", ["email"]))).toEqual({
      name: undefined,
      type: undefined,
      sort: undefined,
      length: undefined,
      clustered: undefined,
      where: undefined,
      fulltext: undefined,
      language: undefined,
    });
  });

  it("reads every supported option", () => {
    expect(
      indexOptions(
        attr("index", [
          "email",
          "map: users_email_idx",
          "type: btree",
          "sort: DESC",
          "length: 10",
          "clustered: true",
          "where: deleted_at IS NULL",
          "fulltext: true",
          "language: english",
        ])
      )
    ).toEqual({
      name: "users_email_idx",
      type: "btree",
      sort: "desc",
      length: 10,
      clustered: true,
      where: "deleted_at IS NULL",
      fulltext: true,
      language: "english",
    });
  });

  it("prefers the name option when map is absent", () => {
    expect(indexOptions(attr("index", ["email", "name: named_idx"]))).toMatchObject({
      name: "named_idx",
    });
  });

  it("normalizes asc sort and ignores an unknown sort direction", () => {
    expect(indexOptions(attr("index", ["email", "sort: ASC"]))).toMatchObject({
      sort: "asc",
    });
    expect(indexOptions(attr("index", ["email", "sort: sideways"]))).toMatchObject({
      sort: undefined,
    });
  });

  it("treats clustered: false as an explicit false", () => {
    expect(indexOptions(attr("index", ["email", "clustered: false"]))).toMatchObject({
      clustered: false,
    });
  });

  it("treats fulltext: false as an explicit false", () => {
    expect(indexOptions(attr("index", ["body", "fulltext: false"]))).toMatchObject({
      fulltext: false,
    });
  });

  it("drops an empty where clause and empty language", () => {
    expect(
      indexOptions(attr("index", ["email", "where:", "language:"]))
    ).toMatchObject({
      where: undefined,
      language: undefined,
    });
  });
});

describe("unwrapDbGenerated", () => {
  it("unwraps a dbgenerated expression", () => {
    expect(unwrapDbGenerated("dbgenerated(now())")).toBe("now()");
  });

  it("trims the captured expression", () => {
    expect(unwrapDbGenerated("  DBGENERATED(  uuid_generate_v4()  )  ")).toBe(
      "uuid_generate_v4()"
    );
  });

  it("preserves nested parentheses", () => {
    expect(unwrapDbGenerated("dbgenerated(COALESCE(a, (b + 1)))")).toBe(
      "COALESCE(a, (b + 1))"
    );
  });

  it("returns undefined for an empty expression", () => {
    expect(unwrapDbGenerated("dbgenerated(   )")).toBeUndefined();
  });

  it("returns undefined when the value is not dbgenerated", () => {
    expect(unwrapDbGenerated("now()")).toBeUndefined();
  });
});

describe("isAutoincrement", () => {
  it("matches case-insensitively and ignores surrounding whitespace", () => {
    expect(isAutoincrement(" AutoIncrement() ")).toBe(true);
  });

  it("rejects other defaults", () => {
    expect(isAutoincrement("now()")).toBe(false);
  });
});

describe("isApplicationDefault", () => {
  it.each(["cuid()", "nanoid()", "ulid()", "CUID(20)"])(
    "recognizes %s",
    (value) => {
      expect(isApplicationDefault(value)).toBe(true);
    }
  );

  it.each(["now()", "uuid()", "cuid", "autoincrement()"])(
    "rejects %s",
    (value) => {
      expect(isApplicationDefault(value)).toBe(false);
    }
  );
});
