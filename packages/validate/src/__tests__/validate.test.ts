import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { validate } from "../index";

function run(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  return { parseErrors: errors, diagnostics: validate(ast) };
}

function codes(source: string) {
  return run(source).diagnostics.map((diagnostic) => diagnostic.code);
}

describe("valid schemas", () => {
  it("returns no diagnostics", () => {
    const { diagnostics } = run(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar @unique @index
`);

    expect(diagnostics).toEqual([]);
  });

  it("accepts case-insensitive enum references", () => {
    const { diagnostics } = run(`
namespace app:
  entity users:
    id: serial @pk
    status: status

  enum Status:
    active
    inactive
`);

    expect(diagnostics).toEqual([]);
  });

  it("accepts valid cross-namespace foreign keys", () => {
    const { diagnostics } = run(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> auth.users.id)

namespace auth:
  entity users:
    id: serial @pk
`);

    expect(diagnostics).toEqual([]);
  });

  it("resolves an unqualified foreign key to a unique imported entity", () => {
    const { diagnostics } = run(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)

namespace auth:
  entity users:
    id: serial @pk
`);

    expect(diagnostics).toEqual([]);
  });

  it("keeps the local entity when an unqualified name exists locally", () => {
    const { diagnostics } = run(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)

namespace auth:
  entity users:
    id: serial @pk
`);

    expect(diagnostics).toEqual([]);
  });

  it("reports ambiguous unqualified foreign keys", () => {
    const { diagnostics } = run(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)

namespace auth:
  entity users:
    id: serial @pk

namespace billing:
  entity users:
    id: serial @pk
`);

    const ambiguous = diagnostics.find(
      (diagnostic) => diagnostic.code === "VALIDATE.UNKNOWN_FK_TARGET"
    );
    expect(ambiguous?.message).toContain("ambiguous");
    expect(ambiguous?.message).toContain("auth.users");
    expect(ambiguous?.message).toContain("billing.users");
  });
});

describe("duplicate names", () => {
  it("detects duplicate namespaces", () => {
    const result = codes(`
namespace app:
  entity a:
    id: serial @pk
namespace app:
  entity b:
    id: serial @pk
`);
    expect(result).toContain("VALIDATE.DUPLICATE_NAMESPACE");
  });

  it("detects duplicate entities", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
  entity t:
    id: serial @pk
`);
    expect(result).toContain("VALIDATE.DUPLICATE_ENTITY");
  });

  it("detects duplicate fields", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    id: integer
`);
    expect(result).toContain("VALIDATE.DUPLICATE_FIELD");
  });

  it("detects duplicate enums and values", () => {
    expect(
      codes(`
namespace app:
  enum E:
    a
  enum E:
    b
`)
    ).toContain("VALIDATE.DUPLICATE_ENUM");

    expect(
      codes(`
namespace app:
  enum E:
    a
    a
`)
    ).toContain("VALIDATE.DUPLICATE_ENUM_VALUE");
  });

  it("warns when an entity and enum share a name", () => {
    const result = codes(`
namespace app:
  entity E:
    id: serial @pk
  enum E:
    a
`);
    expect(result).toContain("VALIDATE.NAME_COLLISION");
  });
});

describe("attribute rules", () => {
  it("warns about unknown attributes", () => {
    const { diagnostics } = run(`
namespace app:
  entity t:
    id: serial @pk
    email: varchar @unqiue
`);
    const unknown = diagnostics.find(
      (diagnostic) => diagnostic.code === "VALIDATE.UNKNOWN_ATTRIBUTE"
    );

    expect(unknown).toBeDefined();
    expect(unknown?.severity).toBe("warning");
    expect(unknown?.loc).toBeDefined();
  });

  it("requires a default value", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    x: text @default()
`);
    expect(result).toContain("VALIDATE.MISSING_DEFAULT");
  });

  it("requires an FK reference", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    user_id: integer @fk()
`);
    expect(result).toContain("VALIDATE.MISSING_FK_REFERENCE");
  });

  it("warns about parameters on pk/unique/index", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk(1)
`);
    expect(result).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });
});

describe("type rules", () => {
  it("warns about unknown types", () => {
    const { diagnostics } = run(`
namespace app:
  entity t:
    id: serial @pk
    x: varchr
`);
    const unknown = diagnostics.find(
      (diagnostic) => diagnostic.code === "VALIDATE.UNKNOWN_TYPE"
    );

    expect(unknown).toBeDefined();
    expect(unknown?.severity).toBe("warning");
  });

  it("errors on empty enums", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
  enum E:
`);
    expect(result).toContain("VALIDATE.EMPTY_ENUM");
  });
});

describe("incomplete documents", () => {
  it("reports incomplete refs instead of throwing", () => {
    const result = codes(`
namespace app:
  ref x:
`);
    expect(result).toContain("VALIDATE.INCOMPLETE_REF");
  });

  it("survives every prefix of a schema with refs", () => {
    const source = `
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
  ref PostAuthor: posts.user_id > users.id
`;

    for (let index = 0; index <= source.length; index += 1) {
      expect(() => run(source.slice(0, index))).not.toThrow();
    }
  });
});

describe("foreign key rules", () => {
  it("detects unknown tables", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
`);
    expect(result).toContain("VALIDATE.UNKNOWN_FK_TARGET");
  });

  it("detects unknown columns", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.missing)
`);
    expect(result).toContain("VALIDATE.UNKNOWN_FK_COLUMN");
  });

  it("detects unknown namespaces", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> auth.users.id)
`);
    expect(result).toContain("VALIDATE.UNKNOWN_FK_NAMESPACE");
  });

  it("detects invalid referential actions", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id, onDelete: explode)
`);
    expect(result).toContain("VALIDATE.INVALID_REFERENTIAL_ACTION");
  });

  it("detects malformed references", () => {
    const ast = [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            fields: [
              {
                name: "id",
                type: "integer",
                attributes: [{ name: "fk", params: ["> users"] }],
              },
            ],
          },
        ],
      },
    ];

    const diagnostics = validate(ast as any);
    expect(diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "VALIDATE.INVALID_FK_REFERENCE"
    );
  });
});

describe("key rules", () => {
  it("warns about missing primary keys", () => {
    const { diagnostics } = run(`
namespace app:
  entity t:
    name: varchar
`);
    const missing = diagnostics.find(
      (diagnostic) => diagnostic.code === "VALIDATE.MISSING_PRIMARY_KEY"
    );

    expect(missing).toBeDefined();
    expect(missing?.severity).toBe("warning");
  });

  it("errors on multiple primary keys", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    other: integer @pk
`);
    expect(result).toContain("VALIDATE.MULTIPLE_PRIMARY_KEYS");
  });

  it("warns about empty entities and namespaces", () => {
    expect(
      codes(`
namespace app:
  entity t:
`)
    ).toContain("VALIDATE.EMPTY_ENTITY");

    expect(codes(`namespace app:`)).toContain("VALIDATE.EMPTY_NAMESPACE");
  });
});

describe("language-depth rules", () => {
  it("accepts type arguments, arrays, and nullability", () => {
    const { diagnostics } = run(`
namespace app:
  entity t:
    id: serial @pk
    name: varchar(255)!
    scores: numeric(10, 2)[]
    nickname: text?
`);
    expect(diagnostics).toEqual([]);
  });

  it("accepts entity-level composite constraints", () => {
    const { diagnostics } = run(`
namespace app:
  entity bookings @primary_key(id, country) @unique(country, booking_date) @index(country) @check('debt >= 0') @map('bookings_tbl') @note('bookings'):
    id: integer
    country: varchar
    booking_date: date
`);
    expect(diagnostics).toEqual([]);
  });

  it("detects unknown columns in entity-level constraints", () => {
    const result = codes(`
namespace app:
  entity bookings @primary_key(id, missing):
    id: integer
`);
    expect(result).toContain("VALIDATE.UNKNOWN_COLUMN");
  });

  it("requires columns for composite constraints", () => {
    const result = codes(`
namespace app:
  entity bookings @primary_key():
    id: integer
`);
    expect(result).toContain("VALIDATE.MISSING_COLUMNS");
  });

  it("requires check expressions and attribute values", () => {
    const result = codes(`
namespace app:
  entity bookings @check() @note() @map():
    id: integer
`);
    expect(result).toContain("VALIDATE.MISSING_CHECK_EXPRESSION");
    expect(result).toContain("VALIDATE.MISSING_ATTRIBUTE_VALUE");
  });

  it("warns when entity attributes are used on fields", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk @primary_key(id)
`);
    expect(result).toContain("VALIDATE.ENTITY_ATTRIBUTE_ON_FIELD");
  });

  it("warns when field attributes are used on entities", () => {
    const result = codes(`
namespace app:
  entity t @pk:
    id: serial @pk
`);
    expect(result).toContain("VALIDATE.FIELD_ATTRIBUTE_ON_ENTITY");
  });

  it("detects conflicting nullability", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @not_null @null
`);
    expect(result).toContain("VALIDATE.CONFLICTING_NULLABILITY");
  });

  it("detects conflicting primary keys", () => {
    const result = codes(`
namespace app:
  entity t @primary_key(id):
    id: serial @pk
`);
    expect(result).toContain("VALIDATE.CONFLICTING_PRIMARY_KEYS");
  });

  it("does not warn about a missing key when @primary_key is present", () => {
    const result = codes(`
namespace app:
  entity t @primary_key(id, other):
    id: integer
    other: integer
`);
    expect(result).not.toContain("VALIDATE.MISSING_PRIMARY_KEY");
  });
});

describe("enum members", () => {
  it("accepts @map and @note", () => {
    const result = codes(`
namespace app:
  enum role:
    member
    admin @map('ADMIN') @note('Full access')
`);
    expect(result).toEqual([]);
  });

  it("rejects other attributes", () => {
    const result = codes(`
namespace app:
  enum role:
    admin @pk
`);
    expect(result).toContain("VALIDATE.INVALID_ENUM_ATTRIBUTE");
  });

  it("requires a value on @map and @note", () => {
    const result = codes(`
namespace app:
  enum role:
    admin @map
`);
    expect(result).toContain("VALIDATE.MISSING_ATTRIBUTE_VALUE");
  });

  it("requires quoted strings on @map", () => {
    const result = codes(`
namespace app:
  enum role:
    admin @map(42)
`);
    expect(result).toContain("VALIDATE.INVALID_ENUM_ATTRIBUTE");
  });

  it("rejects duplicate physical values", () => {
    const result = codes(`
namespace app:
  enum role:
    admin @map('ADMIN')
    owner @map('ADMIN')
`);
    expect(result).toContain("VALIDATE.DUPLICATE_ENUM_VALUE");
  });
});

describe("named constraints and index options", () => {
  it("accepts names and valid index options", () => {
    const result = codes(`
namespace app:
  entity users @primary_key(id, region, name: 'users_pkey') @unique(email, name: 'users_email_key') @index(created_at, name: 'users_created_idx', type: hash, sort: desc, length: 12, clustered: false) @check('total >= 0', name: 'users_total_positive'):
    id: integer
    region: varchar
    email: varchar
    created_at: timestamp
    total: numeric
`);
    expect(result).toEqual([]);
  });

  it("accepts options on field constraints", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk(name: 'users_pkey')
    email: varchar @unique(name: 'users_email_key')
    created_at: timestamp @index(name: 'users_created_idx', type: btree)
`);
    expect(result).toEqual([]);
  });

  it("rejects unknown options", () => {
    const result = codes(`
namespace app:
  entity users @index(email, color: red):
    id: serial @pk
    email: varchar
`);
    expect(result).toContain("VALIDATE.INVALID_ATTRIBUTE_OPTION");
  });

  it("rejects invalid index options", () => {
    expect(
      codes(`
namespace app:
  entity users @index(email, type: unknown):
    id: serial @pk
    email: varchar
`)
    ).toContain("VALIDATE.INVALID_INDEX_OPTION");

    expect(
      codes(`
namespace app:
  entity users @index(email, sort: sideways):
    id: serial @pk
    email: varchar
`)
    ).toContain("VALIDATE.INVALID_INDEX_OPTION");

    expect(
      codes(`
namespace app:
  entity users @index(email, length: 0):
    id: serial @pk
    email: varchar
`)
    ).toContain("VALIDATE.INVALID_INDEX_OPTION");

    expect(
      codes(`
namespace app:
  entity users @index(email, clustered: maybe):
    id: serial @pk
    email: varchar
`)
    ).toContain("VALIDATE.INVALID_INDEX_OPTION");
  });

  it("rejects both name and map", () => {
    const result = codes(`
namespace app:
  entity users @index(email, name: 'one', map: 'two'):
    id: serial @pk
    email: varchar
`);
    expect(result).toContain("VALIDATE.CONFLICTING_CONSTRAINT_NAME");
  });

  it("rejects columns on field constraints", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar @unique(email)
`);
    expect(result).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });
});

describe("native type attributes", () => {
  it("accepts dotted native types on fields", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    name: text @db.VarChar(255)
    created_at: timestamp @db.Timestamptz(3)
`);
    expect(result).toEqual([]);
  });

  it("warns when a native type is used on an entity", () => {
    const result = codes(`
namespace app:
  entity users @db.VarChar(255):
    id: serial @pk
`);
    expect(result).toContain("VALIDATE.NATIVE_TYPE_ON_ENTITY");
  });

  it("warns when a native type overrides serial identity", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk @db.BigInt
`);
    expect(result).toContain("VALIDATE.NATIVE_TYPE_OVERRIDES_SERIAL");
  });
});

describe("lifecycle attributes and generated defaults", () => {
  it("accepts lifecycle attributes on compatible fields", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at
    token: uuid! @on_create(uuid())
    seen_at: timestamp @on_update(now())
`);
    expect(result).toEqual([]);
  });

  it("accepts Prisma-style camelCase aliases", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    updatedAt: timestamp! @updatedAt
    token: uuid! @onCreate(uuid())
    seenAt: timestamp @onUpdate(now())
`);
    expect(result).toEqual([]);
  });

  it("requires a temporal field for @updated_at", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    updated_at: text! @updated_at
`);
    expect(result).toContain("VALIDATE.INVALID_LIFECYCLE_TYPE");
  });

  it("rejects duplicate lifecycle attributes", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    first: timestamp! @updated_at
    second: timestamp! @updated_at
`);
    expect(result).toContain("VALIDATE.DUPLICATE_LIFECYCLE_ATTRIBUTE");
  });

  it("requires an expression for @on_create and @on_update", () => {
    expect(
      codes(`
namespace app:
  entity users:
    id: serial @pk
    token: uuid! @on_create
`)
    ).toContain("VALIDATE.MISSING_LIFECYCLE_VALUE");

    expect(
      codes(`
namespace app:
  entity users:
    id: serial @pk
    seen_at: timestamp @on_update
`)
    ).toContain("VALIDATE.MISSING_LIFECYCLE_VALUE");
  });

  it("rejects lifecycle attributes on list fields", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    timestamps: timestamp[] @updated_at
`);
    expect(result).toContain("VALIDATE.INVALID_LIFECYCLE_FIELD");
  });

  it("warns when a default must be generated by the application", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    slug: text! @default(cuid())
`);
    expect(result).toContain("VALIDATE.APPLICATION_DEFAULT");
  });

  it("rejects env() as a column default", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    name: text! @default(env('NAME'))
`);
    expect(result).toContain("VALIDATE.UNSUPPORTED_DEFAULT");
  });

  it("requires autoincrement() on an integer field", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    name: text! @default(autoincrement())
`);
    expect(result).toContain("VALIDATE.INVALID_DEFAULT");
  });
});

describe("validation attributes", () => {
  it("accepts valid string, number, and list validators", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    email: text! @email
    name: text! @length(2, 100)
    site: text @url
    token: uuid! @uuid
    code: text! @regex('^[a-z]+$')
    handle: text! @startsWith('@') @contains('_') @trim @lower
    age: integer @gte(0) @lte(120)
    tags: text[] @length(1, 5)
`);
    expect(result).toEqual([]);
  });

  it("accepts snake_case aliases", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    handle: text! @starts_with('@') @ends_with('!')
`);
    expect(result).toEqual([]);
  });

  it("accepts an optional message", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    email: text! @email('Enter a valid email')
    age: integer @gt(0, 'Must be positive')
`);
    expect(result).toEqual([]);
  });

  it("rejects validators on the wrong field type", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    email: integer @email
`);
    expect(result).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("requires arguments for value validators", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    code: text @regex
`);
    expect(result).toContain("VALIDATE.MISSING_VALIDATION_PARAM");
  });

  it("rejects invalid argument kinds", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    age: integer @gt('zero')
`);
    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects invalid regex patterns", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    code: text @regex('[')
`);
    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects parameters on no-argument validators", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    name: text @trim(1)
`);
    expect(result).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("rejects a length range where min is greater than max", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    name: text @length(10, 2)
`);
    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("partials", () => {
  it("accepts a valid partial", () => {
    const result = codes(`
namespace app:
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updatedAt

  entity users:
    id: serial @pk
    ~timestamps
`);

    expect(result).toEqual([]);
  });

  it("reports unknown partials", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    ~missing
`);

    expect(result).toContain("VALIDATE.UNKNOWN_PARTIAL");
  });

  it("reports cycles", () => {
    const result = codes(`
namespace app:
  partial a:
    ~b
  partial b:
    ~a
  entity users:
    id: serial @pk
    ~a
`);

    expect(result).toContain("VALIDATE.PARTIAL_CYCLE");
  });

  it("reports duplicate fields after expansion", () => {
    const result = codes(`
namespace app:
  partial timestamps:
    created_at: timestamp!

  entity users:
    id: serial @pk
    created_at: timestamp! @default(now())
    ~timestamps
`);

    expect(result).toContain("VALIDATE.DUPLICATE_FIELD");
  });
});

describe("type declarations", () => {
  it("accepts valid aliases and composite types", () => {
    const result = codes(`
namespace app:
  type email = varchar(255)

  type address:
    street: text!
    city: text!

  entity users:
    id: serial @pk
    email: email!
    home: address
`);

    expect(result).toEqual([]);
  });

  it("reports duplicate type names", () => {
    const result = codes(`
namespace app:
  type email = varchar(255)
  type email = varchar(320)
`);

    expect(result).toContain("VALIDATE.DUPLICATE_TYPE");
  });

  it("warns about unknown alias targets", () => {
    const result = codes(`
namespace app:
  type email = emial
`);

    expect(result).toContain("VALIDATE.UNKNOWN_TYPE");
  });

  it("rejects attributes on composite fields", () => {
    const result = codes(`
namespace app:
  type address:
    street: text! @pk
`);

    expect(result).toContain("VALIDATE.INVALID_COMPOSITE_ATTRIBUTE");
  });

  it("rejects empty composite types", () => {
    const result = codes(`
namespace app:
  type empty:
`);

    expect(result).toContain("VALIDATE.EMPTY_COMPOSITE_TYPE");
  });

  it("reports alias cycles", () => {
    const result = codes(`
namespace app:
  type a = b
  type b = a
`);

    expect(result).toContain("VALIDATE.TYPE_ALIAS_CYCLE");
  });
});

describe("views", () => {
  it("accepts a view with sql", () => {
    const result = codes(`
namespace app:
  view active_users:
    sql('SELECT 1')
`);

    expect(result).toEqual([]);
  });

  it("accepts an existing view mapping", () => {
    const result = codes(`
namespace app:
  view active_users @map('active_users_v'):
    id: integer!
`);

    expect(result).toEqual([]);
  });

  it("requires a body or mapping", () => {
    const result = codes(`
namespace app:
  view active_users:
    id: integer!
`);

    expect(result).toContain("VALIDATE.VIEW_WITHOUT_BODY");
  });

  it("rejects empty sql", () => {
    const result = codes(`
namespace app:
  view active_users:
    sql('')
`);

    expect(result).toContain("VALIDATE.EMPTY_VIEW_SQL");
  });

  it("reports duplicate view names", () => {
    const result = codes(`
namespace app:
  view active_users:
    sql('SELECT 1')
  view active_users:
    sql('SELECT 2')
`);

    expect(result).toContain("VALIDATE.DUPLICATE_VIEW");
  });
});

describe("relations", () => {
  it("accepts paired relations and scalar FKs", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor')

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    author: users @relation('PostAuthor', from: author_id, references: id)
`);

    expect(result).toEqual([]);
  });

  it("reports unknown relation targets", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    author: missing @relation('PostAuthor')
`);

    expect(result).toContain("VALIDATE.UNKNOWN_RELATION_TARGET");
  });

  it("warns when a named relation has no back-relation", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author: users @relation('PostAuthor')
`);

    expect(result).toContain("VALIDATE.UNPAIRED_RELATION");
  });

  it("reports unknown source and target fields", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author: users @relation('PostAuthor', from: author_id, references: nope)
`);

    expect(result).toContain("VALIDATE.UNKNOWN_RELATION_SOURCE_FIELD");
    expect(result).toContain("VALIDATE.UNKNOWN_RELATION_TARGET_FIELD");
  });

  it("rejects column attributes on relation fields", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor') @default(now())
`);

    expect(result).toContain("VALIDATE.RELATION_FIELD_ATTRIBUTE");
  });

  it("accepts paired many-to-many relations", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation('PostTags', <>)

  entity tags:
    id: serial @pk
    posts: posts[] @relation('PostTags', <>)
`);

    expect(result).toEqual([]);
  });
});

describe("composite foreign keys", () => {
  it("accepts a valid composite foreign key", () => {
    const result = codes(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)

  entity order_items:
    order_id: integer!
    region: varchar!
    @primary_key(order_id, region)
    @fk((order_id, region), > orders.(id, region), onDelete: cascade)
`);

    expect(result).toEqual([]);
  });

  it("reports column count mismatches", () => {
    const result = codes(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)

  entity order_items:
    order_id: integer!
    @fk((order_id), > orders.(id, region))
`);

    expect(result).toContain("VALIDATE.FK_COLUMN_COUNT_MISMATCH");
  });

  it("reports unknown local and target columns", () => {
    const result = codes(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)

  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((missing, region), > orders.(id, nope))
`);

    expect(result).toContain("VALIDATE.UNKNOWN_FK_SOURCE_COLUMN");
    expect(result).toContain("VALIDATE.UNKNOWN_FK_COLUMN");
  });

  it("warns about type mismatches", () => {
    const result = codes(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)

  entity order_items:
    order_id: varchar!
    region: varchar!
    @fk((order_id, region), > orders.(id, region))
`);

    expect(result).toContain("VALIDATE.FK_TYPE_MISMATCH");
  });
});

describe("many-to-many relations", () => {
  it("accepts an implicit join table", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation('PostTags', <>)
  entity tags:
    id: serial @pk
    posts: posts[] @relation('PostTags', <>)
`);

    expect(result).toEqual([]);
  });

  it("accepts self many-to-many relations", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    followers: users[] @relation('UserFollows', <>)
    following: users[] @relation('UserFollows', <>)
`);

    expect(result).toEqual([]);
  });

  it("reports unknown through entities", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>, through: missing)
  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>, through: missing)
`);

    expect(result).toContain("VALIDATE.UNKNOWN_THROUGH_ENTITY");
  });

  it("warns when a through entity has no foreign keys", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>, through: post_tags)
  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>, through: post_tags)
  entity post_tags:
    note: text
`);

    expect(result).toContain("VALIDATE.INVALID_THROUGH_ENTITY");
  });

  it("reports conflicting join-table maps", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>, map: 'one_join')
  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>, map: 'two_join')
`);

    expect(result).toContain("VALIDATE.M2M_CONFLICTING_MAP");
  });

  it("requires a single-column primary key for implicit joins", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>)
  entity tags:
    a: integer!
    b: integer!
    posts: posts[] @relation(<>)
    @primary_key(a, b)
`);

    expect(result).toContain("VALIDATE.M2M_TARGET_KEY");
  });
});

describe("inferred relations", () => {
  it("accepts relations inferred from entity types", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[]

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
`);

    expect(result).toEqual([]);
  });

  it("accepts many-to-many inferred from two arrays", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[]

  entity tags:
    id: serial @pk
    posts: posts[]
`);

    expect(result).toEqual([]);
  });

  it("still rejects column attributes on inferred relations", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk

  entity posts:
    id: serial @pk
    author: users @default('x')
`);

    expect(result).toContain("VALIDATE.RELATION_FIELD_ATTRIBUTE");
  });
});

describe("top-level refs", () => {
  it("reports relationship property collisions", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
    author: text
  ref posts.author_id > users.id
`);

    expect(result).toContain("VALIDATE.RELATION_PROPERTY_COLLISION");
  });

  it("accepts a valid ref", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id [onDelete: cascade]
`);

    expect(result).toEqual([]);
  });

  it("accepts one-to-one and many-to-many refs", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity profiles:
    id: serial @pk
    user_id: integer!
  entity tags:
    id: serial @pk
  ref UserProfile: users.id - profiles.user_id
  ref PostTags: users.id <> tags.id
`);

    expect(result).toEqual([]);
  });

  it("reports unknown tables and columns", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
  ref Bad: posts.missing > users.id
  ref Worse: posts.id > missing.id
`);

    expect(result).toContain("VALIDATE.UNKNOWN_REF_COLUMN");
    expect(result).toContain("VALIDATE.UNKNOWN_REF_TABLE");
  });

  it("reports column count mismatches", () => {
    const result = codes(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    @primary_key(order_id)
  ref Bad: order_items.(order_id) > orders.(id, region)
`);

    expect(result).toContain("VALIDATE.REF_COLUMN_COUNT_MISMATCH");
  });

  it("reports duplicate ref names", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref Same: posts.author_id > users.id
  ref Same: posts.id > users.id
`);

    expect(result).toContain("VALIDATE.DUPLICATE_REF_NAME");
  });

  it("reports duplicate FK declarations", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
  ref PostAuthor: posts.author_id > users.id
`);

    expect(result).toContain("VALIDATE.DUPLICATE_REF_FK");
  });
});

describe("extended validation attributes", () => {
  it("accepts the new field and cross-field checks", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    age: integer @min(0) @max(120)
    score: integer @between(1, 10)
    count: integer @positive @int @multipleOf(2)
    status: text @in('a', 'b')
    code: text @notBlank @noWhitespace @equals('X')
    tags: text[] @minItems(1) @maxItems(5) @nonEmpty
    birthday: date @past
    start: date @beforeDate('2030-01-01')
    handle: text @slug
    ip: text @ipv4
    password: text @equalsField('confirm')
    confirm: text
    finish: date @afterField('birthday')
    role: text @requiredIf('status', 'active')
    phone: text @exactlyOneOf('phone', 'email')
    email: text
    backup: text @atLeastOneOf('phone', 'email')
    price: decimal(10, 2) @check('price >= 0')
`);

    expect(result).toEqual([]);
  });

  it("rejects numeric checks on strings", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    name: text @min(0)
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("requires values for in", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    status: text @in
`);

    expect(result).toContain("VALIDATE.MISSING_VALIDATION_PARAM");
  });

  it("rejects array checks on scalar fields", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    name: text @minItems(1)
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("reports unknown cross-field references", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    password: text @equalsField('missing')
`);

    expect(result).toContain("VALIDATE.UNKNOWN_COMPARISON_FIELD");
  });

  it("rejects invalid compare operators", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    a: integer
    b: integer @compareField('a', '==')
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("requires two fields for exactlyOneOf", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    phone: text @exactlyOneOf('phone')
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("requires an expression for field-level check", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    price: integer @check
`);

    expect(result).toContain("VALIDATE.MISSING_CHECK_EXPRESSION");
  });
});

describe("extended validation edge cases", () => {
  it("rejects multipleOf zero", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    count: integer @multipleOf(0)
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects invalid date literals", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    start: date @beforeDate('not-a-date')
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects out-of-range calendar dates", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    start: date @beforeDate('2024-02-30')
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects null in membership checks", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    status: text @in('a', null)
`);

    expect(result).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects relation fields as cross-field targets", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    author: users
    checked_at: date @afterField('author')
  entity users:
    id: serial @pk
    posts: posts[]
`);

    expect(result).toContain("VALIDATE.UNKNOWN_COMPARISON_FIELD");
  });
});

describe("advanced index validation", () => {
  it("accepts expression, partial, full-text, and per-column sort indexes", () => {
    const result = codes(`
namespace app:
  entity users @index(created_at: desc, id: asc) @index(lower(email)) @index(status, where: 'status = ''active''') @index(body, fulltext: true, language: 'english'):
    id: serial @pk
    email: text
    created_at: timestamp
    status: text
    body: text
`);

    expect(result).toEqual([]);
  });

  it("accepts the expression option form", () => {
    const result = codes(`
namespace app:
  entity users @index(expression: 'lower(email)'):
    id: serial @pk
    email: text
`);

    expect(result).toEqual([]);
  });

  it("rejects invalid per-column sort values", () => {
    const result = codes(`
namespace app:
  entity users @index(created_at: sideways):
    id: serial @pk
    created_at: timestamp
`);

    expect(result).toContain("VALIDATE.INVALID_INDEX_OPTION");
  });

  it("requires a partial predicate", () => {
    const result = codes(`
namespace app:
  entity users @index(email, where: ''):
    id: serial @pk
    email: text
`);

    expect(result).toContain("VALIDATE.MISSING_ATTRIBUTE_VALUE");
  });

  it("requires fulltext to be true or false", () => {
    const result = codes(`
namespace app:
  entity users @index(body, fulltext: maybe):
    id: serial @pk
    body: text
`);

    expect(result).toContain("VALIDATE.INVALID_INDEX_OPTION");
  });

  it("still rejects unknown columns", () => {
    const result = codes(`
namespace app:
  entity users @index(nope):
    id: serial @pk
    email: text
`);

    expect(result).toContain("VALIDATE.UNKNOWN_COLUMN");
  });
});

describe("relation fields in column lists", () => {
  it("rejects a relation field in an index", () => {
    const result = codes(`
namespace app:
  entity posts @index(author):
    id: serial @pk
    title: text
    author: users
  entity users:
    id: serial @pk
    posts: posts[]
`);

    expect(result).toContain("VALIDATE.RELATION_COLUMN");
  });

  it("rejects a relation field in a unique constraint", () => {
    const result = codes(`
namespace app:
  entity posts @unique(author):
    id: serial @pk
    author: users
  entity users:
    id: serial @pk
    posts: posts[]
`);

    expect(result).toContain("VALIDATE.RELATION_COLUMN");
  });

  it("rejects a relation field in a composite primary key", () => {
    const result = codes(`
namespace app:
  entity posts @primary_key(author, id):
    id: serial
    author: users
  entity users:
    id: serial @pk
    posts: posts[]
`);

    expect(result).toContain("VALIDATE.RELATION_COLUMN");
  });

  it("rejects a relation field with a per-column sort", () => {
    const result = codes(`
namespace app:
  entity posts @index(author: desc):
    id: serial @pk
    author: users
  entity users:
    id: serial @pk
    posts: posts[]
`);

    expect(result).toContain("VALIDATE.RELATION_COLUMN");
  });
});

describe("deprecations", () => {
  it("warns about legacy relationship syntax", () => {
    const { ast } = new YetiParser(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users @relation(from: author_id)
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region))
`).parse();
    const diagnostics = validate(ast, { deprecations: true });
    const result = diagnostics.map((diagnostic) => diagnostic.code);

    expect(result).toContain("VALIDATE.DEPRECATED_INLINE_FK");
    expect(result).toContain("VALIDATE.DEPRECATED_COMPOSITE_FK");
    expect(result).toContain("VALIDATE.DEPRECATED_RELATION_ATTRIBUTE");
    expect(result).toContain("VALIDATE.DEPRECATED_RELATION_FIELD");
    expect(
      diagnostics.every((diagnostic) => diagnostic.severity === "warning")
    ).toBe(true);
  });

  it("does not warn unless deprecations are requested", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
`);

    expect(result).not.toContain("VALIDATE.DEPRECATED_INLINE_FK");
  });
});
