import { describe, it, expect } from "vitest";
import { introspectMSSQL } from "../mssql";
import type { MSSQLQueryable } from "../mssql";
import { renderSchema } from "../render";

type Row = Record<string, unknown>;

function column(
  table: string,
  name: string,
  dataType: string,
  overrides: Partial<Row> = {}
): Row {
  return {
    table_schema: "app",
    table_name: table,
    column_name: name,
    data_type: dataType,
    max_length: 4,
    precision: 10,
    scale: 0,
    is_nullable: false,
    is_identity: false,
    is_computed: false,
    column_id: 1,
    column_default: null,
    ...overrides,
  };
}

function index(
  table: string,
  name: string,
  columnName: string,
  options: Partial<Row> = {},
  schema = "app"
): Row {
  return {
    table_schema: schema,
    table_name: table,
    index_name: name,
    is_primary_key: false,
    is_unique_constraint: false,
    is_unique: false,
    key_ordinal: 1,
    column_name: columnName,
    ...options,
  };
}

function fk(
  table: string,
  constraintName: string,
  columnName: string,
  targetTable: string,
  targetColumn: string,
  overrides: Partial<Row> = {}
): Row {
  return {
    constraint_name: constraintName,
    table_schema: "app",
    table_name: table,
    column_name: columnName,
    foreign_table_schema: "app",
    foreign_table_name: targetTable,
    foreign_column_name: targetColumn,
    delete_rule: "NO_ACTION",
    update_rule: "NO_ACTION",
    ordinal_position: 1,
    ...overrides,
  };
}

function makeFake(rows: {
  schemas: Row[];
  columns: Row[];
  tableComments: Row[];
  columnComments: Row[];
  indexes: Row[];
  foreignKeys: Row[];
}): MSSQLQueryable {
  return {
    async query<T>(sql: string): Promise<{ recordset: T[] }> {
      let result: Row[] = [];
      if (
        sql.includes("sys.extended_properties") &&
        sql.includes("minor_id = 0")
      ) {
        result = rows.tableComments;
      } else if (
        sql.includes("sys.extended_properties") &&
        sql.includes("column_id = ep.minor_id")
      ) {
        result = rows.columnComments;
      } else if (sql.includes("sys.foreign_keys")) {
        result = rows.foreignKeys;
      } else if (sql.includes("sys.indexes")) {
        result = rows.indexes;
      } else if (sql.includes("FROM sys.columns AS c")) {
        result = rows.columns;
      } else if (sql.includes("s.name NOT IN")) {
        result = rows.schemas;
      }
      return { recordset: result as T[] };
    },
  };
}

const columns: Row[] = [
  column("all_types", "id", "int", { is_identity: 1, is_nullable: false }),
  column("all_types", "big", "bigint", { is_identity: true }),
  column("all_types", "small", "smallint", { is_identity: "1" }),
  column("all_types", "tiny", "tinyint"),
  column("all_types", "bit_col", "bit"),
  column("all_types", "dec", "decimal", { precision: 10, scale: 2 }),
  column("all_types", "num", "numeric", { precision: 8, scale: 3 }),
  column("all_types", "cash", "money", { precision: 19, scale: 4 }),
  column("all_types", "smallcash", "smallmoney", { precision: 19, scale: 4 }),
  column("all_types", "f", "float"),
  column("all_types", "real_col", "real"),
  column("all_types", "dt", "datetime"),
  column("all_types", "dt2", "datetime2"),
  column("all_types", "smalldt", "smalldatetime"),
  column("all_types", "dto", "datetimeoffset"),
  column("all_types", "d", "date"),
  column("all_types", "t", "time"),
  column("all_types", "char_col", "char", { max_length: 5 }),
  column("all_types", "nchar_col", "nchar", { max_length: 10 }),
  column("all_types", "varchar_col", "varchar", { max_length: 20 }),
  column("all_types", "nvarchar_col", "nvarchar", { max_length: 40 }),
  column("all_types", "nvarchar_max", "nvarchar", { max_length: -1 }),
  column("all_types", "char_zero", "char", { max_length: 0 }),
  column("all_types", "text_col", "text"),
  column("all_types", "ntext_col", "ntext"),
  column("all_types", "bin", "binary"),
  column("all_types", "vbin", "varbinary"),
  column("all_types", "img", "image"),
  column("all_types", "rowver", "rowversion"),
  column("all_types", "ts", "timestamp"),
  column("all_types", "uid", "uniqueidentifier"),
  column("all_types", "xml_col", "xml"),
  column("all_types", "json_col", "json"),
  column("all_types", "custom", "geography"),
  column("all_types", "bad_custom", "weird-type"),
  column("all_types", "nullable_col", "int", { is_nullable: true }),
  column("defaults", "id", "int", { is_identity: true }),
  column("defaults", "nested", "int", {
    column_default: "(((1)))",
  }),
  column("defaults", "nested_paren", "varchar", {
    column_default: "((N'it''s (fine)'))",
  }),
  column("defaults", "str", "varchar", { column_default: "('hello')" }),
  column("defaults", "unicode", "nvarchar", { column_default: "(N'hi')" }),
  column("defaults", "getdate_col", "datetime2", {
    column_default: "(getdate())",
  }),
  column("defaults", "sysdatetime_col", "datetime2", {
    column_default: "(sysdatetime())",
  }),
  column("defaults", "current_ts", "datetime2", {
    column_default: "(current_timestamp)",
  }),
  column("defaults", "newid_col", "uniqueidentifier", {
    column_default: "(newid())",
  }),
  column("defaults", "yes", "bit", { column_default: "((1))" }),
  column("defaults", "no", "bit", { column_default: "((0))" }),
  column("defaults", "yes_str", "varchar", { column_default: "('true')" }),
  column("defaults", "no_str", "varchar", { column_default: "('false')" }),
  column("defaults", "num", "int", { column_default: "((42))" }),
  column("defaults", "negative", "int", { column_default: "((-1.5))" }),
  column("defaults", "func", "varchar", { column_default: "(some_function())" }),
  column("defaults", "unknown", "varchar", { column_default: "(a + b)" }),
  column("defaults", "null_col", "varchar", { column_default: "(NULL)" }),
  column("defaults", "empty", "varchar", { column_default: "" }),
  column("defaults", "def_true", "varchar", { column_default: "(true)" }),
  column("defaults", "def_false", "varchar", { column_default: "(false)" }),
  column("defaults", "mixed_paren", "int", {
    column_default: "((1) + (2))",
  }),
  column("users", "id", "int", { is_identity: true }),
  column("users", "email", "nvarchar", { max_length: 510 }),
  column("users", "created_at", "datetime2", { column_default: "(getdate())" }),
  column("orders", "a", "int"),
  column("orders", "b", "int"),
  column("order_items", "a", "int"),
  column("order_items", "b", "int"),
  column("items2", "a", "int"),
  column("items2", "b", "int"),
  column("fallback_items", "a", "int"),
  column("fallback_items", "b", "int"),
  column("fallback_items2", "a", "int"),
  column("fallback_items2", "b", "int"),
  column("weird_refs", "weird_id", "int"),
  column("missing_refs", "ghost_id", "int"),
  column("people", "id", "int"),
  column("self_refs", "id", "int"),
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
  column("constraint_things", "u6", "varchar"),
  column("constraint_things", "u7", "varchar"),
  { ...column("archive_table", "id", "int"), table_schema: "archive" },
  { ...column("archive_pairs", "a", "int"), table_schema: "archive" },
  { ...column("archive_pairs", "b", "int"), table_schema: "archive" },
  { ...column("ignored_table", "id", "int"), table_schema: "ignored" },
];

const indexes: Row[] = [
  index("users", "PK_users", "id", { is_primary_key: true, is_unique: true }),
  index("users", "UQ_users_email", "email", {
    is_unique_constraint: true,
    is_unique: true,
  }),
  index("users", "IX_users_created", "created_at"),
  index("orders", "PK_orders", "a", {
    is_primary_key: true,
    is_unique: true,
    key_ordinal: 1,
  }),
  index("orders", "PK_orders", "b", {
    is_primary_key: true,
    is_unique: true,
    key_ordinal: 2,
  }),
  index("constraint_things", "PK_things", "u1", {
    is_primary_key: 1,
    is_unique: 1,
  }),
  index("constraint_things", "UQ_u2", "u2", {
    is_unique_constraint: 1,
    is_unique: 1,
  }),
  index("constraint_things", "UQ_u2_dup", "u2", {
    is_unique: "1",
  }),
  index("constraint_things", "UQ_u3u4", "u3", {
    is_unique: true,
    key_ordinal: 1,
  }),
  index("constraint_things", "UQ_u3u4", "u4", {
    is_unique: true,
    key_ordinal: 2,
  }),
  index("constraint_things", "UQ_u3u4_dup", "u3", {
    is_unique: true,
    key_ordinal: 1,
  }),
  index("constraint_things", "UQ_u3u4_dup", "u4", {
    is_unique: true,
    key_ordinal: 2,
  }),
  index("constraint_things", "IX_u5", "u5"),
  index("constraint_things", "IX_u6_u7", "u6", { key_ordinal: 1 }),
  index("constraint_things", "IX_u6_u7", "u7", { key_ordinal: 2 }),
  index("archive_table", "PK_archive", "id", {
    is_primary_key: true,
    is_unique: true,
  }, "archive"),
  index("ignored_table", "IX_ignored", "id", {}, "ignored"),
];

const foreignKeys: Row[] = [
  fk("users", "users_none", "id", "people", "id", {
    delete_rule: "SET_NULL",
    update_rule: "CASCADE",
  }),
  fk("order_items", "order_items_fk", "a", "orders", "a", {
    delete_rule: "SET_NULL",
    update_rule: "CASCADE",
  }),
  fk("order_items", "order_items_fk", "b", "orders", "b", {
    delete_rule: "SET_NULL",
    update_rule: "CASCADE",
    ordinal_position: 2,
  }),
  fk("items2", "items2_fk", "a", "orders", "a", {
    delete_rule: "RESTRICT",
    update_rule: "SET_DEFAULT",
  }),
  fk("items2", "items2_fk", "b", "orders", "b", {
    delete_rule: "RESTRICT",
    update_rule: "SET_DEFAULT",
    ordinal_position: 2,
  }),
  fk("fallback_items", "fallback_fk", "a", "missing_table", "a", {
    delete_rule: "CASCADE",
  }),
  fk("fallback_items", "fallback_fk", "b", "missing_table", "b", {
    delete_rule: "CASCADE",
    ordinal_position: 2,
  }),
  fk("fallback_items2", "fallback_fk", "a", "missing_table", "a", {
    delete_rule: "CASCADE",
  }),
  fk("fallback_items2", "fallback_fk", "b", "missing_table", "b", {
    delete_rule: "CASCADE",
    ordinal_position: 2,
  }),
  fk("cross_fallback", "cross_fallback_fk", "a", "archive_missing", "a", {
    foreign_table_schema: "archive",
  }),
  fk("cross_fallback", "cross_fallback_fk", "b", "archive_missing", "b", {
    foreign_table_schema: "archive",
    ordinal_position: 2,
  }),
  fk("weird_refs", "weird_fk", "weird_id", "weird-name", "id"),
  fk("missing_refs", "missing_fk", "ghost_id", "missing_people", "id", {
    delete_rule: "CASCADE",
  }),
  fk("self_refs", "self_author_fk", "author_id", "people", "id"),
  fk("self_refs", "self_editor_fk", "editor_id", "people", "id"),
  fk("cross_refs", "cross_fk", "other_id", "archive_table", "id", {
    foreign_table_schema: "archive",
  }),
  fk("cross_composite", "cross_composite_fk", "a", "archive_pairs", "a", {
    foreign_table_schema: "archive",
  }),
  fk("cross_composite", "cross_composite_fk", "b", "archive_pairs", "b", {
    foreign_table_schema: "archive",
    ordinal_position: 2,
  }),
  fk("named_same", "owner", "owner", "people", "id"),
  fk("ignored_table", "ignored_fk", "id", "users", "id", {
    table_schema: "ignored",
  }),
];

const tableComments: Row[] = [
  { table_schema: "app", table_name: "users", table_comment: "Users" },
  { table_schema: "app", table_name: "all_types", table_comment: "" },
  {
    table_schema: "ignored",
    table_name: "ignored_table",
    table_comment: "Ignored",
  },
];

const columnComments: Row[] = [
  {
    table_schema: "app",
    table_name: "users",
    column_name: "email",
    column_comment: "Login email",
  },
  {
    table_schema: "app",
    table_name: "users",
    column_name: "id",
    column_comment: "",
  },
  {
    table_schema: "ignored",
    table_name: "ignored_table",
    column_name: "id",
    column_comment: "Ignored",
  },
];

describe("SQL Server introspection depth", () => {
  it("reconstructs types, defaults, keys, indexes, and relations", async () => {
    const fake = makeFake({
      schemas: [
        { schema_name: "app" },
        { schema_name: "archive" },
        { schema_name: "ignored" },
      ],
      columns,
      tableComments,
      columnComments,
      indexes,
      foreignKeys,
    });

    const ast = await introspectMSSQL(fake, { schemas: ["app", "archive"] });
    expect(ast.map((namespace) => namespace.name)).toEqual(["app", "archive"]);
    const source = renderSchema(ast);

    // Type mappings.
    expect(source).toContain("id: serial @pk");
    expect(source).toContain("big: bigserial");
    expect(source).toContain("small: smallserial");
    expect(source).toContain("tiny: smallint");
    expect(source).toContain("bit_col: boolean");
    expect(source).toContain("dec: numeric(10, 2)");
    expect(source).toContain("num: numeric(8, 3)");
    expect(source).toContain("cash: numeric(19, 4)");
    expect(source).toContain("smallcash: numeric(19, 4)");
    expect(source).toContain("f: double");
    expect(source).toContain("real_col: real");
    expect(source).toContain("dt: timestamp");
    expect(source).toContain("dt2: timestamp");
    expect(source).toContain("smalldt: timestamp");
    expect(source).toContain("dto: timestamptz");
    expect(source).toContain("d: date");
    expect(source).toContain("t: time");
    expect(source).toContain("char_col: char(5)");
    expect(source).toContain("nchar_col: char(5)");
    expect(source).toContain("varchar_col: varchar(20)");
    expect(source).toContain("nvarchar_col: varchar(20)");
    expect(source).toContain("nvarchar_max: varchar(max)");
    expect(source).toContain("char_zero: char");
    expect(source).toContain("text_col: text");
    expect(source).toContain("ntext_col: text");
    expect(source).toContain("bin: blob");
    expect(source).toContain("vbin: blob");
    expect(source).toContain("img: blob");
    expect(source).toContain("rowver: blob");
    expect(source).toContain("ts: blob");
    expect(source).toContain("uid: uuid");
    expect(source).toContain("xml_col: xml");
    expect(source).toContain("json_col: json");
    expect(source).toContain("custom: geography");
    expect(source).toContain("bad_custom: text");
    expect(source).toContain("nullable_col: integer\n");

    // Defaults.
    expect(source).toContain("nested: integer! @default(1)");
    expect(source).toContain(
      "nested_paren: varchar(4)! @default('it\\'s (fine)')"
    );
    expect(source).toContain("str: varchar(4)! @default('hello')");
    expect(source).toContain("unicode: varchar(2)! @default('hi')");
    expect(source).toContain("getdate_col: timestamp! @default(now())");
    expect(source).toContain("sysdatetime_col: timestamp! @default(now())");
    expect(source).toContain("current_ts: timestamp! @default(now())");
    expect(source).toContain("newid_col: uuid! @default(uuid())");
    expect(source).toContain("yes: boolean! @default(true)");
    expect(source).toContain("no: boolean! @default(false)");
    expect(source).toContain("yes_str: varchar(4)! @default(true)");
    expect(source).toContain("no_str: varchar(4)! @default(false)");
    expect(source).toContain("num: integer! @default(42)");
    expect(source).toContain("negative: integer! @default(-1.5)");
    expect(source).toContain("func: varchar(4)! @default(some_function())");
    expect(source).toContain("unknown: varchar(4)!\n");
    expect(source).toContain("null_col: varchar(4)!\n");
    expect(source).toContain("empty: varchar(4)!\n");
    expect(source).toContain("def_true: varchar(4)! @default(true)");
    expect(source).toContain("def_false: varchar(4)! @default(false)");
    expect(source).toContain("mixed_paren: integer!\n");

    // Keys and indexes.
    expect(source).toContain(
      "entity constraint_things @unique(u3, u4) @index(u6, u7):"
    );
    expect(source).toContain("u1: integer @pk");
    expect(source).toContain("u2: varchar(4)! @unique");
    expect(source).toContain("u5: varchar(4)! @index");

    // Relations.
    expect(source).toContain(
      "ref order_items.(a, b) > orders.(a, b) [onUpdate: cascade, map: 'order_items_fk']"
    );
    expect(source).toContain(
      "ref items2.(a, b) > orders.(a, b) [onDelete: restrict, onUpdate: set_default, map: 'items2_fk']"
    );
    expect(source).toContain(
      "@fk((a, b), > missing_table.(a, b), onDelete: cascade, name: 'fallback_fk')"
    );
    expect(source).toContain(
      "@fk((a, b), > archive.archive_missing.(a, b), onDelete: no_action, name: 'cross_fallback_fk')"
    );
    expect(source).toContain("@fk(> weird-name.id");
    expect(source).toContain("@fk(> missing_people.id, onDelete: cascade)");
    expect(source).toContain("inverse: self_refs_editor");
    expect(source).toContain(
      "ref cross_refs.other_id > archive.archive_table.id"
    );
    expect(source).toContain(
      "ref cross_composite.(a, b) > archive.archive_pairs.(a, b)"
    );
    expect(source).toContain("ref named_same.owner > people.id");

    expect(source).toContain(
      "entity users @note('Users'):\n    id: serial @pk\n    email: varchar(255)! @unique @note('Login email')"
    );
    expect(source).not.toContain("namespace ignored:");
  });

  it("returns no namespaces when the selection matches nothing", async () => {
    const fake = makeFake({
      schemas: [{ schema_name: "app" }],
      columns: [],
      tableComments: [],
      columnComments: [],
      indexes: [],
      foreignKeys: [],
    });

    await expect(
      introspectMSSQL(fake, { schemas: ["missing"] })
    ).resolves.toEqual([]);
  });

  it("emits an empty namespace for a schema without tables", async () => {
    const fake = makeFake({
      schemas: [{ schema_name: "empty" }],
      columns: [],
      tableComments: [],
      columnComments: [],
      indexes: [],
      foreignKeys: [],
    });

    const all = await introspectMSSQL(fake);
    expect(all).toEqual([
      { name: "empty", entities: [], enums: [], refs: [] },
    ]);

    const ast = await introspectMSSQL(fake, { schemas: ["empty"] });
    expect(ast).toEqual([
      { name: "empty", entities: [], enums: [], refs: [] },
    ]);
  });
});
