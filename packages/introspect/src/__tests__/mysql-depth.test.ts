import { describe, it, expect } from "vitest";
import { introspectMySQL } from "../mysql";
import type { MySQLQueryable } from "../mysql";
import { renderSchema } from "../render";

type Row = Record<string, unknown>;

let position = 0;

function column(
  table: string,
  name: string,
  dataType: string,
  overrides: Partial<Row> = {}
): Row {
  position += 1;
  return {
    table_schema: "app",
    table_name: table,
    column_name: name,
    data_type: dataType,
    column_type: dataType,
    is_nullable: "YES",
    column_default: null,
    character_maximum_length: null,
    numeric_precision: null,
    numeric_scale: null,
    extra: "",
    ordinal_position: position,
    column_comment: "",
    ...overrides,
  };
}

function index(
  table: string,
  name: string,
  columnName: string | null,
  nonUnique: number,
  seq = 1,
  schema = "app"
): Row {
  return {
    table_schema: schema,
    table_name: table,
    index_name: name,
    non_unique: nonUnique,
    seq_in_index: seq,
    column_name: columnName,
  };
}

function constraint(
  table: string,
  name: string,
  type: string,
  columnName: string,
  position = 1,
  schema = "app"
): Row {
  return {
    table_schema: schema,
    table_name: table,
    constraint_name: name,
    constraint_type: type,
    column_name: columnName,
    ordinal_position: position,
  };
}

function fk(
  table: string,
  constraintName: string,
  columnName: string,
  targetTable: string,
  targetColumn: string,
  position = 1,
  targetSchema = "app",
  schema = "app"
): Row {
  return {
    constraint_name: constraintName,
    table_schema: schema,
    table_name: table,
    column_name: columnName,
    foreign_table_schema: targetSchema,
    foreign_table_name: targetTable,
    foreign_column_name: targetColumn,
    ordinal_position: position,
  };
}

function makeFake(rows: {
  schemas: Row[];
  columns: Row[];
  tableComments: Row[];
  constraints: Row[];
  indexes: Row[];
  referential: Row[];
  foreignKeys: Row[];
}): MySQLQueryable {
  return {
    async query<T>(sql: string): Promise<[T[], unknown]> {
      let result: Row[] = [];
      if (sql.includes("information_schema.schemata")) result = rows.schemas;
      else if (sql.includes("information_schema.columns c")) result = rows.columns;
      else if (sql.includes("table_comment")) result = rows.tableComments;
      else if (sql.includes("information_schema.table_constraints"))
        result = rows.constraints;
      else if (sql.includes("information_schema.statistics"))
        result = rows.indexes;
      else if (sql.includes("information_schema.referential_constraints"))
        result = rows.referential;
      else if (sql.includes("referenced_table_name"))
        result = rows.foreignKeys;
      return [result as T[], undefined];
    },
  };
}

const columns: Row[] = [
  column("usertable", "id", "int", {
    is_nullable: "NO",
    extra: "auto_increment",
    column_type: "int(11)",
    numeric_precision: 10,
    numeric_scale: 0,
  }),
  column("usertable", "email", "varchar", {
    is_nullable: "NO",
    character_maximum_length: 255,
    column_type: "varchar(255)",
    column_comment: "Login email",
  }),
  column("usertable", "status", "enum", {
    column_type: "enum('active','inactive')",
    column_default: "active",
  }),
  column("usertable", "empty_enum", "enum", { column_type: "enum()" }),
  column("usertable", "tiny_bool", "tinyint", { column_type: "tinyint(1)" }),
  column("usertable", "tiny_num", "tinyint", { column_type: "tinyint(4)" }),
  column("usertable", "big", "bigint", {
    extra: "auto_increment",
    column_type: "bigint(20)",
    numeric_precision: 20,
    numeric_scale: 0,
  }),
  column("usertable", "small", "smallint", {
    extra: "auto_increment",
    column_type: "smallint(6)",
    numeric_precision: 5,
    numeric_scale: 0,
  }),
  column("usertable", "medium", "mediumint"),
  column("usertable", "year_col", "year"),
  column("usertable", "bit_col", "bit", { column_type: "bit(1)" }),
  column("usertable", "varlen", "varchar", { character_maximum_length: 10 }),
  column("usertable", "varnolen", "varchar"),
  column("usertable", "char_col", "char", {
    character_maximum_length: 5,
    column_type: "char(5)",
  }),
  column("usertable", "charnolen", "char"),
  column("usertable", "text_col", "text"),
  column("usertable", "tiny_text", "tinytext"),
  column("usertable", "medium_text", "mediumtext"),
  column("usertable", "long_text", "longtext"),
  column("usertable", "dt", "datetime"),
  column("usertable", "ts", "timestamp"),
  column("usertable", "d", "date"),
  column("usertable", "t", "time"),
  column("usertable", "dec", "decimal", {
    column_type: "decimal(10,2)",
    numeric_precision: 10,
    numeric_scale: 2,
  }),
  column("usertable", "num", "numeric"),
  column("usertable", "dec_no_scale", "decimal", {
    numeric_precision: 10,
    numeric_scale: null,
  }),
  column("usertable", "f", "float"),
  column("usertable", "dbl", "double"),
  column("usertable", "real_col", "real"),
  column("usertable", "js", "json"),
  column("usertable", "bin", "binary", { column_type: "binary(16)" }),
  column("usertable", "vbin", "varbinary", { column_type: "varbinary(16)" }),
  column("usertable", "blob_col", "blob"),
  column("usertable", "tiny_blob", "tinyblob"),
  column("usertable", "medium_blob", "mediumblob"),
  column("usertable", "long_blob", "longblob"),
  column("usertable", "other", "geometry"),
  column("defaults", "id", "int", {
    is_nullable: "NO",
    extra: "auto_increment",
  }),
  column("defaults", "def_bool", "tinyint", {
    column_type: "tinyint(1)",
    column_default: "1",
  }),
  column("defaults", "def_bool_false", "tinyint", {
    column_type: "tinyint(1)",
    column_default: "0",
  }),
  column("defaults", "def_bool_true", "tinyint", {
    column_type: "tinyint(1)",
    column_default: "true",
  }),
  column("defaults", "def_bool_other", "tinyint", {
    column_type: "tinyint(1)",
    column_default: "2",
  }),
  column("defaults", "def_num", "int", { column_default: "42" }),
  column("defaults", "def_zero", "int", { column_default: "0" }),
  column("defaults", "def_str", "varchar", { column_default: "'hello'" }),
  column("defaults", "def_quote", "varchar", { column_default: "'it''s'" }),
  column("defaults", "def_utf8", "varchar", { column_default: "_utf8mb4'hi'" }),
  column("defaults", "def_utf8_2", "varchar", { column_default: "_utf8'hi'" }),
  column("defaults", "def_now", "timestamp", {
    column_default: "CURRENT_TIMESTAMP(6)",
  }),
  column("defaults", "def_date", "date", { column_default: "CURRENT_DATE" }),
  column("defaults", "def_time", "time", { column_default: "CURRENT_TIME" }),
  column("defaults", "def_true", "varchar", { column_default: "true" }),
  column("defaults", "def_false", "varchar", { column_default: "false" }),
  column("defaults", "def_func", "varchar", { column_default: "uuid()" }),
  column("defaults", "def_ident", "varchar", { column_default: "foo" }),
  column("defaults", "def_unknown", "varchar", { column_default: "a b" }),
  column("defaults", "def_null", "varchar", { column_default: "NULL" }),
  column("defaults", "def_empty", "varchar", { column_default: "" }),
  column("posts", "id", "bigint", {
    is_nullable: "NO",
    extra: "auto_increment",
    numeric_precision: 20,
    numeric_scale: 0,
  }),
  column("posts", "user_id", "int", { is_nullable: "NO" }),
  column("posts", "status", "enum", { column_type: "enum('draft','published')" }),
  column("posts", "body", "text", { column_comment: "Post body" }),
  column("orders", "a", "int", { is_nullable: "NO" }),
  column("orders", "b", "int", { is_nullable: "NO" }),
  column("order_items", "a", "int", { is_nullable: "NO" }),
  column("order_items", "b", "int", { is_nullable: "NO" }),
  column("items2", "a", "int", { is_nullable: "NO" }),
  column("items2", "b", "int", { is_nullable: "NO" }),
  column("fallback_items", "a", "int"),
  column("fallback_items", "b", "int"),
  column("fallback_items2", "a", "int"),
  column("fallback_items2", "b", "int"),
  column("weird_refs", "weird_id", "int"),
  column("missing_refs", "ghost_id", "int"),
  column("people", "id", "int", { is_nullable: "NO" }),
  column("self_refs", "id", "int", { is_nullable: "NO" }),
  column("self_refs", "author_id", "int"),
  column("self_refs", "editor_id", "int"),
  column("cross_refs", "other_id", "int"),
  column("cross_composite", "a", "int"),
  column("cross_composite", "b", "int"),
  column("cross_fallback", "a", "int"),
  column("cross_fallback", "b", "int"),
  column("named_same", "owner", "int"),
  column("constraint_things", "u1", "int"),
  column("constraint_things", "u2", "varchar"),
  column("constraint_things", "u3", "varchar"),
  column("constraint_things", "u4", "varchar"),
  column("constraint_things", "u5", "varchar"),
  {
    ...column("archive_table", "id", "int"),
    table_schema: "archive",
  },
  {
    ...column("archive_pairs", "a", "int"),
    table_schema: "archive",
  },
  {
    ...column("archive_pairs", "b", "int"),
    table_schema: "archive",
  },
  {
    ...column("ignored_table", "id", "int"),
    table_schema: "ignored",
  },
];

const constraints: Row[] = [
  constraint("usertable", "PRIMARY", "PRIMARY KEY", "id"),
  constraint("posts", "PRIMARY", "PRIMARY KEY", "id"),
  constraint("orders", "PRIMARY", "PRIMARY KEY", "a", 1),
  constraint("orders", "PRIMARY", "PRIMARY KEY", "b", 2),
  constraint("constraint_things", "PRIMARY", "PRIMARY KEY", "u1"),
  constraint("constraint_things", "uq_u2", "UNIQUE", "u2"),
  constraint("constraint_things", "uq_u3u4", "UNIQUE", "u3", 1),
  constraint("constraint_things", "uq_u3u4", "UNIQUE", "u4", 2),
  constraint("archive_table", "PRIMARY", "PRIMARY KEY", "id", 1, "archive"),
  constraint("ignored_table", "PRIMARY", "PRIMARY KEY", "id", 1, "ignored"),
];

const indexes: Row[] = [
  index("usertable", "PRIMARY", "id", 0),
  index("posts", "PRIMARY", "id", 0),
  index("orders", "PRIMARY", "a", 0, 1),
  index("orders", "PRIMARY", "b", 0, 2),
  index("constraint_things", "PRIMARY", "u1", 0),
  index("constraint_things", "uq_u2", "u2", 0),
  index("constraint_things", "uq_u3u4", "u3", 0, 1),
  index("constraint_things", "uq_u3u4", "u4", 0, 2),
  index("constraint_things", "idx_u5", "u5", 0),
  index("constraint_things", "idx_u2", "u2", 1),
  index("constraint_things", "idx_u3_u4", "u3", 1, 1),
  index("constraint_things", "idx_u3_u4", "u4", 1, 2),
  index("constraint_things", "idx_u3_u4_uq", "u3", 0, 1),
  index("constraint_things", "idx_u3_u4_uq", "u4", 0, 2),
  index("constraint_things", "idx_expr", null, 1),
  index("archive_table", "idx_archive", "id", 1, 1, "archive"),
  index("ignored_table", "idx_ignored", "id", 1, 1, "ignored"),
];

const referential: Row[] = [
  {
    constraint_schema: "app",
    constraint_name: "posts_user_fk",
    delete_rule: "CASCADE",
    update_rule: "CASCADE",
  },
  {
    constraint_schema: "app",
    constraint_name: "order_items_order_fk",
    delete_rule: "SET NULL",
    update_rule: "CASCADE",
  },
  {
    constraint_schema: "app",
    constraint_name: "items2_order_fk",
    delete_rule: "RESTRICT",
    update_rule: "SET DEFAULT",
  },
  {
    constraint_schema: "app",
    constraint_name: "fallback_composite_fk",
    delete_rule: "CASCADE",
    update_rule: "NO ACTION",
  },
  {
    constraint_schema: "app",
    constraint_name: "cross_composite_fk",
    delete_rule: "CASCADE",
    update_rule: "RESTRICT",
  },
  {
    constraint_schema: "app",
    constraint_name: "cross_fallback_fk",
    delete_rule: "NO ACTION",
    update_rule: "CASCADE",
  },
  {
    constraint_schema: "app",
    constraint_name: "missing_fk",
    delete_rule: "CASCADE",
    update_rule: "NO ACTION",
  },
];

const foreignKeys: Row[] = [
  fk("posts", "posts_user_fk", "user_id", "usertable", "id"),
  fk("order_items", "order_items_order_fk", "a", "orders", "a", 1),
  fk("order_items", "order_items_order_fk", "b", "orders", "b", 2),
  fk("items2", "items2_order_fk", "a", "orders", "a", 1),
  fk("items2", "items2_order_fk", "b", "orders", "b", 2),
  fk("fallback_items", "fallback_composite_fk", "a", "missing_table", "a", 1),
  fk("fallback_items", "fallback_composite_fk", "b", "missing_table", "b", 2),
  fk("fallback_items2", "fallback_composite_fk", "a", "missing_table", "a", 1),
  fk("fallback_items2", "fallback_composite_fk", "b", "missing_table", "b", 2),
  fk("weird_refs", "weird_fk", "weird_id", "weird-name", "id"),
  fk("missing_refs", "missing_fk", "ghost_id", "missing_people", "id"),
  fk("self_refs", "self_author_fk", "author_id", "people", "id"),
  fk("self_refs", "self_editor_fk", "editor_id", "people", "id"),
  fk("cross_refs", "cross_fk", "other_id", "archive_table", "id", 1, "archive"),
  fk("cross_composite", "cross_composite_fk", "a", "archive_pairs", "a", 1, "archive"),
  fk("cross_composite", "cross_composite_fk", "b", "archive_pairs", "b", 2, "archive"),
  fk("cross_fallback", "cross_fallback_fk", "a", "archive_missing", "a", 1, "archive"),
  fk("cross_fallback", "cross_fallback_fk", "b", "archive_missing", "b", 2, "archive"),
  fk("named_same", "owner", "owner", "people", "id"),
  fk("ignored_table", "ignored_fk", "id", "usertable", "id", 1, "app", "ignored"),
];

const tableComments: Row[] = [
  { table_schema: "app", table_name: "usertable", table_comment: "Users" },
  { table_schema: "app", table_name: "posts", table_comment: "" },
  {
    table_schema: "ignored",
    table_name: "ignored_table",
    table_comment: "Ignored",
  },
];

describe("MySQL introspection depth", () => {
  it("reconstructs types, defaults, keys, indexes, and relations", async () => {
    const fake = makeFake({
      schemas: [
        { schema_name: "app" },
        { schema_name: "archive" },
        { schema_name: "ignored" },
      ],
      columns,
      tableComments,
      constraints,
      indexes,
      referential,
      foreignKeys,
    });

    const ast = await introspectMySQL(fake, { schemas: ["app", "archive"] });
    expect(ast.map((namespace) => namespace.name)).toEqual(["app", "archive"]);
    const source = renderSchema(ast);

    // Type mappings.
    expect(source).toContain("id: serial @pk");
    expect(source).toContain("email: varchar(255)! @note('Login email')");
    expect(source).toContain("status: usertable_status @default('active')");
    expect(source).toContain("empty_enum: text");
    expect(source).toContain("tiny_bool: boolean");
    expect(source).toContain("tiny_num: smallint");
    expect(source).toContain("big: bigserial");
    expect(source).toContain("small: smallserial");
    expect(source).toContain("medium: integer");
    expect(source).toContain("year_col: integer");
    expect(source).toContain("bit_col: boolean");
    expect(source).toContain("varlen: varchar(10)");
    expect(source).toContain("varnolen: varchar");
    expect(source).toContain("char_col: char(5)");
    expect(source).toContain("charnolen: char");
    expect(source).toContain("text_col: text");
    expect(source).toContain("tiny_text: text");
    expect(source).toContain("medium_text: text");
    expect(source).toContain("long_text: text");
    expect(source).toContain("dt: datetime");
    expect(source).toContain("ts: timestamp");
    expect(source).toContain("d: date");
    expect(source).toContain("t: time");
    expect(source).toContain("dec: decimal(10, 2)");
    expect(source).toContain("dec_no_scale: decimal(10, 0)");
    expect(source).toContain("num: decimal");
    expect(source).toContain("f: float");
    expect(source).toContain("dbl: double");
    expect(source).toContain("real_col: double");
    expect(source).toContain("js: json");
    expect(source).toContain("bin: blob");
    expect(source).toContain("vbin: blob");
    expect(source).toContain("blob_col: blob");
    expect(source).toContain("tiny_blob: blob");
    expect(source).toContain("medium_blob: blob");
    expect(source).toContain("long_blob: blob");
    expect(source).toContain("other: text");

    // Defaults.
    expect(source).toContain("def_bool: boolean @default(true)");
    expect(source).toContain("def_bool_false: boolean @default(false)");
    expect(source).toContain("def_bool_true: boolean @default(true)");
    expect(source).toContain("def_bool_other: boolean @default(false)");
    expect(source).toContain("def_num: integer @default(42)");
    expect(source).toContain("def_zero: integer @default(0)");
    expect(source).toContain("def_str: varchar @default('hello')");
    expect(source).toContain("def_quote: varchar @default('it\\'s')");
    expect(source).toContain("def_utf8: varchar @default('hi')");
    expect(source).toContain("def_utf8_2: varchar @default('hi')");
    expect(source).toContain("def_now: timestamp @default(now())");
    expect(source).toContain("def_date: date @default(CURRENT_DATE)");
    expect(source).toContain("def_time: time @default(CURRENT_TIME)");
    expect(source).toContain("def_true: varchar @default(true)");
    expect(source).toContain("def_false: varchar @default(false)");
    expect(source).toContain("def_func: varchar @default(uuid())");
    expect(source).toContain("def_ident: varchar @default('foo')");
    expect(source).toContain("def_unknown: varchar\n");
    expect(source).toContain("def_null: varchar\n");
    expect(source).toContain("def_empty: varchar\n");

    // Keys and indexes.
    expect(source).toContain(
      "entity constraint_things @unique(u3, u4) @index(u3, u4):"
    );
    expect(source).toContain("u1: integer @pk");
    expect(source).toContain("u2: varchar @unique @index");
    expect(source).toContain("u5: varchar @unique");

    // Relations.
    expect(source).toContain(
      "ref posts.user_id > usertable.id [onDelete: cascade, onUpdate: cascade, map: 'posts_user_fk']"
    );
    expect(source).toContain(
      "ref order_items.(a, b) > orders.(a, b) [onUpdate: cascade, map: 'order_items_order_fk']"
    );
    expect(source).toContain(
      "ref items2.(a, b) > orders.(a, b) [onDelete: restrict, onUpdate: set_default, map: 'items2_order_fk']"
    );
    expect(source).toContain(
      "@fk((a, b), > missing_table.(a, b), onDelete: cascade, name: 'fallback_composite_fk')"
    );
    expect(source).toContain("@fk(> weird-name.id");
    expect(source).toContain("@fk(> missing_people.id, onDelete: cascade)");
    expect(source).toContain("ref named_same.owner > people.id");
    expect(source).toContain("inverse: self_refs_editor");
    expect(source).toContain(
      "ref cross_refs.other_id > archive.archive_table.id"
    );
    expect(source).toContain(
      "ref cross_composite.(a, b) > archive.archive_pairs.(a, b) [onDelete: cascade, onUpdate: restrict, map: 'cross_composite_fk']"
    );
    expect(source).toContain(
      "@fk((a, b), > archive.archive_missing.(a, b), onDelete: no_action, onUpdate: cascade, name: 'cross_fallback_fk')"
    );

    expect(source).toContain("entity usertable @note('Users'):");
    expect(source).not.toContain("namespace ignored:");
  });

  it("returns no namespaces when the selection matches nothing", async () => {
    const fake = makeFake({
      schemas: [{ schema_name: "app" }],
      columns: [],
      tableComments: [],
      constraints: [],
      indexes: [],
      referential: [],
      foreignKeys: [],
    });

    await expect(introspectMySQL(fake, { schemas: ["missing"] })).resolves.toEqual(
      []
    );
  });

  it("emits an empty namespace for a schema without tables", async () => {
    const fake = makeFake({
      schemas: [{ schema_name: "empty" }],
      columns: [],
      tableComments: [],
      constraints: [],
      indexes: [],
      referential: [],
      foreignKeys: [],
    });

    const all = await introspectMySQL(fake);
    expect(all).toEqual([
      { name: "empty", entities: [], enums: [], refs: [] },
    ]);

    const ast = await introspectMySQL(fake, { schemas: ["empty"] });
    expect(ast).toEqual([
      { name: "empty", entities: [], enums: [], refs: [] },
    ]);
  });
});
