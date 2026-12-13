import { expandPartials, YetiParser } from "@yeti-org/parse";
import { describe, expect, it } from "vitest";
import {
  buildDiagramData,
  type DiagramData,
  type DiagramEdge,
  type DiagramNode,
} from "../data";
import { CARD, mapCardinality, measureCard, toLayoutSchema } from "../layout/adapter";

function node(
  id: string,
  name: string,
  fields: Array<Partial<DiagramNode["fields"][number]> & { name: string }>
): DiagramNode {
  return {
    id,
    kind: "entity",
    namespace: "app",
    name,
    fields: fields.map((field) => ({
      type: "integer",
      kind: "scalar",
      pk: false,
      fk: false,
      unique: false,
      required: true,
      ...field,
    })),
  };
}

function edge(
  from: string,
  to: string,
  fromField: string,
  toField: string | undefined,
  cardinality: DiagramEdge["cardinality"]
): DiagramEdge {
  return { id: `${from}.${fromField}->${to}.${toField ?? ""}`, from, to, fromField, toField, cardinality };
}

function data(nodes: DiagramNode[], edges: DiagramEdge[]): DiagramData {
  return { hasSchema: true, fileName: "schema.yeti", filePath: "/tmp/schema.yeti", nodes, edges, errorCount: 0 };
}

const users = node("entity:app.users", "users", [{ name: "id", pk: true }]);
const posts = node("entity:app.posts", "posts", [
  { name: "id", pk: true },
  { name: "author_id", required: true },
]);

describe("mapCardinality", () => {
  it("maps N:1 with a required FK to 0..* / 1", () => {
    expect(mapCardinality(edge(posts.id, users.id, "author_id", "id", "N:1"), posts, users)).toEqual({
      a: "0..*",
      b: "1",
    });
  });

  it("maps N:1 with a nullable FK to 0..* / 0..1", () => {
    const nullable = node("entity:app.posts", "posts", [{ name: "author_id", required: false }]);
    expect(mapCardinality(edge(nullable.id, users.id, "author_id", "id", "N:1"), nullable, users)).toEqual({
      a: "0..*",
      b: "0..1",
    });
  });

  it("maps 1:N with a nullable right FK to 0..1 / 0..*", () => {
    const nullable = node("entity:app.posts", "posts", [{ name: "author_id", required: false }]);
    expect(mapCardinality(edge(users.id, nullable.id, "id", "author_id", "1:N"), users, nullable)).toEqual({
      a: "0..1",
      b: "0..*",
    });
  });

  it("maps 1:1 per-end nullability and defaults unknown to 1 / 1", () => {
    const left = node("entity:app.a", "a", [{ name: "id" }]);
    const right = node("entity:app.b", "b", [{ name: "a_id" }]);
    expect(mapCardinality(edge(left.id, right.id, "id", "a_id", "1:1"), left, right)).toEqual({
      a: "1",
      b: "1",
    });
    const nullableLeft = node("entity:app.a", "a", [{ name: "id", required: false }]);
    expect(mapCardinality(edge(nullableLeft.id, right.id, "id", "a_id", "1:1"), nullableLeft, right)).toEqual({
      a: "0..1",
      b: "1",
    });
  });

  it("maps N:N to 0..* / 0..*", () => {
    expect(mapCardinality(edge(posts.id, users.id, "author_id", "id", "N:N"), posts, users)).toEqual({
      a: "0..*",
      b: "0..*",
    });
  });
});

describe("toLayoutSchema", () => {
  it("preserves link order and splits composite fields", () => {
    const links = node("entity:app.links", "links", [
      { name: "user_id" },
      { name: "role_id" },
    ]);
    const schema = toLayoutSchema(
      data([users, links], [edge(links.id, users.id, "user_id, role_id", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links[0]!.a.fields).toEqual(["user_id", "role_id"]);
  });

  it("resolves the target primary key when the edge has no toField", () => {
    const teams = node("entity:app.teams", "teams", [{ name: "id", pk: true }]);
    const members = node("entity:app.members", "members", [{ name: "team", kind: "entity" }]);
    const schema = toLayoutSchema(
      data([members, teams], [edge(members.id, teams.id, "team", undefined, "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links[0]!.b.fields).toEqual(["id"]);
  });

  it("skips links whose endpoint node is missing", () => {
    const schema = toLayoutSchema(
      data([users], [edge("entity:app.missing", users.id, "id", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links).toHaveLength(0);
  });

  it("skips links whose declared field is missing", () => {
    const schema = toLayoutSchema(
      data([users, posts], [edge(posts.id, users.id, "nope", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links).toHaveLength(0);
  });

  it("records the source edge index when an earlier link is skipped", () => {
    const schema = toLayoutSchema(
      data(
        [users, posts],
        [
          edge(posts.id, users.id, "nope", "id", "N:1"),
          edge(posts.id, users.id, "author_id", "id", "N:1"),
        ]
      ),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links).toHaveLength(1);
    expect(schema.links[0]!.source).toBe(1);
  });

  it("keeps fields for collapsed cards and measures the header only", () => {
    const schema = toLayoutSchema(data([posts], []), {
      collapsed: new Set([posts.id]),
      scale: 1,
    });
    expect(schema.tables[0]!.fields).toHaveLength(2);
    expect(schema.tables[0]!.collapsed).toBe(true);
    expect(schema.tables[0]!.h).toBe(CARD.header);
  });

  it("skips an edge that declares an empty field list", () => {
    const schema = toLayoutSchema(
      data([users, posts], [edge(posts.id, users.id, " ", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links).toHaveLength(0);
  });

  it("skips an edge whose inferred target has no columns", () => {
    const empty = node("entity:app.empty", "empty", []);
    const schema = toLayoutSchema(
      data([users, empty], [edge(users.id, empty.id, "id", undefined, "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links).toHaveLength(0);
  });

  it("falls back to the first column when a target has no primary key", () => {
    const teams = node("entity:app.teams", "teams", [{ name: "slug" }]);
    const members = node("entity:app.members", "members", [
      { name: "team", kind: "entity" },
    ]);
    const schema = toLayoutSchema(
      data([members, teams], [edge(members.id, teams.id, "team", undefined, "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links[0]!.b.fields).toEqual(["slug"]);
  });

  it("drops declared composite fields that no longer exist", () => {
    const schema = toLayoutSchema(
      data([users, posts], [edge(posts.id, users.id, "author_id, deleted", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links[0]!.a.fields).toEqual(["author_id"]);
  });

  it("marks a nullable target in a one-to-one relationship", () => {
    const left = node("entity:app.a", "a", [{ name: "id" }]);
    const right = node("entity:app.b", "b", [{ name: "a_id", required: false }]);
    expect(mapCardinality(edge(left.id, right.id, "id", "a_id", "1:1"), left, right)).toEqual({
      a: "1",
      b: "0..1",
    });
  });
});

describe("measureCard empty cards", () => {
  it("reserves one row when a table has no fields", () => {
    const empty = node("entity:app.empty", "empty", []);
    expect(measureCard(empty, { collapsed: new Set(), scale: 1 })).toEqual({
      width: CARD.width,
      height: CARD.header + CARD.field + CARD.padding,
    });
  });
});

describe("real parser cardinality", () => {
  it("treats unannotated fields as required", () => {
    const source = [
      "namespace app:",
      "  entity a:",
      "    id: serial @pk",
      "    b_id: integer @fk(> b.id)",
      "  entity b:",
      "    id: serial @pk",
      "  entity c:",
      "    id: serial @pk",
      "  ref One: c.id - a.b_id",
    ].join("\n");
    const parsed = new YetiParser(source).parse();
    const expanded = expandPartials(parsed.ast);
    const data = buildDiagramData(expanded.ast, {
      hasSchema: true,
      fileName: "schema.yeti",
      filePath: null,
      errorCount: parsed.errors.length + expanded.errors.length,
    });
    const nodes = new Map(data.nodes.map((item) => [item.id, item]));

    const many = data.edges.find((item) => item.cardinality === "N:1")!;
    expect(
      mapCardinality(many, nodes.get(many.from)!, nodes.get(many.to)!)
    ).toEqual({ a: "0..*", b: "1" });

    const one = data.edges.find((item) => item.cardinality === "1:1")!;
    expect(
      mapCardinality(one, nodes.get(one.from)!, nodes.get(one.to)!)
    ).toEqual({ a: "1", b: "1" });
  });
});

describe("measureCard", () => {
  it("scales width, field rows and bottom padding", () => {
    expect(measureCard(posts, { collapsed: new Set(), scale: 2 })).toEqual({
      width: CARD.width * 2,
      height: (CARD.header + 2 * CARD.field + CARD.padding) * 2,
    });
  });

  it("returns header height when collapsed", () => {
    expect(measureCard(posts, { collapsed: new Set([posts.id]), scale: 1 })).toEqual({
      width: CARD.width,
      height: CARD.header,
    });
  });
});
