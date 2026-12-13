import { expandPartials, YetiParser } from "@yeti-org/parse";
import { describe, expect, it } from "vitest";
import { buildDiagramData } from "../data";

function diagramFor(source: string) {
  const parsed = new YetiParser(source).parse();
  const expanded = expandPartials(parsed.ast);

  return buildDiagramData(expanded.ast, {
    hasSchema: true,
    fileName: "schema.yeti",
    filePath: "/tmp/schema.yeti",
    errorCount: parsed.errors.length + expanded.errors.length,
  });
}

describe("buildDiagramData", () => {
  it("builds entity nodes and marks key fields", () => {
    const data = diagramFor(`namespace app:
  partial timestamps:
    created_at: timestamp! @default(now())

  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    ~timestamps
`);

    const users = data.nodes.find((node) => node.name === "users");

    expect(users?.kind).toBe("entity");
    expect(users?.fields.map((field) => field.name)).toContain("created_at");
    expect(users?.fields.find((field) => field.name === "id")?.pk).toBe(true);
    expect(users?.fields.find((field) => field.name === "email")?.unique).toBe(
      true
    );
  });

  it("marks fields in a composite primary key", () => {
    const data = diagramFor(`namespace app:
  entity memberships @primary_key(user_id, team_id):
    user_id: integer! @fk(> users.id)
    team_id: integer! @fk(> teams.id)

  entity users:
    id: serial @pk

  entity teams:
    id: serial @pk
`);

    const memberships = data.nodes.find((node) => node.name === "memberships");
    const fields = new Map(
      memberships?.fields.map((field) => [field.name, field])
    );

    expect(fields.get("user_id")?.pk).toBe(true);
    expect(fields.get("user_id")?.fk).toBe(true);
    expect(fields.get("team_id")?.pk).toBe(true);
  });

  it("classifies scalar, enum, and entity-typed fields", () => {
    const data = diagramFor(`namespace app:
  enum role:
    admin
    member

  entity teams:
    id: serial @pk

  entity users:
    id: serial @pk
    name: varchar(80)!
    role: role!
    team: teams
`);

    const users = data.nodes.find((node) => node.name === "users");
    const fields = new Map(users?.fields.map((field) => [field.name, field]));

    expect(fields.get("name")?.kind).toBe("scalar");
    expect(fields.get("role")?.kind).toBe("enum");
    expect(fields.get("team")?.kind).toBe("entity");
  });

  it("adds a foreign key edge from @fk and dedupes a matching ref", () => {
    const data = diagramFor(`namespace app:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)

  ref PostAuthor: posts.author_id > users.id
`);

    expect(data.edges).toHaveLength(1);
    expect(data.edges[0]).toMatchObject({
      fromField: "author_id",
      toField: "id",
      cardinality: "N:1",
    });
  });

  it("resolves an unqualified FK to a unique imported entity", () => {
    const data = diagramFor(`namespace app:
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id)

namespace auth:
  entity users:
    id: serial @pk
`);

    expect(data.edges).toHaveLength(1);
    expect(data.edges[0]).toMatchObject({
      from: "entity:app.posts",
      to: "entity:auth.users",
      fromField: "user_id",
      toField: "id",
    });
  });

  it("prefers a local entity when short names collide", () => {
    const data = diagramFor(`namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id)

namespace auth:
  entity users:
    id: serial @pk
`);

    const edge = data.edges.find(
      (candidate) => candidate.fromField === "user_id"
    );
    expect(edge?.to).toBe("entity:app.users");
  });

  it("adds relation edges for entity-typed fields", () => {
    const data = diagramFor(`namespace app:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    editor: users
`);

    expect(
      data.edges.find(
        (edge) => edge.fromField === "editor" && edge.cardinality === "N:1"
      )
    ).toBeDefined();
  });

  it("adds an edge for a logical ref", () => {
    const data = diagramFor(`namespace app:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk

  ref posts.author ~> users
`);

    expect(
      data.edges.find(
        (edge) => edge.fromField === "author" && edge.cardinality === "N:1"
      )
    ).toBeDefined();
  });

  it("adds an edge for a through ref", () => {
    const data = diagramFor(`namespace app:
  entity posts:
    id: serial @pk
  entity tags:
    id: serial @pk
  entity post_tags:
    post_id: integer! @fk(> posts.id)
    tag_id: integer! @fk(> tags.id)
  ref PostTags: posts.id <> tags.id [through: post_tags]
`);

    expect(data.edges.some((edge) => edge.cardinality === "N:N")).toBe(true);
  });

  it("includes views and their fields", () => {
    const data = diagramFor(`namespace app:
  view active_users:
    sql('SELECT 1')
    id: integer!
`);

    expect(data.nodes).toHaveLength(1);
    expect(data.nodes[0]).toMatchObject({
      kind: "view",
      name: "active_users",
    });
    expect(data.nodes[0]?.fields.map((field) => field.name)).toContain("id");
  });

  it("returns an empty, valid payload without a schema", () => {
    const data = buildDiagramData([], {
      hasSchema: false,
      fileName: null,
      filePath: null,
      errorCount: 0,
    });

    expect(data).toMatchObject({
      hasSchema: false,
      nodes: [],
      edges: [],
      errorCount: 0,
    });
  });
});
