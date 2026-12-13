import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { formatAst, formatSource } from "../index";

describe("formatSource", () => {
  it("canonicalizes spacing and preserves comments", () => {
    const source = `namespace app: # ns
  # user comment
  entity users:
    id:serial @pk # id comment
    email: varchar( 255 )! @unique # email
  enum status: # status
    # active comment
    active # a
    inactive
`;

    const expected = `namespace app: # ns

  enum status: # status
    # active comment
    active # a
    inactive

  # user comment
  entity users:
    id: serial @pk # id comment
    email: varchar(255)! @unique # email
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats enum member attributes", () => {
    const source = `namespace app:
  enum role:
    admin@note('Full access')@map('ADMIN')
    member
`;

    const expected = `namespace app:

  enum role:
    admin @map('ADMIN') @note('Full access')
    member
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("is idempotent", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
`;

    const once = formatSource(source).code;
    const twice = formatSource(once).code;

    expect(twice).toBe(once);
  });

  it("preserves import lines", () => {
    const source = `use * from './base'
# comment
namespace app:
  entity t:
    id: serial @pk
`;

    const expected = `use * from './base'

# comment
namespace app:

  entity t:
    id: serial @pk
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats entity-level attributes and quoted metadata", () => {
    const source = `namespace app:
  entity bookings @primary_key(id, country) @unique(country) @note('bookings'):
    id: integer
    country: varchar
    email: varchar @map('email_address') @note('Login email')
`;

    const code = formatSource(source).code;

    expect(code).toContain(
      "entity bookings @primary_key(id, country) @unique(country) @note('bookings'):"
    );
    expect(code).toContain("@note('Login email') @map('email_address')");
  });

  it("returns the original source and errors for invalid input", () => {
    const source = `namespace app:
  entity t:
    x: ;;;
`;

    const result = formatSource(source);

    expect(result.code).toBe(source);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("preserves string defaults that look like keywords or numbers", () => {
    const source = `namespace app:
  entity t:
    a: text @default('null')
    b: integer @default(42)
`;

    const code = formatSource(source).code;

    expect(code).toContain("@default('null')");
    expect(code).toContain("@default(42)");
  });

  it("formats named constraints and index options", () => {
    const source = `namespace app:
  entity users @primary_key(id,region,name:'users_pkey') @unique(email,name:'users_email_key') @index(created_at,name:'users_created_idx',type:hash,sort:desc,length:12,clustered:false) @check('total >= 0',name:'users_total_positive'):
    id: integer
    email: varchar @unique(name:'users_email_key')
    created_at: timestamp
    total: numeric
`;

    const expected = `namespace app:

  entity users @primary_key(id, region, name: 'users_pkey') @unique(email, name: 'users_email_key') @index(created_at, name: 'users_created_idx', type: hash, sort: desc, length: 12, clustered: false) @check('total >= 0', name: 'users_total_positive'):
    id: integer
    email: varchar @unique(name: 'users_email_key')
    created_at: timestamp
    total: numeric
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats native type attributes", () => {
    const source = `namespace app:
  entity users:
    price: decimal(10,2) @db.Decimal( 12 , 4 )
    name: text @db.VarChar( 255 )
`;

    const expected = `namespace app:

  entity users:
    price: decimal(10, 2) @db.Decimal(12, 4)
    name: text @db.VarChar(255)
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats doc comments and multiline notes", () => {
    const source = `/// Application schema.
namespace app:
  /// Users.
  entity users:
    /// Login email.
    email: varchar @note('''
      Line one.
      Line two.
    ''')

  /// Roles.
  enum role:
    /// Full access.
    admin
`;

    const expected = `/// Application schema.
namespace app:

  /// Roles.
  enum role:
    /// Full access.
    admin

  /// Users.
  entity users:
    /// Login email.
    email: varchar @note('''
      Line one.
      Line two.
    ''')
`;

    expect(formatSource(source).code).toBe(expected);

    const once = formatSource(source).code;
    expect(formatSource(once).code).toBe(once);
  });

  it("handles empty input", () => {
    expect(formatSource("").code).toBe("");
  });

  it("preserves and formats type declarations", () => {
    const source = `namespace app:
  type email=varchar( 255 )
  type address:
    street:text!
    city: text
`;

    const expected = `namespace app:

  type email = varchar(255)

  type address:
    street: text!
    city: text
`;

    expect(formatSource(source).code).toBe(expected);

    const once = formatSource(source).code;
    expect(formatSource(once).code).toBe(once);
  });

  it("preserves and formats top-level refs", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor {
    posts.author_id>users.id [onDelete: cascade, map: 'posts_author_fk']
  }
  ref UserPosts:users.id<posts.author_id
  ref PostTags:posts.id<>tags.id
  entity tags:
    id: serial @pk
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!

  entity tags:
    id: serial @pk

  ref PostAuthor: posts.author_id > users.id [onDelete: cascade, map: 'posts_author_fk']

  ref UserPosts: users.id < posts.author_id

  ref PostTags: posts.id <> tags.id
`;

    expect(formatSource(source).code).toBe(expected);

    const once = formatSource(source).code;
    expect(formatSource(once).code).toBe(once);
  });

  it("formats unnamed refs without a name", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id>users.id [onDelete: cascade]
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!

  ref posts.author_id > users.id [onDelete: cascade]
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats ref comments", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  # Constraint note
  /// Post author.
  ref posts.author_id>users.id # inline note
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!

  /// Post author.
  # Constraint note
  ref posts.author_id > users.id # inline note
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats logical refs", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref posts.author~>users [inverse: posts]
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk

  ref posts.author ~> users [inverse: posts]
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats grouped refs", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  refs:
    posts.author_id>users.id
    posts.id<>users.id
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!

  refs:
    posts.author_id > users.id
    posts.id <> users.id
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats multiline ref settings", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id>users.id:
    onDelete: cascade
    map: 'posts_author_fk'
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!

  ref posts.author_id > users.id:
    onDelete: cascade
    map: 'posts_author_fk'
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("formats grouped multiline ref settings", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  refs:
    posts.author_id>users.id:
      onDelete: cascade
      map: 'posts_author_fk'
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author_id: integer!

  refs:
    posts.author_id > users.id:
      onDelete: cascade
      map: 'posts_author_fk'
`;

    expect(formatSource(source).code).toBe(expected);
  });

  it("preserves and formats views", () => {
    const source = `namespace app:
  view active_users:
    sql('''SELECT id, email FROM app.users WHERE active''')
    id: integer!
    email:text!
`;

    const expected = `namespace app:

  view active_users:
    sql('SELECT id, email FROM app.users WHERE active')
    id: integer!
    email: text!
`;

    expect(formatSource(source).code).toBe(expected);

    const once = formatSource(source).code;
    expect(formatSource(once).code).toBe(once);
  });

  it("preserves relation operators", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
    posts:posts[] @relation('PostAuthor',<)
  entity posts:
    id: serial @pk
    author_id: integer!
    author: users @relation('PostAuthor',>,from: author_id,references: id)
    tags: tags[] @relation(<>)
`;

    const expected = `namespace app:

  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor', <)

  entity posts:
    id: serial @pk
    author_id: integer!
    author: users @relation('PostAuthor', >, from: author_id, references: id)
    tags: tags[] @relation(<>)
`;

    expect(formatSource(source).code).toBe(expected);

    const once = formatSource(source).code;
    expect(formatSource(once).code).toBe(once);
  });

  it("preserves entity-body attributes", () => {
    const source = `namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id,region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id,region),> orders.(id,region), onDelete: cascade)
`;

    const expected = `namespace app:

  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)

  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`;

    expect(formatSource(source).code).toBe(expected);

    const once = formatSource(source).code;
    expect(formatSource(once).code).toBe(once);
  });

  it("preserves and formats partials", () => {
    const source = `namespace app:
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updatedAt
  entity users:
    id: serial @pk
    email: varchar( 255 )! @unique
    ~timestamps
`;

    const expected = `namespace app:

  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updatedAt

  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    ~timestamps
`;

    expect(formatSource(source).code).toBe(expected);

    const once = formatSource(source).code;
    expect(formatSource(once).code).toBe(once);
  });
});

describe("advanced index formatting", () => {
  it("preserves expressions, per-column sorts, and option strings", () => {
    const source = `namespace app:
  entity users @index(created_at:desc,id:asc) @index(lower(email),where:'email is not null') @index(body,fulltext:true,language:'english'):
    id: serial @pk
    email: text
    created_at: timestamp
    body: text
`;

    const expected = `namespace app:

  entity users @index(created_at: desc, id: asc) @index(lower(email), where: 'email is not null') @index(body, fulltext: true, language: 'english'):
    id: serial @pk
    email: text
    created_at: timestamp
    body: text
`;

    const result = formatSource(source);

    expect(result.errors).toEqual([]);
    expect(result.code).toBe(expected);
  });

  it("does not throw on incomplete refs in an AST", () => {
    const { ast } = new YetiParser("namespace app:\n  ref x:\n").parse();
    expect(() => formatAst(ast)).not.toThrow();
  });

  it("round-trips quoted expression strings", () => {
    const source = `namespace app:
  entity users @index('lower(email)'):
    id: serial @pk
    email: text
`;

    const result = formatSource(source);

    expect(result.errors).toEqual([]);
    expect(result.code).toContain("@index('lower(email)')");
  });
});
