import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { introspectPostgres } from "../postgres";
import { renderSchema } from "../render";

const fixture = `
CREATE SCHEMA app;
CREATE SCHEMA other;

CREATE TYPE app.mood AS ENUM ('happy', 'sad');
CREATE TYPE app.state AS ENUM ('on', 'off');
CREATE TYPE other.status AS ENUM ('open', 'closed');
CREATE TYPE app.address AS (street text, city varchar(20));
CREATE DOMAIN app.positive AS integer;
CREATE DOMAIN app."Weird-Type" AS text;
CREATE TYPE app.floatrange AS RANGE (subtype = float8);
CREATE TYPE other.pair_type AS (a integer, b integer);
CREATE SEQUENCE app.text_seq;
CREATE TYPE app.formatted AS (
  a character varying(10),
  b character(2),
  c bit varying(4),
  d time without time zone,
  e time with time zone,
  f timestamp without time zone,
  g timestamp with time zone,
  h double precision,
  i integer[],
  j app.mood,
  k app.address
);

CREATE TABLE app.all_types (
  id SERIAL PRIMARY KEY,
  big BIGSERIAL,
  small SMALLSERIAL,
  ident INTEGER GENERATED ALWAYS AS IDENTITY,
  identity_big BIGINT GENERATED ALWAYS AS IDENTITY,
  identity_small SMALLINT GENERATED ALWAYS AS IDENTITY,
  v varchar(12),
  v_unbounded varchar,
  c char(4),
  t text,
  ts timestamp,
  tstz timestamptz,
  d date,
  tm time,
  tmtz timetz,
  b boolean,
  n numeric(8,2),
  n_unbounded numeric,
  f4 real,
  f8 double precision,
  j json,
  jb jsonb,
  u uuid,
  bytes bytea,
  net inet,
  cidr cidr,
  mac macaddr,
  vec tsvector,
  doc xml,
  cash money,
  dur interval,
  pos app.positive,
  pos_arr app.positive[],
  weird app."Weird-Type",
  weird_arr app."Weird-Type"[],
  rng app.floatrange,
  text_seq text DEFAULT nextval('app.text_seq'),
  mood app.mood,
  moods app.mood[],
  arr int[],
  varr varchar(4)[],
  addr app.address
);

CREATE TABLE app.defaults (
  id serial PRIMARY KEY,
  now_ts timestamp DEFAULT now(),
  current_ts timestamp DEFAULT CURRENT_TIMESTAMP,
  cur_date date DEFAULT CURRENT_DATE,
  cur_time time DEFAULT CURRENT_TIME,
  yes boolean DEFAULT true,
  no boolean DEFAULT false,
  num integer DEFAULT -5,
  dec numeric DEFAULT 1.5,
  str text DEFAULT 'hello',
  quote text DEFAULT 'it''s',
  uuid_col uuid DEFAULT gen_random_uuid(),
  expr text DEFAULT ('a' || 'b')
);

CREATE TABLE app.unique_things (
  a INTEGER,
  b INTEGER,
  c INTEGER,
  UNIQUE (a),
  UNIQUE (b, c)
);

CREATE TABLE app.people (id SERIAL PRIMARY KEY);
CREATE TABLE app.self_refs (
  id SERIAL PRIMARY KEY,
  manager_id INTEGER,
  backup_id INTEGER,
  CONSTRAINT self_refs_manager_fk FOREIGN KEY (manager_id) REFERENCES app.self_refs(id),
  CONSTRAINT self_refs_backup_fk FOREIGN KEY (backup_id) REFERENCES app.self_refs(id)
);

CREATE TABLE app.parents (a INTEGER, b INTEGER, PRIMARY KEY (a, b));
CREATE TABLE app.children (
  a INTEGER,
  b INTEGER,
  person_id INTEGER,
  CONSTRAINT children_parent_fk FOREIGN KEY (a, b)
    REFERENCES app.parents(a, b) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT person_id FOREIGN KEY (person_id)
    REFERENCES app.people(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE app."odd-name" (id INTEGER PRIMARY KEY);
CREATE TABLE app.odd_refs (
  odd_id INTEGER,
  CONSTRAINT odd_fk FOREIGN KEY (odd_id) REFERENCES app."odd-name"(id)
);

CREATE TABLE other.hidden (id SERIAL PRIMARY KEY);
CREATE TABLE other.parents (a INTEGER, b INTEGER, PRIMARY KEY (a, b));
CREATE INDEX other_hidden_idx ON other.hidden (id);
COMMENT ON TABLE other.hidden IS 'Hidden';
COMMENT ON COLUMN other.hidden.id IS 'Hidden id';

CREATE INDEX all_types_t_idx ON app.all_types (t);
CREATE UNIQUE INDEX all_types_u_idx ON app.all_types (u);
CREATE INDEX all_types_v_c_idx ON app.all_types (v, c);
CREATE UNIQUE INDEX all_types_n_b_idx ON app.all_types (n, b);
CREATE INDEX all_types_expr_idx ON app.all_types (t, lower(v));
CREATE INDEX all_types_partial_idx ON app.all_types (id) WHERE id > 0;

CREATE VIEW app.moods_view AS SELECT id, mood, moods FROM app.all_types;
CREATE VIEW app.values_view AS SELECT v, rng FROM app.all_types;
CREATE VIEW other.hidden_view AS SELECT id FROM other.hidden;

COMMENT ON TABLE app.all_types IS 'All types';
COMMENT ON COLUMN app.all_types.v IS 'A varchar';

CREATE TABLE app.fallback_refs (
  a INTEGER,
  b INTEGER,
  missing_id INTEGER,
  CONSTRAINT fallback_composite_fk FOREIGN KEY (a, b)
    REFERENCES other.parents(a, b) ON DELETE CASCADE,
  CONSTRAINT missing_table_fk FOREIGN KEY (missing_id)
    REFERENCES other.hidden(id) ON DELETE CASCADE
);

CREATE TABLE app.fallback_refs_2 (
  a INTEGER,
  b INTEGER,
  CONSTRAINT fallback_composite_fk_2 FOREIGN KEY (a, b)
    REFERENCES other.parents(a, b) ON UPDATE CASCADE
);
`;

describe("PostgreSQL introspection depth", () => {
  it("reconstructs types, defaults, keys, relations, and views", async () => {
    const db = new PGlite();

    try {
      await db.exec(fixture);

      const all = await introspectPostgres(db);
      expect(all.map((namespace) => namespace.name)).toEqual([
        "app",
        "other",
        "public",
      ]);

      const ast = await introspectPostgres(db, { schemas: ["app"] });
      expect(ast.map((namespace) => namespace.name)).toEqual(["app"]);
      const source = renderSchema(ast);

      // Type mappings.
      expect(source).toContain("v: varchar(12)");
      expect(source).toContain("v_unbounded: varchar");
      expect(source).toContain("c: char(4)");
      expect(source).toContain("t: text");
      expect(source).toContain("ts: timestamp");
      expect(source).toContain("tstz: timestamptz");
      expect(source).toContain("d: date");
      expect(source).toContain("tm: time");
      expect(source).toContain("tmtz: time");
      expect(source).toContain("b: boolean");
      expect(source).toContain("n: numeric(8, 2)");
      expect(source).toContain("n_unbounded: numeric");
      expect(source).toContain("f4: real");
      expect(source).toContain("f8: double");
      expect(source).toContain("j: json");
      expect(source).toContain("jb: jsonb");
      expect(source).toContain("u: uuid");
      expect(source).toContain("bytes: bytea");
      expect(source).toContain("net: inet");
      expect(source).toContain("cidr: cidr");
      expect(source).toContain("mac: macaddr");
      expect(source).toContain("vec: tsvector");
      expect(source).toContain("doc: xml");
      expect(source).toContain("cash: money");
      expect(source).toContain("dur: interval");
      expect(source).toContain("pos: integer");
      expect(source).toContain("pos_arr: positive[]");
      expect(source).toContain("weird: text");
      expect(source).toContain("weird_arr: text[]");
      expect(source).toContain("rng: floatrange");
      expect(source).toContain("text_seq: text\n");
      expect(source).toContain("mood: mood");
      expect(source).toContain("moods: mood[]");
      expect(source).toContain("arr: integer[]");
      expect(source).toContain("varr: varchar[]");
      expect(source).toContain("addr: address");
      expect(source).toContain("id: serial @pk");
      expect(source).toContain("big: bigserial");
      expect(source).toContain("small: smallserial");
      expect(source).toContain("ident: serial");
      expect(source).toContain("identity_big: bigserial");
      expect(source).toContain("identity_small: smallserial");

      // Defaults.
      expect(source).toContain("now_ts: timestamp @default(now())");
      expect(source).toContain("current_ts: timestamp @default(now())");
      expect(source).toContain("cur_date: date @default(CURRENT_DATE)");
      expect(source).toContain("cur_time: time @default(CURRENT_TIME)");
      expect(source).toContain("yes: boolean @default(true)");
      expect(source).toContain("no: boolean @default(false)");
      expect(source).toContain("num: integer @default(-5)");
      expect(source).toContain("dec: numeric @default(1.5)");
      expect(source).toContain("str: text @default('hello')");
      expect(source).toContain("quote: text @default('it\\'s')");
      expect(source).toContain("uuid_col: uuid @default(gen_random_uuid())");
      expect(source).not.toContain("expr: text @default");

      // Unique constraints and indexes.
      expect(source).toContain("entity unique_things @unique(b, c):");
      expect(source).toContain("a: integer @unique");
      expect(source).toContain("t: text @index");
      expect(source).toContain("u: uuid @unique");
      expect(source).not.toContain("all_types_v_c_idx");
      expect(source).not.toContain("all_types_expr_idx");
      expect(source).not.toContain("all_types_partial_idx");
      expect(source).toContain(
        "entity all_types @unique(n, b) @index(v, c) @note('All types'):"
      );

      // Relations.
      expect(source).toContain(
        "ref children.(a, b) > parents.(a, b) [onUpdate: cascade, map: 'children_parent_fk']"
      );
      expect(source).toContain(
        "ref children.person_id > people.id [onUpdate: cascade]"
      );
      expect(source).toContain(
        "ref self_refs.manager_id > self_refs.id [onDelete: no_action, map: 'self_refs_manager_fk']"
      );
      expect(source).toContain("@fk(> odd-name.id");
      expect(source).toContain("@fk((a, b), > other.parents.(a, b), onDelete: cascade");
      expect(source).toContain("@fk(> other.hidden.id, onDelete: cascade");

      // Comments and views.
      expect(source).toContain(" @note('All types'):");
      expect(source).toContain("v: varchar(12) @note('A varchar')");
      expect(source).toContain("view moods_view @map('moods_view'):");
      expect(source).toContain("moods: mood[]");

      // Composite type aliases.
      expect(source).toContain("type formatted:");
      expect(source).toContain("a: varchar(10)");
      expect(source).toContain("b: char(2)");
      expect(source).toContain("c: varbit(4)");
      expect(source).toContain("d: time");
      expect(source).toContain("e: timetz");
      expect(source).toContain("f: timestamp");
      expect(source).toContain("g: timestamptz");
      expect(source).toContain("h: double");
      expect(source).toContain("i: integer[]");
      expect(source).toContain("j: mood");
      expect(source).toContain("k: address");

      expect(source).not.toContain("namespace other:");
    } finally {
      await db.close();
    }
  }, 30_000);

  it("returns no namespaces when the selection matches nothing", async () => {
    const db = new PGlite();

    try {
      await db.exec("CREATE SCHEMA app; CREATE TABLE app.t (id int);");
      await expect(
        introspectPostgres(db, { schemas: ["missing"] })
      ).resolves.toEqual([]);
    } finally {
      await db.close();
    }
  }, 30_000);
});
