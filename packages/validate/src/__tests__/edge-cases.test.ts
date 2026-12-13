import { describe, expect, it } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { validate } from "../index";

function run(source: string) {
  const { ast, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return validate(ast);
}

function codes(source: string) {
  return run(source).map((diagnostic) => diagnostic.code);
}

function messages(source: string, code: string) {
  return run(source)
    .filter((diagnostic) => diagnostic.code === code)
    .map((diagnostic) => diagnostic.message);
}

describe("view attribute and name rules", () => {
  it("rejects attributes other than map and note on a view", () => {
    const result = codes(`
namespace app:
  view active_users @map('active_users_v') @pk:
    id: integer!
`);

    expect(result).toContain("VALIDATE.INVALID_VIEW_ATTRIBUTE");
  });

  it("requires a value for map and note on a view", () => {
    const result = codes(`
namespace app:
  view active_users @note:
    id: integer!
`);

    expect(result).toContain("VALIDATE.MISSING_ATTRIBUTE_VALUE");
  });

  it("warns when a view shares a name with an entity", () => {
    const result = codes(`
namespace app:
  entity active_users:
    id: serial @pk
  view active_users @map('active_users_v'):
    id: integer!
`);

    expect(result).toContain("VALIDATE.NAME_COLLISION");
  });

  it("warns when a view shares a name with an enum", () => {
    const result = codes(`
namespace app:
  enum active_users:
    enabled
  view active_users @map('active_users_v'):
    id: integer!
`);

    expect(result).toContain("VALIDATE.NAME_COLLISION");
  });

  it("reports duplicate fields inside a view", () => {
    const result = codes(`
namespace app:
  view active_users:
    sql('SELECT 1')
    id: integer!
    id: integer!
`);

    expect(result).toContain("VALIDATE.DUPLICATE_FIELD");
  });
});

describe("entity attribute edge cases", () => {
  it("warns about unknown attributes on an entity", () => {
    const result = codes(`
namespace app:
  entity t @bogus:
    id: serial @pk
`);

    expect(result).toContain("VALIDATE.UNKNOWN_ATTRIBUTE");
  });

  it("requires a reference on an entity-level foreign key", () => {
    const result = codes(`
namespace app:
  entity t @fk:
    id: serial @pk
`);

    expect(result).toContain("VALIDATE.MISSING_FK_REFERENCE");
  });

  it("rejects columns on a field-level index", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    email: text @index(email)
`);

    expect(result).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("requires a value for note on a field", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    email: text @note
`);

    expect(result).toContain("VALIDATE.MISSING_ATTRIBUTE_VALUE");
  });

  it("rejects parameters on nullability attributes", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    email: text @not_null(1)
`);

    expect(result).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("requires a value for an empty constraint name", () => {
    const result = codes(`
namespace app:
  entity t @unique(id, name: ''):
    id: integer
`);

    expect(result).toContain("VALIDATE.MISSING_ATTRIBUTE_VALUE");
  });

  it("requires at least one column on an index", () => {
    const result = codes(`
namespace app:
  entity t @index():
    id: serial @pk
`);

    expect(result).toContain("VALIDATE.MISSING_COLUMNS");
  });

  it("requires a non-empty index expression", () => {
    const result = codes(`
namespace app:
  entity t @index(''):
    id: serial @pk
`);

    expect(result).toContain("VALIDATE.MISSING_ATTRIBUTE_VALUE");
  });
});

describe("lifecycle edge cases", () => {
  it("rejects duplicate on_create fields", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    first: uuid! @on_create(uuid())
    second: uuid! @on_create(uuid())
`);

    expect(result).toContain("VALIDATE.DUPLICATE_LIFECYCLE_ATTRIBUTE");
  });

  it("rejects duplicate on_update fields", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    first: timestamp @on_update(now())
    second: timestamp @on_update(now())
`);

    expect(result).toContain("VALIDATE.DUPLICATE_LIFECYCLE_ATTRIBUTE");
  });

  it("rejects parameters on updated_at", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    updated_at: timestamp @updated_at(1)
`);

    expect(result).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("rejects on_create on list fields", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    stamps: timestamp[] @on_create(now())
`);

    expect(result).toContain("VALIDATE.INVALID_LIFECYCLE_FIELD");
  });

  it("requires an expression for dbgenerated", () => {
    const result = codes(`
namespace app:
  entity t:
    id: serial @pk
    created_at: timestamp @default(dbgenerated())
`);

    expect(result).toContain("VALIDATE.MISSING_DEFAULT");
  });

  it("accepts dbgenerated with a SQL expression", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    created_at: timestamp @default(dbgenerated('now()'))
`)
    ).not.toContain("VALIDATE.MISSING_DEFAULT");
  });

  it("accepts autoincrement on an integer field", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: integer! @pk @default(autoincrement())
`)
    ).not.toContain("VALIDATE.INVALID_DEFAULT");
  });
});

describe("composite foreign key resolution", () => {
  it("reports an unknown namespace in a composite reference", () => {
    const result = codes(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
    @primary_key(id, region)
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > auth.orders.(id, region))
`);

    expect(result).toContain("VALIDATE.UNKNOWN_FK_NAMESPACE");
  });

  it("reports an unknown table in an existing namespace", () => {
    const result = codes(`
namespace app:
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > auth.missing.(id, region))
namespace auth:
  entity users:
    id: serial @pk
`);

    expect(result).toContain("VALIDATE.UNKNOWN_FK_TARGET");
  });

  it("reports an ambiguous composite target", () => {
    const result = codes(`
namespace app:
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region))
namespace auth:
  entity orders:
    id: integer!
    region: varchar!
namespace billing:
  entity orders:
    id: integer!
    region: varchar!
`);
    const ambiguous = messages(
      `
namespace app:
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region))
namespace auth:
  entity orders:
    id: integer!
    region: varchar!
namespace billing:
  entity orders:
    id: integer!
    region: varchar!
`,
      "VALIDATE.UNKNOWN_FK_TARGET"
    );

    expect(result).toContain("VALIDATE.UNKNOWN_FK_TARGET");
    expect(ambiguous.some((message) => message.includes("ambiguous"))).toBe(
      true
    );
  });

  it("validates composite referential actions", () => {
    expect(
      codes(`
namespace app:
  entity orders:
    id: integer!
    region: varchar!
  entity order_items:
    order_id: integer!
    region: varchar!
    @fk((order_id, region), > orders.(id, region), onDelete: cascade, onUpdate: no_action)
`)
    ).not.toContain("VALIDATE.INVALID_REFERENTIAL_ACTION");
  });

  it("treats serial types as their integer counterparts", () => {
    expect(
      codes(`
namespace app:
  entity orders:
    id: integer!
    big: bigint!
    small: smallint!
  entity order_items:
    order_id: serial!
    big_id: bigserial!
    small_id: smallserial!
    @fk((order_id), > orders.(id))
    @fk((big_id), > orders.(big))
    @fk((small_id), > orders.(small))
`)
    ).not.toContain("VALIDATE.FK_TYPE_MISMATCH");
  });
});

describe("relation naming edge cases", () => {
  it("reports duplicate relation names that are not a self pair", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor')
  entity posts:
    id: serial @pk
    author: users @relation('PostAuthor')
    editor: users @relation('PostAuthor')
`);

    expect(result).toContain("VALIDATE.DUPLICATE_RELATION_NAME");
  });

  it("warns when a many-to-many relation is not an array", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags @relation('PostTags', <>)
  entity tags:
    id: serial @pk
    posts: posts @relation('PostTags', <>)
`);

    expect(result).toContain("VALIDATE.MANY_TO_MANY_NOT_ARRAY");
  });

  it("reports conflicting through and map targets", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>, through: post_tags, map: 'post_tags_map')
  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>)
`);

    expect(result).toContain("VALIDATE.CONFLICTING_M2M_TARGET");
  });

  it("warns about an unpaired many-to-many relation", () => {
    const result = codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation('PostTags', <>)
  entity tags:
    id: serial @pk
`);

    expect(result).toContain("VALIDATE.UNPAIRED_RELATION");
  });

  it("accepts a through entity with two foreign keys", () => {
    expect(
      codes(`
namespace app:
  entity posts:
    id: serial @pk
    tags: tags[] @relation(<>, through: post_tags)
  entity tags:
    id: serial @pk
    posts: posts[] @relation(<>, through: post_tags)
  entity post_tags:
    post_id: integer! @fk((post_id), > posts.(id))
    tag_id: integer!
    @fk((tag_id), > tags.(id))
`)
    ).not.toContain("VALIDATE.INVALID_THROUGH_ENTITY");
  });

  it("ignores non-column attributes on relation fields", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @note('authored posts')
  entity posts:
    id: serial @pk
    author: users
`);

    expect(result).not.toContain("VALIDATE.RELATION_FIELD_ATTRIBUTE");
  });

  it("skips non-matching back-relations while pairing", () => {
    const result = codes(`
namespace app:
  entity users:
    id: serial @pk
    posts: posts[] @relation('PostAuthor')
  entity admins:
    id: serial @pk
    posts: posts[] @relation('PostReviewer')
  entity posts:
    id: serial @pk
    reviewer: admins @relation('PostReviewer')
    author: users @relation('PostAuthor')
`);

    expect(result).not.toContain("VALIDATE.UNPAIRED_RELATION");
  });
});

describe("type declaration edge cases", () => {
  it("warns when a type shares a name with an enum", () => {
    const result = codes(`
namespace app:
  enum email:
    personal
    work
  type email = varchar(255)
`);

    expect(result).toContain("VALIDATE.NAME_COLLISION");
  });

  it("accepts an alias that targets an enum", () => {
    expect(
      codes(`
namespace app:
  enum status:
    active
  type state = Status
`)
    ).not.toContain("VALIDATE.UNKNOWN_TYPE");
  });

  it("reports duplicate fields in a composite type", () => {
    const result = codes(`
namespace app:
  type address:
    city: text
    city: text
`);

    expect(result).toContain("VALIDATE.DUPLICATE_TYPE_FIELD");
  });
});

describe("length validation", () => {
  it("reports length on a non-string scalar", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    count: integer @length(1, 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("reports a missing or excessive argument list", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @length
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @length(1, 2, 'msg', 'extra')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("reports non-numeric bounds", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @length('a', 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @length(1, 'b')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string length message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @length(1, 2, 5)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("string validator edge cases", () => {
  it("rejects more than one message argument", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    email: text @email('one', 'two')
`)
    ).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    email: text @email(1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("text validator edge cases", () => {
  it("reports text validators on non-string fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    count: integer @regex('^[0-9]+$')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("rejects excessive arguments", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @startsWith('a', 'b', 'c')
`)
    ).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("rejects a non-string value", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @contains(1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @contains('a', 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("number validator edge cases", () => {
  it("reports number validators on non-number fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @gt(1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("requires a numeric value", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @gte
`)
    ).toContain("VALIDATE.MISSING_VALIDATION_PARAM");
  });

  it("rejects excessive arguments", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @lte(1, 'msg', 2)
`)
    ).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @gt(1, 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("no-argument validator edge cases", () => {
  it("reports no-arg validators on non-string fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    count: integer @trim
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });
});

describe("numeric limit edge cases", () => {
  it("reports an invalid argument count", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @min
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @between(1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("reports non-numeric values", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @max('ten')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @between(1, 'ten')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @min(1, 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a reversed between range", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @between(5, 1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("numeric simple, multipleOf, and membership edge cases", () => {
  it("reports simple numeric validators on non-number fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @positive
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("rejects excessive arguments on simple numeric validators", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @positive('one', 'two')
`)
    ).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("rejects a non-string message on simple numeric validators", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @int(1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("reports multipleOf on non-number fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @multipleOf(2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("requires a multipleOf value", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    count: integer @multipleOf
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    count: integer @multipleOf(1, 'msg', 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("requires a numeric multipleOf value", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    count: integer @multipleOf('two')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string multipleOf message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    count: integer @multipleOf(2, 3)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects in on list fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    tags: text[] @in('a', 'b')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });
});

describe("equals validator edge cases", () => {
  it("rejects equals on list fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    tags: text[] @equals('a')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("reports an invalid argument count", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @equals
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @equals('a', 'b', 'c')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a value of the wrong kind", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @equals(1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @equals('a', 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("accepts numeric and boolean literals matching the field type", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    age: integer @equals(5)
    active: boolean @equals(true)
`)
    ).not.toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("array size edge cases", () => {
  it("reports an invalid argument count", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    tags: text[] @minItems(1, 'msg', 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    tags: text[] @nonEmpty(1, 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-numeric size", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    tags: text[] @maxItems('one')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a negative size", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    tags: text[] @maxItems(-1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    tags: text[] @minItems(1, 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("date validator edge cases", () => {
  it("reports no-arg date validators on non-date fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @past
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("rejects extra arguments on no-arg date validators", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    birthday: date @future('one', 'two')
`)
    ).toContain("VALIDATE.UNEXPECTED_ATTRIBUTE_PARAMS");
  });

  it("rejects a non-string message on no-arg date validators", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    birthday: date @past(1)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("reports date-arg validators on non-date fields", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @beforeDate('2030-01-01')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_TARGET");
  });

  it("reports an invalid argument count", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    birthday: date @beforeDate
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    birthday: date @afterDate('2030-01-01', 'msg', 'extra')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string date", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    birthday: date @beforeDate(5)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    birthday: date @beforeDate('2030-01-01', 2)
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("accepts date strings that parse without a calendar literal", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    birthday: date @beforeDate('January 1, 2030')
`)
    ).not.toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });
});

describe("cross-field validator edge cases", () => {
  it("reports an invalid argument count", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @equalsField
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");

    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @equalsField('other', 'msg', 'extra')
    other: text
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("rejects a non-string message", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    name: text @equalsField('other', 2)
    other: text
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("reports an invalid compareField argument count", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    a: integer
    b: integer @compareField('a')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("reports an unknown compareField target", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    b: integer @compareField('missing', '>')
`)
    ).toContain("VALIDATE.UNKNOWN_COMPARISON_FIELD");
  });

  it("reports an invalid requiredIf argument count", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    status: text
    role: text @requiredIf('status')
`)
    ).toContain("VALIDATE.INVALID_VALIDATION_PARAM");
  });

  it("reports an unknown requiredIf target", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    role: text @requiredIf('missing', 'active')
`)
    ).toContain("VALIDATE.UNKNOWN_COMPARISON_FIELD");
  });

  it("reports an unknown field-set member", () => {
    expect(
      codes(`
namespace app:
  entity t:
    id: serial @pk
    email: text
    phone: text @exactlyOneOf('email', 'missing')
`)
    ).toContain("VALIDATE.UNKNOWN_COMPARISON_FIELD");
  });
});

describe("attributes without parser-provided kinds", () => {
  function manualAst(attributes: Array<{ name: string; params: string[] }>) {
    return [
      {
        name: "app",
        enums: [],
        entities: [
          {
            name: "t",
            fields: [
              {
                name: "id",
                type: "serial",
                attributes: [{ name: "pk", params: [] }],
              },
              {
                name: "value",
                type: "text",
                attributes,
              },
            ],
          },
        ],
      },
    ];
  }

  it("infers numeric kinds from attribute values", () => {
    const diagnostics = validate(
      manualAst([{ name: "length", params: ["1", "5"] }]) as never
    );

    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "VALIDATE.INVALID_VALIDATION_PARAM" &&
          diagnostic.message.includes("must be a number")
      )
    ).toBe(false);
  });

  it("infers boolean kinds from attribute values", () => {
    const diagnostics = validate(
      [
        {
          name: "app",
          enums: [],
          entities: [
            {
              name: "t",
              fields: [
                {
                  name: "id",
                  type: "serial",
                  attributes: [{ name: "pk", params: [] }],
                },
                {
                  name: "active",
                  type: "boolean",
                  attributes: [{ name: "equals", params: ["true"] }],
                },
              ],
            },
          ],
        },
      ] as never
    );

    expect(
      diagnostics.some(
        (diagnostic) => diagnostic.code === "VALIDATE.INVALID_VALIDATION_PARAM"
      )
    ).toBe(false);
  });

  it("infers null kinds from attribute values", () => {
    const diagnostics = validate(
      manualAst([{ name: "in", params: ["a", "null"] }]) as never
    );

    expect(diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "VALIDATE.INVALID_VALIDATION_PARAM"
    );
  });

  it("falls back to string kinds for other values", () => {
    const diagnostics = validate(
      manualAst([{ name: "contains", params: ["a"] }]) as never
    );

    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "VALIDATE.INVALID_VALIDATION_PARAM" &&
          diagnostic.message.includes("must be a quoted string")
      )
    ).toBe(false);
  });
});

describe("hand-built ASTs with optional sections omitted", () => {
  it("treats a namespace without views as empty when nothing else is defined", () => {
    const diagnostics = validate([
      { name: "app", enums: [], entities: [] },
    ] as never);

    expect(diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "VALIDATE.EMPTY_NAMESPACE"
    );
  });

  it("accepts a view whose attributes are omitted", () => {
    const diagnostics = validate([
      {
        name: "app",
        enums: [],
        entities: [],
        views: [{ name: "active_users", sql: "SELECT 1", fields: [] }],
      },
    ] as never);

    expect(diagnostics.map((diagnostic) => diagnostic.code)).not.toContain(
      "VALIDATE.VIEW_WITHOUT_BODY"
    );
  });

  it("accepts an enum whose members are omitted", () => {
    const diagnostics = validate([
      {
        name: "app",
        enums: [{ name: "status", values: ["active", "inactive"] }],
        entities: [],
      },
    ] as never);

    expect(diagnostics.map((diagnostic) => diagnostic.code)).not.toContain(
      "VALIDATE.DUPLICATE_ENUM_VALUE"
    );
  });

  it("reports duplicate physical values on members without locations", () => {
    const diagnostics = validate([
      {
        name: "app",
        enums: [
          {
            name: "status",
            values: ["active", "inactive"],
            members: [
              { name: "active", map: "A", attributes: [] },
              { name: "inactive", map: "A", attributes: [] },
            ],
          },
        ],
        entities: [],
      },
    ] as never);

    expect(diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "VALIDATE.DUPLICATE_ENUM_VALUE"
    );
  });

  it("reports composite fields with attributes but no location", () => {
    const diagnostics = validate([
      {
        name: "app",
        enums: [],
        entities: [],
        types: [
          {
            kind: "composite",
            name: "address",
            fields: [
              {
                name: "city",
                type: "text",
                attributes: [{ name: "pk", params: [] }],
              },
            ],
          },
        ],
      },
    ] as never);

    expect(diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "VALIDATE.INVALID_COMPOSITE_ATTRIBUTE"
    );
  });
});
