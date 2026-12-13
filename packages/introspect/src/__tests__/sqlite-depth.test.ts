import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { YetiParser } from "@yeti-org/parse";
import { introspectSQLite } from "../sqlite";
import { renderSchema } from "../render";

const fixture = `
CREATE TABLE all_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  big BIGINT,
  small SMALLINT,
  plain_int INT,
  v VARCHAR(10),
  char_col CHAR(2),
  text_col TEXT,
  clob_col CLOB,
  blob_col BLOB,
  real_col REAL,
  float_col FLOA,
  double_col DOUB,
  bool_col BOOLEAN,
  bool_col2 BOOL,
  ts TIMESTAMP,
  dt DATETIME,
  date_col DATE,
  time_col TIME,
  json_col JSON,
  num NUMERIC(10,2),
  dec DECIMAL(8,3),
  custom MYTYPE,
  weird "weird-type",
  no_type
);

CREATE TABLE defaults (
  id INTEGER PRIMARY KEY,
  yes BOOLEAN DEFAULT 1,
  no BOOLEAN DEFAULT 0,
  one INTEGER DEFAULT 1,
  zero INTEGER DEFAULT 0,
  num REAL DEFAULT -1.5,
  str TEXT DEFAULT 'hello',
  quote TEXT DEFAULT 'it''s',
  now_ts TEXT DEFAULT CURRENT_TIMESTAMP,
  cur_date TEXT DEFAULT CURRENT_DATE,
  cur_time TEXT DEFAULT CURRENT_TIME,
  null_col TEXT DEFAULT NULL,
  expr TEXT DEFAULT (1 + 2),
  numeric_text TEXT DEFAULT 5,
  bool_true BOOLEAN DEFAULT true,
  bool_false BOOLEAN DEFAULT false
);

CREATE TABLE text_pk (code TEXT PRIMARY KEY, name TEXT);
CREATE TABLE int_pk (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE big_pk (id BIGINT PRIMARY KEY, name TEXT);
CREATE TABLE comp_pk (a INTEGER, b INTEGER, PRIMARY KEY (a, b));

CREATE TABLE indexed (
  id INTEGER PRIMARY KEY,
  a TEXT UNIQUE,
  b TEXT,
  c TEXT,
  d TEXT,
  e TEXT,
  f TEXT
);
CREATE INDEX indexed_b_idx ON indexed (b);
CREATE INDEX indexed_b_idx2 ON indexed (b);
CREATE INDEX indexed_c_d_idx ON indexed (c, d);
CREATE UNIQUE INDEX indexed_e_uq ON indexed (e);
CREATE UNIQUE INDEX indexed_a_uq ON indexed (a);
CREATE UNIQUE INDEX indexed_pk_uq ON indexed (id);
CREATE UNIQUE INDEX indexed_f_id_uq ON indexed (f, id);
CREATE INDEX indexed_expr ON indexed (lower(b));

CREATE TABLE parents (a INTEGER, b INTEGER, PRIMARY KEY (a, b));
CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE kids (
  id INTEGER PRIMARY KEY,
  a INTEGER,
  b INTEGER,
  person_id INTEGER,
  parent_single INTEGER,
  FOREIGN KEY (a, b) REFERENCES parents(a, b)
    ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (person_id) REFERENCES people(id)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  FOREIGN KEY (parent_single) REFERENCES parents
);

CREATE TABLE composite_no_columns (
  a INTEGER,
  b INTEGER,
  FOREIGN KEY (a, b) REFERENCES parents
);

CREATE TABLE ghosts_ref (
  id INTEGER PRIMARY KEY,
  ghost_id INTEGER REFERENCES ghosts(id)
);

CREATE TABLE missing_kids (
  a INTEGER,
  b INTEGER,
  FOREIGN KEY (a, b) REFERENCES missing_parents(a, b) ON DELETE CASCADE
);

CREATE TABLE missing_kids_no_cols (
  a INTEGER,
  b INTEGER,
  FOREIGN KEY (a, b) REFERENCES ghost_parents
);

CREATE TABLE single_ref (
  id INTEGER PRIMARY KEY,
  person_id INTEGER REFERENCES people ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE self_refs (
  id INTEGER PRIMARY KEY,
  manager_id INTEGER REFERENCES self_refs(id),
  backup_id INTEGER REFERENCES self_refs(id)
);
`;

describe("SQLite introspection depth", () => {
  it("reconstructs types, defaults, keys, indexes, and relations", () => {
    const db = new Database(":memory:");

    try {
      db.exec(fixture);

      const ast = introspectSQLite(db, { namespace: "store" });
      expect(ast).toHaveLength(1);
      expect(ast[0]?.name).toBe("store");
      const source = renderSchema(ast);

      // Type affinities.
      expect(source).toContain("id: serial @pk");
      expect(source).toContain("big: bigint");
      expect(source).toContain("small: smallint");
      expect(source).toContain("plain_int: integer");
      expect(source).toContain("v: varchar(10)");
      expect(source).toContain("char_col: varchar(2)");
      expect(source).toContain("text_col: text");
      expect(source).toContain("clob_col: text");
      expect(source).toContain("blob_col: blob");
      expect(source).toContain("real_col: real");
      expect(source).toContain("float_col: real");
      expect(source).toContain("double_col: real");
      expect(source).toContain("bool_col: boolean");
      expect(source).toContain("bool_col2: boolean");
      expect(source).toContain("ts: timestamp");
      expect(source).toContain("dt: timestamp");
      expect(source).toContain("date_col: date");
      expect(source).toContain("time_col: time");
      expect(source).toContain("json_col: json");
      expect(source).toContain("num: numeric(10, 2)");
      expect(source).toContain("dec: numeric(8, 3)");
      expect(source).toContain("custom: numeric");
      expect(source).toContain("weird: blob");
      expect(source).toContain("no_type: blob");

      // Defaults.
      expect(source).toContain("yes: boolean @default(true)");
      expect(source).toContain("no: boolean @default(false)");
      expect(source).toContain("one: integer @default(1)");
      expect(source).toContain("zero: integer @default(0)");
      expect(source).toContain("num: real @default(-1.5)");
      expect(source).toContain("str: text @default('hello')");
      expect(source).toContain("quote: text @default('it\\'s')");
      expect(source).toContain("now_ts: text @default(now())");
      expect(source).toContain("cur_date: text @default(CURRENT_DATE)");
      expect(source).toContain("cur_time: text @default(CURRENT_TIME)");
      expect(source).toContain("null_col: text\n");
      expect(source).toContain("expr: text\n");
      expect(source).toContain("numeric_text: text @default(5)");
      expect(source).toContain("bool_true: boolean @default(true)");
      expect(source).toContain("bool_false: boolean @default(false)");

      // Primary keys.
      expect(source).toContain("entity text_pk:");
      expect(source).toContain("code: text @pk");
      expect(source).toContain("entity int_pk:");
      expect(source).toContain("id: serial @pk");
      expect(source).toContain("entity big_pk:");
      expect(source).toContain("id: bigint @pk");
      expect(source).toContain("entity comp_pk @primary_key(a, b):");

      // Indexes.
      expect(source).toContain("a: text @unique");
      expect(source).toContain("b: text @index");
      expect(source).toContain("e: text @unique");
      expect(source).toContain("entity indexed @unique(f, id) @index(c, d):");
      expect(source).toContain("entity missing_kids");
      expect(source).toContain("@fk(> ghosts.id");

      // Relations.
      expect(source).toContain(
        "ref kids.(a, b) > parents.(a, b) [onUpdate: cascade]"
      );
      expect(source).toContain(
        "ref kids.person_id > people.id [onDelete: cascade, onUpdate: restrict]"
      );
      expect(source).toContain(
        "ref composite_no_columns.(a, b) > parents.(a, b) [onDelete: no_action]"
      );
      expect(source).not.toContain("ref kids.parent_single");
      expect(source).toContain(
        "@fk((a, b), > missing_parents.(a, b), onDelete: cascade)"
      );
      expect(source).toContain(
        "@fk((a, b), > ghost_parents.(a, b), onDelete: no_action)"
      );
      expect(source).toContain(
        "ref single_ref.person_id > people.id [onUpdate: cascade]"
      );
      expect(source).toContain(
        "ref self_refs.manager_id > self_refs.id"
      );

      const parsed = new YetiParser(source).parse();
      expect(parsed.errors).toEqual([]);
    } finally {
      db.close();
    }
  });

  it("uses the main namespace by default", () => {
    const db = new Database(":memory:");

    try {
      db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY);");
      expect(introspectSQLite(db)[0]?.name).toBe("main");
    } finally {
      db.close();
    }
  });
});
