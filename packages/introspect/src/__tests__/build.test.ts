import { describe, it, expect } from "vitest";
import type { Field, Ref } from "@yeti-org/parse";
import {
  buildEntity,
  buildNamespace,
  groupBy,
  normalizeRule,
  parseReferenceTarget,
  splitTableKey,
  tableKey,
  type BuildEntityInput,
} from "../build";

function column(name: string, field: Partial<Field> = {}) {
  return {
    name,
    field: {
      name,
      type: "integer",
      attributes: [],
      ...field,
    } as Field,
  };
}

function input(overrides: Partial<BuildEntityInput> = {}): BuildEntityInput {
  return {
    tableName: "posts",
    columns: [column("id"), column("user_id")],
    primaryKey: ["id"],
    uniqueConstraints: [],
    uniqueIndexes: [],
    indexes: [],
    foreignKeys: [],
    columnNotes: new Map(),
    ...overrides,
  };
}

describe("table keys", () => {
  it("round-trips a schema and table", () => {
    const key = tableKey("app", "users");
    expect(splitTableKey(key)).toEqual(["app", "users"]);
  });

  it("returns empty strings for missing parts", () => {
    expect(splitTableKey("users")).toEqual(["users", ""]);
    expect(splitTableKey("\u0000users")).toEqual(["", "users"]);
  });
});

describe("parseReferenceTarget", () => {
  it("parses a table.column reference in the default namespace", () => {
    expect(parseReferenceTarget("> users.id", "app")).toEqual({
      namespace: "app",
      table: "users",
      column: "id",
    });
  });

  it("parses a schema.table.column reference", () => {
    expect(parseReferenceTarget("> auth.users.id", "app")).toEqual({
      namespace: "auth",
      table: "users",
      column: "id",
    });
  });

  it("returns null for malformed references", () => {
    expect(parseReferenceTarget("users.id", "app")).toBeNull();
    expect(parseReferenceTarget("> users", "app")).toBeNull();
    expect(parseReferenceTarget("> odd-name.id", "app")).toBeNull();
  });
});

describe("groupBy", () => {
  it("groups rows by a computed key and preserves order", () => {
    const groups = groupBy(
      [
        { team: "a", name: "one" },
        { team: "b", name: "two" },
        { team: "a", name: "three" },
      ],
      (row) => row.team
    );

    expect([...groups.keys()]).toEqual(["a", "b"]);
    expect(groups.get("a")?.map((row) => row.name)).toEqual(["one", "three"]);
  });
});

describe("normalizeRule", () => {
  it("lowercases and normalizes whitespace and underscores", () => {
    expect(normalizeRule("SET NULL")).toBe("set_null");
    expect(normalizeRule("NO_ACTION")).toBe("no_action");
    expect(normalizeRule("Cascade")).toBe("cascade");
  });
});

describe("buildEntity", () => {
  it("marks a single primary key and applies single-column indexes", () => {
    const entity = buildEntity(
      input({
        uniqueConstraints: [["user_id"]],
        uniqueIndexes: [],
        indexes: [["user_id"]],
      })
    );

    expect(entity.attributes).toEqual([]);
    const id = entity.fields.find((field) => field.name === "id");
    const userId = entity.fields.find((field) => field.name === "user_id");
    expect(id?.attributes).toEqual([{ name: "pk", params: [] }]);
    expect(userId?.attributes).toEqual([
      { name: "unique", params: [] },
      { name: "index", params: [] },
    ]);
  });

  it("emits composite primary keys, indexes, and unique constraints", () => {
    const entity = buildEntity(
      input({
        primaryKey: ["id", "region"],
        uniqueConstraints: [["id", "region"]],
        uniqueIndexes: [["id", "region"]],
        indexes: [["id", "region"]],
      })
    );

    expect(entity.attributes).toEqual([
      {
        name: "primary_key",
        params: ["id", "region"],
        paramKinds: ["identifier", "identifier"],
      },
      {
        name: "unique",
        params: ["id", "region"],
        paramKinds: ["identifier", "identifier"],
      },
      {
        name: "index",
        params: ["id", "region"],
        paramKinds: ["identifier", "identifier"],
      },
    ]);
    expect(
      entity.fields.every((field) => !field.attributes.some((a) => a.name === "unique"))
    ).toBe(true);
  });

  it("skips unique markers on primary key columns", () => {
    const entity = buildEntity(input({ uniqueConstraints: [["id"]] }));

    expect(entity.fields[0]?.attributes).toEqual([{ name: "pk", params: [] }]);
  });

  it("adds foreign keys and column notes", () => {
    const entity = buildEntity(
      input({
        foreignKeys: [
          {
            column: "user_id",
            reference: "> users.id",
            options: ["onDelete: cascade"],
          },
        ],
        columnNotes: new Map([["user_id", "Owner"]]),
      })
    );

    const userId = entity.fields.find((field) => field.name === "user_id");
    expect(userId?.attributes).toEqual([
      {
        name: "fk",
        params: ["> users.id", "onDelete: cascade"],
        paramKinds: ["reference", "keyValue"],
      },
      { name: "note", params: ["Owner"], paramKinds: ["string"] },
    ]);
  });

  it("adds entity notes", () => {
    const entity = buildEntity(input({ tableNote: "All posts" }));

    expect(entity.attributes).toEqual([
      { name: "note", params: ["All posts"], paramKinds: ["string"] },
    ]);
  });
});

describe("buildNamespace", () => {
  it("defaults refs to an empty array", () => {
    expect(buildNamespace("app", [], []).refs).toEqual([]);
  });

  it("keeps provided refs", () => {
    const refs: Ref[] = [
      {
        operator: ">",
        left: { table: "posts", columns: ["user_id"] },
        right: { table: "users", columns: ["id"] },
      },
    ];

    expect(buildNamespace("app", [], [], refs).refs).toBe(refs);
  });
});
