import { describe, it, expect } from "vitest";
import type { Ref } from "@yeti-org/parse";
import { buildRef, disambiguateInverses } from "../relations";

function ref(
  sourceTable: string,
  sourceColumns: string[],
  targetTable: string,
  options?: string[],
  targetNamespace?: string
): Ref {
  return buildRef({
    sourceTable,
    sourceColumns,
    targetNamespace,
    targetTable,
    targetColumns: ["id"],
    options,
  });
}

describe("buildRef", () => {
  it("omits attributes when there are no options", () => {
    const result = buildRef({
      sourceTable: "posts",
      sourceColumns: ["user_id"],
      targetTable: "users",
      targetColumns: ["id"],
    });

    expect(result.operator).toBe(">");
    expect(result.left).toEqual({ table: "posts", columns: ["user_id"] });
    expect(result.right).toEqual({
      namespace: undefined,
      table: "users",
      columns: ["id"],
    });
    expect(result.attributes).toBeUndefined();
  });

  it("stores options as key/value ref attributes", () => {
    const result = ref("posts", ["user_id"], "users", [
      "onDelete: cascade",
      "map: posts_user_fk",
    ]);

    expect(result.attributes).toEqual([
      {
        name: "ref",
        params: ["onDelete: cascade", "map: posts_user_fk"],
        paramKinds: ["keyValue", "keyValue"],
      },
    ]);
  });
});

describe("disambiguateInverses", () => {
  it("skips many-to-many refs", () => {
    const refs = [
      { ...ref("posts", ["id"], "tags"), operator: "<>" as const },
      { ...ref("posts", ["id"], "tags"), operator: "<>" as const },
    ];

    disambiguateInverses(refs);

    expect(refs[1]?.attributes).toBeUndefined();
  });

  it("skips self-references", () => {
    const refs = [ref("users", ["manager_id"], "Users"), ref("users", ["backup_id"], "Users")];

    disambiguateInverses(refs);

    expect(refs[1]?.attributes).toBeUndefined();
  });

  it("adds an inverse to the second and later refs to the same target", () => {
    const refs = [
      ref("posts", ["author_id"], "users", ["map: author_fk"]),
      ref("posts", ["editor_id"], "users", ["map: editor_fk"]),
      ref("posts", ["reviewer_id"], "users", ["map: reviewer_fk"]),
    ];

    disambiguateInverses(refs);

    expect(refs[0]?.attributes?.[0]?.params).toEqual(["map: author_fk"]);
    expect(refs[1]?.attributes?.[0]?.params).toEqual([
      "map: editor_fk",
      "inverse: posts_editor",
    ]);
    expect(refs[2]?.attributes?.[0]?.params).toEqual([
      "map: reviewer_fk",
      "inverse: posts_reviewer",
    ]);
  });

  it("uses a joined column name for composite source refs", () => {
    const refs = [
      ref("items", ["order_id", "region"], "orders"),
      ref("items", ["order_id", "region"], "orders"),
    ];

    disambiguateInverses(refs);

    expect(refs[1]?.attributes?.[0]?.params).toEqual([
      "inverse: items_order_id_region",
    ]);
  });

  it("creates ref attributes when the duplicate ref has no options", () => {
    const refs = [ref("posts", ["author_id"], "users"), ref("posts", ["editor_id"], "users")];

    disambiguateInverses(refs);

    expect(refs[1]?.attributes).toEqual([
      {
        name: "ref",
        params: ["inverse: posts_editor"],
        paramKinds: ["keyValue"],
      },
    ]);
  });

  it("handles a duplicate ref whose attribute has no param kinds", () => {
    const refs = [
      {
        ...ref("posts", ["author_id"], "users"),
        attributes: [{ name: "ref", params: [] }],
      },
      {
        ...ref("posts", ["editor_id"], "users"),
        attributes: [{ name: "ref", params: [] }],
      },
    ];

    disambiguateInverses(refs);

    expect(refs[1]?.attributes).toEqual([
      {
        name: "ref",
        params: ["inverse: posts_editor"],
        paramKinds: ["keyValue"],
      },
    ]);
  });

  it("keys inverse detection by target namespace", () => {
    const refs = [
      ref("posts", ["author_id"], "users", [], "auth"),
      ref("posts", ["editor_id"], "users", [], "auth"),
      ref("posts", ["owner_id"], "users", [], "admin"),
    ];

    disambiguateInverses(refs);

    expect(refs[1]?.attributes?.[0]?.params).toEqual([
      "inverse: posts_editor",
    ]);
    expect(refs[2]?.attributes).toBeUndefined();
  });

  it("keeps a source column that does not end in _id", () => {
    const refs = [
      ref("posts", ["author"], "users"),
      ref("posts", ["editor"], "users"),
    ];

    disambiguateInverses(refs);

    expect(refs[1]?.attributes?.[0]?.params).toEqual(["inverse: posts_editor"]);
  });
});
