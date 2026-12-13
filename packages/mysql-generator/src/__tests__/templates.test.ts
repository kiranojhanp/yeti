import { describe, it, expect } from "vitest";
import { MySQLTemplates } from "../templates";

describe("MySQL templates", () => {
  const templates = new MySQLTemplates();

  it("renders schema, view, and table statements", () => {
    expect(templates.schema("`app`")).toBe("CREATE SCHEMA IF NOT EXISTS `app`;");
    expect(templates.enum("`app`", "`status`", "'a', 'b'")).toBe("");
    expect(templates.view("`app`", "`v`", "SELECT 1")).toBe(
      "CREATE VIEW `app`.`v` AS SELECT 1;"
    );
    expect(templates.view("`app`", "`v`", "SELECT 1;")).toBe(
      "CREATE VIEW `app`.`v` AS SELECT 1;"
    );
    expect(templates.table("`app`", "`t`", "`id` INT")).toBe(
      "CREATE TABLE `app`.`t` (\n  `id` INT\n);"
    );
  });

  it("renders a derived index name and sanitizes it", () => {
    expect(
      templates.index("`app`", "`users`", [
        { name: "created_at", sql: "`created_at`" },
        { name: "id", sql: "`id`" },
      ])
    ).toBe(
      "CREATE INDEX `users_created_at_id_idx` ON `app`.`users` (`created_at`, `id`);"
    );
    expect(templates.index("`app`", "weird name!", [{ name: "a b", sql: "`a`" }])).toContain(
      "`weird_name__a_b_idx`"
    );
  });

  it("escapes a custom index name", () => {
    expect(
      templates.index("`app`", "`t`", [{ name: "a", sql: "`a`" }], {
        name: "we`ird",
      })
    ).toContain("CREATE INDEX `we``ird`");
  });

  it("emits USING for supported access methods only", () => {
    const columns = [{ name: "a", sql: "`a`" }];

    expect(templates.index("`app`", "`t`", columns, { type: "BTREE" })).toContain(
      "USING BTREE"
    );
    expect(templates.index("`app`", "`t`", columns, { type: "gin" })).not.toContain(
      "USING"
    );
  });

  it("wraps expression columns and applies sort to them", () => {
    expect(
      templates.index("`app`", "`t`", [
        { name: "lower(a)", sql: "lower(a)", expression: true, sort: "desc" },
      ])
    ).toContain("((lower(a)) DESC)");
  });

  it("applies an index-level sort and prefix length", () => {
    expect(
      templates.index("`app`", "`t`", [{ name: "a", sql: "`a`" }], {
        sort: "asc",
        length: 12,
      })
    ).toContain("(`a`(12) ASC)");
  });

  it("lists full-text columns without prefix or sort", () => {
    expect(
      templates.index("`app`", "`t`", [{ name: "a", sql: "`a`" }], {
        fulltext: true,
      })
    ).toContain("CREATE FULLTEXT INDEX `t_a_fts_idx` ON `app`.`t` (`a`);");
  });

  it("renders a unique index", () => {
    expect(templates.uniqueIndex("`app`", "`users`", "`email`")).toBe(
      "CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);"
    );
  });

  it("uses the field name when no constraint name is provided", () => {
    expect(
      templates.foreignKey({
        namespace: "`app`",
        tableName: "`posts`",
        fieldName: "`user_id`",
        targetNamespace: "`app`",
        targetTable: "`users`",
        targetColumn: "`id`",
      })
    ).toContain("ADD CONSTRAINT `user_id` FOREIGN KEY");
  });

  it("emits ON UPDATE for single and composite foreign keys", () => {
    expect(
      templates.foreignKey({
        namespace: "`app`",
        tableName: "`posts`",
        fieldName: "`user_id`",
        constraintName: "`posts_fk`",
        targetNamespace: "`app`",
        targetTable: "`users`",
        targetColumn: "`id`",
        onDelete: "CASCADE",
        onUpdate: "RESTRICT",
      })
    ).toContain("ON DELETE CASCADE ON UPDATE RESTRICT;");

    expect(
      templates.compositeForeignKey({
        namespace: "`app`",
        tableName: "`items`",
        constraintName: "`items_fk`",
        columns: ["`a`", "`b`"],
        targetNamespace: "`app`",
        targetTable: "`orders`",
        targetColumns: ["`id`", "`region`"],
        onDelete: "CASCADE",
        onUpdate: "SET DEFAULT",
      })
    ).toContain("ON DELETE CASCADE ON UPDATE SET DEFAULT;");
  });

  it("defaults foreign keys to SET NULL", () => {
    expect(
      templates.compositeForeignKey({
        namespace: "`app`",
        tableName: "`items`",
        constraintName: "`items_fk`",
        columns: ["`a`"],
        targetNamespace: "`app`",
        targetTable: "`orders`",
        targetColumns: ["`id`"],
      })
    ).toContain("ON DELETE SET NULL;");
  });
});
