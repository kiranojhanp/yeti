import { describe, expect, it } from "vitest";
import { YetiParser, expandPartials } from "@yeti-org/parse";
import type { Entity } from "@yeti-org/parse";
import { mutationMasks } from "../mutation";

function entity(source: string, name: string): Entity {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  const expanded = expandPartials(ast).ast;
  for (const namespace of expanded) {
    const found = namespace.entities.find((candidate) => candidate.name === name);
    if (found) return found;
  }
  throw new Error(`entity ${name} not found`);
}

describe("mutationMasks", () => {
  it("omits generated defaults and lifecycle fields from both mutations", () => {
    const tasks = entity(
      `namespace app:
  entity tasks:
    id: uuid @pk @default(dbgenerated(gen_random_uuid()))
    title: varchar(200)!
    note: text
    status: text! @default('pending')
    position: integer! @default(0)
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at @on_update(now())
    token: uuid! @on_create(uuid())
    slug: text! @default(cuid())
    short_id: text! @default(nanoid())
    external_id: text! @default(ulid())
    uuid_default: uuid! @default(uuid())
    auto_id: integer! @default(autoincrement())
`,
      "tasks"
    );

    expect(mutationMasks(tasks, [])).toEqual({
      insertOmit: [
        "id",
        "created_at",
        "updated_at",
        "token",
        "slug",
        "short_id",
        "external_id",
        "uuid_default",
        "auto_id",
      ],
      insertPartial: ["note", "status", "position"],
      updateOmit: [
        "id",
        "created_at",
        "updated_at",
        "token",
        "slug",
        "short_id",
        "external_id",
        "uuid_default",
        "auto_id",
      ],
    });
  });

  it.each(["serial", "bigserial", "smallserial"])(
    "omits %s primary keys from mutations",
    (type) => {
      const users = entity(
        `namespace app:
  entity users:
    id: ${type} @pk
`,
        "users"
      );

      expect(mutationMasks(users, [])).toEqual({
        insertOmit: ["id"],
        insertPartial: [],
        updateOmit: ["id"],
      });
    }
  );

  it("keeps non-generated primary keys required on insert and omits them on update", () => {
    const users = entity(
      `namespace app:
  entity users:
    id: uuid @pk
    nickname: text
`,
      "users"
    );

    expect(mutationMasks(users, [])).toEqual({
      insertOmit: [],
      insertPartial: ["nickname"],
      updateOmit: ["id"],
    });
  });

  it("omits every composite primary-key field on update", () => {
    const memberships = entity(
      `namespace app:
  entity memberships @primary_key(user_id, group_id):
    user_id: uuid
    group_id: uuid
    role: text!
`,
      "memberships"
    );

    expect(mutationMasks(memberships, [])).toEqual({
      insertOmit: [],
      insertPartial: [],
      updateOmit: ["user_id", "group_id"],
    });
  });

  it("omits relation keys and skips relation fields", () => {
    const posts = entity(
      `namespace app:
  entity posts:
    id: serial @pk
    title: text
    author: users
`,
      "posts"
    );

    expect(mutationMasks(posts, ["author", "comments"])).toEqual({
      insertOmit: ["id", "author", "comments"],
      insertPartial: ["title"],
      updateOmit: ["id", "author", "comments"],
    });
  });

  it("recognizes camel-case lifecycle aliases", () => {
    const events = entity(
      `namespace app:
  entity events:
    a: timestamp! @updatedAt
    b: uuid! @onCreate(uuid())
    c: timestamp! @onUpdate(now())
`,
      "events"
    );

    expect(mutationMasks(events, [])).toEqual({
      insertOmit: ["a", "b", "c"],
      insertPartial: [],
      updateOmit: ["a", "b", "c"],
    });
  });

  it("keeps literal string defaults that resemble generated calls writable", () => {
    const events = entity(
      `namespace app:
  entity events:
    id: serial @pk
    literal_now: text! @default('now()')
    literal_uuid: text! @default('uuid()')
    literal_cuid: text! @default('cuid()')
`,
      "events"
    );

    expect(mutationMasks(events, [])).toEqual({
      insertOmit: ["id"],
      insertPartial: ["literal_now", "literal_uuid", "literal_cuid"],
      updateOmit: ["id"],
    });
  });

  it("does not duplicate relation keys already omitted", () => {
    const users = entity(
      `namespace app:
  entity users:
    id: serial @pk
`,
      "users"
    );

    expect(mutationMasks(users, [], ["id", "id"])).toEqual({
      insertOmit: ["id"],
      insertPartial: [],
      updateOmit: ["id"],
    });
  });

  it("classifies fields expanded from partials", () => {
    const users = entity(
      `namespace app:
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at

  entity users:
    id: serial @pk
    ~timestamps
`,
      "users"
    );

    expect(mutationMasks(users, [])).toEqual({
      insertOmit: ["id", "created_at", "updated_at"],
      insertPartial: [],
      updateOmit: ["id", "created_at", "updated_at"],
    });
  });
});
