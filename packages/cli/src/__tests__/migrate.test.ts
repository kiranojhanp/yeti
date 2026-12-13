import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { PostgresGenerator } from "@yeti-org/pg-generator";
import { generateTypes } from "@yeti-org/ts";
import { migrateSource } from "../commands/migrate";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function sql(source: string) {
  return new PostgresGenerator().generateSQL(ast(source));
}

describe("migrateSource", () => {
  it("migrates an inline foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade, map: 'posts_author_fk')
`;

    const result = migrateSource(source);

    expect(result.ok).toBe(true);
    expect(result.migrated).toBe(1);
    expect(result.code).toContain(
      "ref posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']"
    );
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("uses the one-to-one operator for a unique foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer! @unique @fk(> users.id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref users.id - profiles.user_id");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a composite body foreign key", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    id: serial @pk
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref order_items.(order_id, region) > orders.(id, region) [onDelete: cascade]"
    );
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("uses the one-to-one operator for a unique composite key", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @unique(order_id, region)
    @fk((order_id, region), > orders.(id, region))
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref orders.(id, region) - order_items.(order_id, region)"
    );
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a relation field and its paired back-relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.author_id > users.id [as: author, inverse: posts]"
    );
    expect(result.code).not.toContain("author: users");
    expect(result.code).not.toContain("posts: posts[]");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("carries @relation metadata onto the ref", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('PostAuthor', >, from: author_id, map: 'posts_author_fk', onDelete: restrict)
`;

    const result = migrateSource(source);

    expect(result.code).toContain("as: author");
    expect(result.code).toContain("inverse: posts");
    expect(result.code).toContain("map: 'posts_author_fk'");
    expect(result.code).toContain("onDelete: restrict");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("preserves comments when migrating a relation field", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    # Back relation note
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    /// Author of the post.
    author: users # inline author
`;

    const result = migrateSource(source);

    expect(result.skipped).not.toContainEqual(
      expect.objectContaining({ reason: "comment" })
    );
    expect(result.code).toContain("/// Author of the post.");
    expect(result.code).toContain("# Back relation note");
    expect(result.code).toContain("inline author");
    expect(result.code).toContain(
      "ref posts.author_id > users.id [as: author, inverse: posts]"
    );
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates an implicit many-to-many pair", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref posts.id <> tags.id");
    expect(result.code).not.toContain("tags: tags[]");
    expect(result.code).not.toContain("posts: posts[]");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a through relation to a through ref", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
  entity post_tags:
    post_id: integer! @fk(> posts.id)
    tag_id: integer! @fk(> tags.id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.id <> tags.id [through: post_tags]"
    );
    expect(result.code).not.toContain("tags: tags[]");
    expect(result.skipped).not.toContainEqual(
      expect.objectContaining({ reason: "through-unsupported" })
    );
    expect(sql(result.code)).toBe(sql(source));
    expect(sql(result.code)).not.toContain('"posts_tags"');
    expect(generateTypes(ast(result.code))).toContain("tags?: Tags[];");
    expect(generateTypes(ast(result.code))).toContain("posts?: Posts[];");
  });

  it("migrates a logical-only relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref posts.author ~> users");
    expect(result.code).not.toContain("author: users");
    expect(result.skipped).toEqual([]);
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a logical back-relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref users.posts ~< posts");
    expect(result.code).not.toContain("posts: posts[]");
    expect(result.code).not.toContain("@fk");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a logical one-to-one pair", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    user: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref users.account ~- profiles [inverse: user]"
    );
    expect(result.code).not.toContain("account: profiles");
    expect(result.code).not.toContain("user: users");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("preserves logical property names and types", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author: users
`;

    const result = migrateSource(source);
    const output = generateTypes(ast(result.code));

    expect(result.code).toContain("ref posts.author ~> users [inverse: posts]");
    expect(output).toContain("author?: Users;");
    expect(output).toContain("posts?: Posts[];");
  });

  it("is idempotent", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
`;

    const once = migrateSource(source);
    const twice = migrateSource(once.code);

    expect(twice.code).toBe(once.code);
    expect(twice.changed).toBe(false);
    expect(twice.migrated).toBe(0);
  });

  it("preserves imports", () => {
    const source = `use * from './shared.yeti'

namespace app:
  entity users:
    id: serial @pk
`;

    const result = migrateSource(source);

    expect(result.code.startsWith("use * from './shared.yeti'\n\n")).toBe(true);
  });

  it("preserves import syntax and comments", () => {
    const source = `import './shared.yeti' # shared definitions

namespace app:
  entity users:
    id: serial @pk
`;

    const result = migrateSource(source);

    expect(
      result.code.startsWith("import './shared.yeti' # shared definitions\n\n")
    ).toBe(true);
  });

  it("reports an unsupported field-level foreign key", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(users)
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unresolved-target" })
    );
    expect(result.code).toContain("@fk(users)");
  });

  it("does not duplicate an entity-level unique constraint", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer! @fk(> users.id)
    @unique(user_id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain("ref users.id - profiles.user_id");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("migrates a paired M:N relation with through:", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[] @relation(through: post_tags)
  entity post_tags:
    post_id: integer! @fk(> posts.id)
    tag_id: integer! @fk(> tags.id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.id <> tags.id [through: post_tags]"
    );
    expect(result.code).not.toContain("tags: tags[]");
    expect(result.code).not.toContain("posts: posts[]");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("does not emit duplicate refs for a self many-to-many pair", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    friends: users[]
    friend_of: users[]
`;

    const result = migrateSource(source);

    expect(result.code).not.toContain("<>");
    expect(result.migrated).toBe(0);
    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("skips M:N when primary keys are not named id", () => {
    const source = `namespace app:
  entity posts:
    key: serial @pk
    tags: tags[]
  entity tags:
    key: serial @pk
    posts: posts[]
`;

    const result = migrateSource(source);

    expect(result.code).not.toContain("<>");
    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("disambiguates two bare foreign keys to the same target", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    editor_id: integer! @fk(> users.id)
`;

    const result = migrateSource(source);

    expect(result.migrated).toBe(2);
    expect(result.code).toContain("inverse:");
    expect(result.skipped).toEqual([]);
    expect(sql(result.code)).toBe(sql(source));
    expect(generateTypes(ast(result.code))).toContain("posts?: Posts[];");
    expect(generateTypes(ast(result.code))).toContain(
      "posts_editor?: Posts[];"
    );
  });

  it("skips a foreign key whose property collides with a scalar field", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user: text
    user_id: integer! @fk(> users.id)
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("@fk(> users.id)");
  });

  it("does not create a ref that collides with an imported relation field", () => {
    const source = `use * from './users.yeti'

namespace app:
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
`;

    const result = migrateSource(source);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("author: users");
    expect(result.code).toContain("@fk(> users.id)");
  });

  it("uses map: from the paired M:N side", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[] @relation(map: 'custom_join')
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.id <> tags.id [map: 'custom_join']"
    );
    expect(sql(result.code)).toBe(sql(source));
  });

  it("keeps an array inverse when a unique FK has an array back-relation", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @unique @fk(> users.id)
    author: users
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref posts.author_id > users.id [as: author, inverse: posts]"
    );
    expect(generateTypes(ast(result.code))).toContain("posts?: Posts[];");
    expect(sql(result.code)).toBe(sql(source));
  });

  it("preserves a scalar one-to-one back-relation name", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    user_id: integer! @unique @fk(> users.id)
    user: users @relation(from: user_id)
`;

    const result = migrateSource(source);

    expect(result.code).toContain(
      "ref users.id - profiles.user_id [as: user, inverse: account]"
    );
    expect(result.code).not.toContain("account: profiles");
    expect(result.code).not.toContain("user: users");
    expect(result.skipped).toEqual([]);
    expect(sql(result.code)).toBe(sql(source));
  });

  it("returns an empty result for empty input", () => {
    const result = migrateSource("");

    expect(result).toMatchObject({
      ok: true,
      code: "",
      changed: false,
      migrated: 0,
      skipped: [],
      errors: [],
    });
  });

  it("leaves a logical relation to an unknown entity untouched", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    id: serial @pk
    author: ghosts
`);

    expect(result.skipped).toEqual([]);
    expect(result.code).toContain("author: ghosts");
  });

  it("leaves an array relation to an unknown entity untouched", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    id: serial @pk
    tags: ghosts[]
`);

    expect(result.skipped).toEqual([]);
    expect(result.code).toContain("tags: ghosts[]");
  });

  it("skips a scalar relation with through:", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
  entity post_users:
    post_id: integer!
    user_id: integer!
  entity posts:
    id: serial @pk
    author: users @relation(through: post_users)
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "through-unsupported" })
    );
  });

  it("skips a many-to-many pair with conflicting through entities", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
    posts: posts[] @relation(through: other_tags)
  entity post_tags:
    post_id: integer!
    tag_id: integer!
  entity other_tags:
    post_id: integer!
    tag_id: integer!
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "through-unsupported" })
    );
  });

  it("skips a many-to-many pair with conflicting map names", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(map: 'one')
  entity tags:
    id: serial @pk
    posts: posts[] @relation(map: 'two')
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("skips a relation that uses both through: and map:", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags, map: 'custom')
  entity tags:
    id: serial @pk
    posts: posts[]
  entity post_tags:
    post_id: integer!
    tag_id: integer!
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("finds a single-column entity primary key", () => {
    const result = migrateSource(`namespace app:
  entity posts @primary_key(post_id):
    post_id: serial
    tags: tags[]
  entity tags @primary_key(tag_id):
    tag_id: serial
    posts: posts[]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("skips many-to-many relations when an entity has no primary key", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    name: text
    tags: tags[]
  entity tags:
    name: text
    posts: posts[]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("migrates a namespace-qualified inline foreign key", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> auth.users.id)
`);

    expect(result.code).toContain("ref posts.user_id > auth.users.id");
  });

  it("ignores entity-level foreign keys that are not composite", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    @fk(users)
`);

    expect(result.code).toContain("@fk(users)");
    expect(result.migrated).toBe(0);
  });

  it("checks tuple uniqueness against entity-level constraints", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id)
    @unique(user_id, id)
`);

    expect(result.code).toContain("ref posts.user_id > users.id");
  });

  it("carries onUpdate overrides onto the ref", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('PostAuthor', >, from: author_id, map: 'posts_author_fk', onDelete: cascade, onUpdate: restrict)
`);

    expect(result.code).toContain("onUpdate: restrict");
    expect(result.code).toContain("onDelete: cascade");
    expect(result.code).toContain("map: 'posts_author_fk'");
  });

  it("does not migrate a logical relation whose pair already has a foreign key", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    user_id: integer! @fk(> users.id)
    user: users
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "logical-only" })
    );
  });

  it("matches paired fields by relation name", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('A', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('B', >, from: author_id)
`);

    expect(result.code).toContain("inverse: posts_author");
    expect(result.code).toContain("ref users.posts ~< posts");
  });

  it("skips a logical relation whose array pair already has a foreign key", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    accounts_id: integer! @fk(> users.id)
    accounts: users[] @relation(from: accounts_id)
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "logical-only" })
    );
    expect(result.code).toContain("account: profiles");
  });

  it("skips a relation whose backing foreign key is composite", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity posts:
    id: serial @pk
    user_id: integer! @fk((user_id, region), > users.(id, region))
    region: varchar!
    author: users @relation(from: user_id)
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
    expect(result.code).toContain("@fk((user_id, region)");
  });

  it("skips colliding foreign keys for singularized table names", () => {
    const result = migrateSource(`namespace app:
  entity categories:
    id: serial @pk
  entity boxes:
    id: serial @pk
  entity addresses:
    id: serial @pk
  entity posts:
    id: serial @pk
    category: text
    box: text
    address: text
    category_id: integer! @fk(> categories.id)
    box_id: integer! @fk(> boxes.id)
    address_id: integer! @fk(> addresses.id)
`);

    expect(
      result.skipped.filter(
        (skip) => skip.reason === "ambiguous-property"
      )
    ).toHaveLength(3);
    expect(result.code).toContain("category_id: integer! @fk(> categories.id)");
  });

  it("skips a colliding foreign key that already declares an inverse", () => {
    const result = migrateSource(`namespace app:
  entity categories:
    id: serial @pk
  entity posts:
    id: serial @pk
    category: text
    category_id: integer! @fk(> categories.id, inverse: custom)
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("inverse: custom");
  });

  it("ignores non-unique entity-level attributes when checking uniqueness", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id)
    @index(user_id)
`);

    expect(result.code).toContain("ref posts.user_id > users.id");
    expect(result.code).toContain("@index(user_id)");
  });

  it("singularizes table names when the foreign key column is id", () => {
    const result = migrateSource(`namespace app:
  entity categories:
    id: serial @pk
  entity boxes:
    id: serial @pk
  entity addresses:
    id: serial @pk
  entity category_posts:
    post_id: serial @pk
    id: integer! @fk(> categories.id)
    category: text
  entity box_posts:
    post_id: serial @pk
    id: integer! @fk(> boxes.id)
    box: text
  entity address_posts:
    post_id: serial @pk
    id: integer! @fk(> addresses.id)
    address: text
`);

    expect(
      result.skipped.filter(
        (skip) => skip.reason === "ambiguous-property"
      )
    ).toHaveLength(3);
  });

  it("migrates a composite foreign key declared on the entity header", () => {
    const result = migrateSource(`namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items @fk((order_id, region), > orders.(id, region)):
    order_id: integer!
    region: varchar!
`);

    expect(result.code).toContain(
      "ref order_items.(order_id, region) > orders.(id, region)"
    );
  });

  it("does not treat a composite key as unique when the unique tuple length differs", () => {
    const result = migrateSource(`namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @unique(order_id)
    @fk((order_id, region), > orders.(id, region))
`);

    expect(result.code).toContain("ref order_items.(order_id, region) >");
    expect(result.code).not.toContain(
      "ref orders.(id, region) - order_items.(order_id, region)"
    );
  });

  it("keeps relation options from the foreign key when from: overrides them", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade, map: 'old', onUpdate: cascade, custom: yes)
    author: users @relation('PostAuthor', >, from: author_id, map: 'new', onDelete: restrict, onUpdate: restrict)
`);

    expect(result.code).toContain("map: 'new'");
    expect(result.code).toContain("onDelete: restrict");
    expect(result.code).toContain("onUpdate: restrict");
    expect(result.code).toContain("custom: yes");
    expect(result.code).not.toContain("map: 'old'");
  });

  it("singularizes table names ending in ss", () => {
    const result = migrateSource(`namespace app:
  entity address:
    id: serial @pk
  entity address_posts:
    post_id: serial @pk
    id: integer! @fk(> address.id)
    address: text
`);

    expect(
      result.skipped.filter(
        (skip) => skip.reason === "ambiguous-property"
      )
    ).toHaveLength(1);
  });

  it("uses an entity-level unique attribute as a fallback primary key check", () => {
    const result = migrateSource(`namespace app:
  entity posts @unique(name):
    name: text
    tags: tags[]
  entity tags @unique(name):
    name: text
    posts: posts[]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("skips a many-to-many relation whose property collides with a ref", () => {
    const result = migrateSource(`namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
  entity other:
    id: serial @pk
  ref X: posts.id > other.id [as: tags]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("tags: tags[]");
  });

  it("migrates a composite foreign key without a local tuple", () => {
    const result = migrateSource(`namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    id: integer!
    region: varchar!
    @fk(> orders.(id, region))
`);

    expect(result.code).toContain(
      "ref order_items.(id, region) > orders.(id, region)"
    );
  });

  it("uses the forward operator for a logical pair with an array inverse", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    accounts: users[]
`);

    expect(result.code).toContain("ref users.account ~> profiles");
    expect(result.code).toContain("inverse: accounts");
  });

  it("skips an implicit many-to-many pair with a composite primary key", () => {
    const result = migrateSource(`namespace app:
  entity posts @primary_key(post_id, region):
    post_id: serial
    region: text
    tags: tags[]
  entity tags @primary_key(tag_id, region):
    tag_id: serial
    region: text
    posts: posts[]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "unsupported-relation" })
    );
  });

  it("singularizes the target when the foreign key column strips to nothing", () => {
    const result = migrateSource(`namespace app:
  entity categories:
    id: serial @pk
  entity posts:
    id: serial @pk
    category: text
    _id: integer! @fk(> categories.id)
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
  });

  it("skips a composite foreign key that collides with a scalar property", () => {
    const result = migrateSource(`namespace app:
  entity categories:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity post_categories:
    id: integer!
    region: varchar!
    category: text
    @fk((id, region), > categories.(id, region))
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("@fk((id, region)");
  });

  it("skips a logical relation whose property is already supplied by a ref", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author: users
  ref X: posts.id > users.id [as: author]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("author: users");
  });

  it("removes a leftover array relation that a ref already covers", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('A', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('B', >, from: author_id)
  ref X: posts.author_id > users.id [as: author]
`);

    expect(result.code).not.toContain("posts: posts[]");
    expect(result.skipped).not.toContainEqual(
      expect.objectContaining({ reason: "comment" })
    );
  });

  it("skips an array relation whose property is already supplied by a ref", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
  entity teams:
    id: serial @pk
  ref X: users.id > teams.id [as: posts]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("posts: posts[]");
  });

  it("continues past a foreign key field that a relation already claimed", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author: users
    author_id: integer! @fk(> users.id)
`);

    expect(result.code).toContain("ref posts.author_id > users.id");
    expect(result.code).not.toContain("author: users");
    expect(result.skipped).toEqual([]);
  });

  it("keeps a commented leftover relation field that a ref already covers", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    /// The posts written by this user.
    posts: posts[] @relation('A', <)
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation('B', >, from: author_id)
  ref X: posts.author_id > users.id [as: author]
`);

    expect(result.code).toContain("posts: posts[]");
    expect(result.code).toContain("/// The posts written by this user.");
    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "comment" })
    );
  });

  it("skips a paired logical relation when its property is already supplied by a ref", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    account: profiles
  entity profiles:
    id: serial @pk
    accounts: users[]
  entity teams:
    id: serial @pk
  ref X: users.id > teams.id [as: account]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("account: profiles");
    expect(result.code).toContain("accounts: users[]");
  });

  it("skips a paired scalar relation when its property is already supplied by a ref", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
    posts: posts[]
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
  ref X: posts.author_id > users.id [as: author]
`);

    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("author: users");
  });

  it("skips a relation whose property collides with an existing ref", () => {
    const result = migrateSource(`namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
  ref X: posts.author_id > users.id [as: author]
`);

    expect(result.skipped.some((skip) =>
      ["ambiguous-property", "logical-only"].includes(skip.reason)
    )).toBe(true);
    expect(result.code).toContain("author: users");
  });
});

describe("many-to-many edge cases", () => {
  it("reports a through relation whose target has no single-column primary key", () => {
    const source = `namespace app:
  entity posts:
    slug: text!
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
    posts: posts[] @relation(through: post_tags)
  entity post_tags:
    post_slug: text!
    tag_id: integer!
`;

    const result = migrateSource(source);

    expect(result.migrated).toBe(0);
    expect(result.skipped).toContainEqual(
      expect.objectContaining({
        reason: "unsupported-relation",
        message: expect.stringContaining("needs single-column primary keys"),
      })
    );
    expect(result.code).toContain("tags: tags[] @relation(through: post_tags)");
  });

  it("infers local columns from the target when a composite fk omits the tuple", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    id: serial @pk
    order_id: integer!
    region: varchar!
    @fk(> orders.(id, region))
`;

    const result = migrateSource(source);

    expect(result.migrated).toBe(1);
    expect(result.code).toContain(
      "ref order_items.(id, region) > orders.(id, region)"
    );
    expect(sql(result.code)).toBe(sql(source));
  });

  it("skips a paired many-to-many when an existing ref owns the property", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]
  entity tags:
    id: serial @pk
    posts: posts[]
  entity teams:
    id: serial @pk
  ref X: posts.id > teams.id [as: tags]
`;

    const result = migrateSource(source);

    expect(result.migrated).toBe(0);
    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("tags: tags[]");
    expect(result.code).toContain("posts: posts[]");
  });

  it("skips a one-sided through relation when an existing ref owns the property", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(through: post_tags)
  entity tags:
    id: serial @pk
  entity post_tags:
    post_id: integer!
    tag_id: integer!
  entity teams:
    id: serial @pk
  ref X: posts.id > teams.id [as: tags]
`;

    const result = migrateSource(source);

    expect(result.migrated).toBe(0);
    expect(result.skipped).toContainEqual(
      expect.objectContaining({ reason: "ambiguous-property" })
    );
    expect(result.code).toContain("tags: tags[] @relation(through: post_tags)");
  });
});

describe("explicit many-to-many with a scalar reverse", () => {
  it("migrates both sides without pairing them", () => {
    const source = `namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>)
  entity tags:
    id: serial @pk
    posts: posts
`;

    const result = migrateSource(source);

    expect(result.migrated).toBe(2);
    expect(result.code).toContain("ref tags.posts ~> posts");
    expect(result.code).toContain("ref posts.id <> tags.id [inverse: posts_id]");
  });
});
