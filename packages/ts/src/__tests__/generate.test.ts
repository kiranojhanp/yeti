import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { generateTypes, generateZod } from "../index";

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

const schema = `
namespace app:
  entity users @note('Application users'):
    id: serial @pk
    username: varchar @note('Login name')
    email: varchar!
    status: status
    tags: text[]
    metadata: json
    created_at: timestamp! @default(now())

  enum status:
    active
    inactive
`;

describe("TypeScript generation", () => {
  it("generates interfaces, enums, nullability, arrays, and notes", () => {
    const output = generateTypes(ast(schema));

    expect(output).toContain('export type Status = "active" | "inactive";');
    expect(output).toContain("/** Application users */");
    expect(output).toContain("export interface Users {");
    expect(output).toContain("/** Login name */");
    expect(output).toContain("id: number;");
    expect(output).toContain("username: string | null;");
    expect(output).toContain("email: string;");
    expect(output).toContain("status: Status | null;");
    expect(output).toContain("tags: string[] | null;");
    expect(output).toContain("metadata: unknown;");
    expect(output).toContain("created_at: string;");
  });

  it("marks composite primary-key fields as not null", () => {
    const output = generateTypes(
      ast(`
namespace app:
  entity bookings @primary_key(id, country):
    id: integer
    country: varchar
    note: text
`)
    );

    expect(output).toContain("id: number;");
    expect(output).toContain("country: string;");
    expect(output).toContain("note: string | null;");
  });

  it("prefixes type names when multiple namespaces are present", () => {
    const output = generateTypes(
      ast(`
namespace app:
  entity users:
    id: serial @pk
namespace auth:
  entity users:
    id: serial @pk
`)
    );

    expect(output).toContain("export interface AppUsers {");
    expect(output).toContain("export interface AuthUsers {");
  });

  it("uses logical names even when @map is present", () => {
    const output = generateTypes(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    email: varchar @map('email_address')
`)
    );

    expect(output).toContain("email: string | null;");
    expect(output).not.toContain("email_address");
  });
});

describe("Zod generation", () => {
  it("generates schemas and inferred types", () => {
    const output = generateZod(ast(schema));

    expect(output).toContain('import { z } from "zod";');
    expect(output).toContain(
      'export const Status = z.enum(["active", "inactive"]);'
    );
    expect(output).toContain("const UsersBase = z.object({");
    expect(output).toContain("export const Users = UsersBase;");
    expect(output).toContain("id: z.number().int(),");
    expect(output).toContain("username: z.string().nullable(),");
    expect(output).toContain("email: z.string(),");
    expect(output).toContain("status: Status.nullable(),");
    expect(output).toContain("tags: z.array(z.string()).nullable(),");
    expect(output).toContain("metadata: z.unknown().nullable(),");
    expect(output).toContain("created_at: z.string(),");
    expect(output).toContain("export type Users = z.infer<typeof Users>;");
  });

  it("uses namespace-prefixed enum references", () => {
    const output = generateZod(
      ast(`
namespace app:
  entity users:
    id: serial @pk
    status: status
  enum status:
    active
namespace auth:
  entity sessions:
    id: serial @pk
`)
    );

    expect(output).toContain('export const AppStatus = z.enum(["active"]);');
    expect(output).toContain("status: AppStatus.nullable(),");
  });
});

describe("doc comments", () => {
  const schema = `/// Application schema.
namespace app:
  /// Application users.
  /// One row per person.
  entity users:
    /// Login email.
    email: varchar!

  /// Access roles.
  enum role:
    admin
`;

  it("emits JSDoc in TypeScript output", () => {
    const output = generateTypes(ast(schema));

    expect(output).toContain("/** Access roles. */");
    expect(output).toContain(
      "/**\n * Application users.\n * One row per person.\n */"
    );
    expect(output).toContain("  /** Login email. */");
  });

  it("emits JSDoc in Zod output", () => {
    const output = generateZod(ast(schema));

    expect(output).toContain("/** Access roles. */");
    expect(output).toContain(
      "/**\n * Application users.\n * One row per person.\n */"
    );
    expect(output).toContain("  /** Login email. */");
  });
});

describe("lifecycle metadata", () => {
  const schema = `namespace app:
  entity users:
    id: serial @pk
    updated_at: timestamp! @updated_at
    token: uuid! @on_create(uuid())
    seen_at: timestamp @on_update(now())
    slug: text! @default(cuid())
`;

  it("emits lifecycle JSDoc for TypeScript", () => {
    const output = generateTypes(ast(schema));

    expect(output).toContain("/** Application-managed update timestamp. */");
    expect(output).toContain("/** Set by the application on create. */");
    expect(output).toContain("/** Set by the application on update. */");
    expect(output).toContain("/** Generated by the application. */");
  });

  it("emits lifecycle JSDoc for Zod", () => {
    const output = generateZod(ast(schema));

    expect(output).toContain("/** Application-managed update timestamp. */");
    expect(output).toContain("/** Set by the application on create. */");
    expect(output).toContain("/** Set by the application on update. */");
    expect(output).toContain("/** Generated by the application. */");
  });
});

describe("Zod validation attributes", () => {
  const schema = `namespace app:
  entity users:
    id: serial @pk
    email: text! @email
    name: text! @length(2, 10)
    code: text! @regex('^[a-z]+$')
    age: integer! @gte(0) @lte(120)
    handle: text! @startsWith('@') @trim @lower
    site: text @url('bad url')
    token: uuid! @uuid
    tags: text[] @length(1, 5)
`;

  it("chains Zod validators before nullable", () => {
    const output = generateZod(ast(schema));

    expect(output).toContain("email: z.string().email(),");
    expect(output).toContain("name: z.string().min(2).max(10),");
    expect(output).toContain('code: z.string().regex(new RegExp("^[a-z]+$")),');
    expect(output).toContain("age: z.number().int().gte(0).lte(120),");
    expect(output).toContain(
      'handle: z.string().startsWith("@").trim().toLowerCase(),'
    );
    expect(output).toContain(
      'site: z.string().url({ message: "bad url" }).nullable(),'
    );
    expect(output).toContain("token: z.string().uuid(),");
    expect(output).toContain(
      "tags: z.array(z.string()).min(1).max(5).nullable(),"
    );
  });
});

describe("partials", () => {
  const partialSchema = `
namespace app:
  partial timestamps:
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updatedAt

  entity users:
    id: serial @pk
    email: varchar(255)! @unique
    ~timestamps
`;

  it("expands partial fields into TypeScript", () => {
    const output = generateTypes(ast(partialSchema));

    expect(output).toContain("created_at: string;");
    expect(output).toContain("updated_at: string;");
  });

  it("expands partial fields into Zod", () => {
    const output = generateZod(ast(partialSchema));

    expect(output).toContain("created_at: z.string(),");
    expect(output).toContain("updated_at: z.string(),");
  });
});

describe("type aliases and composite types", () => {
  const typeSchema = `
namespace app:
  type email = varchar(255)
  type email_list = email[]

  type address:
    street: text!
    city: text!
    postal_code: varchar(16)

  entity users:
    id: serial @pk
    email: email!
    backup: email_list
    home: address
`;

  it("emits named alias and composite types", () => {
    const output = generateTypes(ast(typeSchema));

    expect(output).toContain("export type Email = string;");
    expect(output).toContain("export type EmailList = Email[];");
    expect(output).toContain("export interface Address {");
    expect(output).toContain("street: string;");
    expect(output).toContain("postal_code: string | null;");
    expect(output).toContain("email: Email;");
    expect(output).toContain("backup: EmailList | null;");
    expect(output).toContain("home: Address | null;");
  });

  it("emits named alias and composite Zod schemas", () => {
    const output = generateZod(ast(typeSchema));

    expect(output).toContain("export const Email = z.string();");
    expect(output).toContain("export const EmailList = z.array(Email);");
    expect(output).toContain("export const Address = z.object({");
    expect(output).toContain("export type Address = z.infer<typeof Address>;");
    expect(output).toContain("email: Email,");
    expect(output).toContain("backup: EmailList.nullable(),");
    expect(output).toContain("home: Address.nullable(),");
  });
});

describe("views", () => {
  const viewSchema = `
namespace app:
  view active_users:
    sql('SELECT id, email FROM app.users WHERE active')
    id: integer!
    email: text!
`;

  it("generates readonly TypeScript view types", () => {
    const output = generateTypes(ast(viewSchema));

    expect(output).toContain("export interface ActiveUsers {");
    expect(output).toContain("readonly id: number;");
    expect(output).toContain("readonly email: string;");
  });

  it("generates readonly Zod view schemas", () => {
    const output = generateZod(ast(viewSchema));

    expect(output).toContain("export const ActiveUsers = z.object({");
    expect(output).toContain("id: z.number().int(),");
    expect(output).toContain("}).readonly();");
  });
});

describe("relation fields", () => {
  const relationSchema = `
namespace app:
  entity users:
    id: serial @pk
    posts: posts[]

  entity posts:
    id: serial @pk
    author_id: integer!
    author: users
`;

  it("emits optional relation properties in TypeScript", () => {
    const output = generateTypes(ast(relationSchema));

    expect(output).toContain("author?: Users;");
    expect(output).toContain("posts?: Posts[];");
    expect(output).not.toContain("author: unknown");
  });

  it("omits relation fields from Zod by default", () => {
    const output = generateZod(ast(relationSchema));

    expect(output).not.toContain("author:");
    expect(output).not.toContain("posts:");
  });

  it("emits lazy relation fields in Zod when requested", () => {
    const output = generateZod(ast(relationSchema), { relations: true });

    expect(output).toContain("author: z.lazy(() => Users).optional(),");
    expect(output).toContain("posts: z.lazy(() => z.array(Posts)).optional(),");
  });
});

describe("legacy output snapshots", () => {
  const legacySchema = `
namespace app:
  entity users:
    id: serial @pk
    posts: posts[]

  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id)
    author: users
    tags: tags[]

  entity tags:
    id: serial @pk
    posts: posts[]
`;

  it("keeps legacy TypeScript output stable", () => {
    expect(generateTypes(ast(legacySchema))).toMatchSnapshot();
  });

  it("keeps legacy Zod output stable", () => {
    expect(
      generateZod(ast(legacySchema), { relations: true })
    ).toMatchSnapshot();
  });
});

describe("extended validation attributes", () => {
  const schema = `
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
    expires: date @future
    start: date @beforeDate('2030-01-01')
    handle: text @slug
    host: text @hostname
    ip: text @ipv4
    ip6: text @ipv6
    b64: text @base64
    hexValue: text @hex
    version: text @semver
    lowerCode: text @lowercase
    upperCode: text @uppercase
    jsonText: text @json
    password: text @equalsField('confirm')
    confirm: text
    eq_value: integer @compareField('count', '=')
    neq_value: integer @compareField('count', '<>')
    finish: date @afterField('birthday')
    role: text @requiredIf('status', 'active')
    phone: text @exactlyOneOf('phone', 'email')
    email: text
`;

  it("generates new field validators", () => {
    const output = generateZod(ast(schema));

    expect(output).toContain(
      "age: z.number().int().min(0).max(120).nullable(),"
    );
    expect(output).toContain(
      "score: z.number().int().min(1).max(10).nullable(),"
    );
    expect(output).toContain(
      "count: z.number().int().positive().int().multipleOf(2).nullable(),"
    );
    expect(output).toContain(
      'status: z.string().refine((value) => ["a", "b"].includes(value)).nullable(),'
    );
    expect(output).toContain(".refine((value) => value.trim().length > 0)");
    expect(output).toContain('.refine((value) => value === "X")');
    expect(output).toContain(
      "tags: z.array(z.string()).min(1).max(5).min(1).nullable(),"
    );
    expect(output).toContain(
      ".refine((value) => new Date(value) < new Date())"
    );
    expect(output).toContain(
      '.refine((value) => new Date(value) < new Date("2030-01-01"))'
    );
    expect(output).toContain(
      ".refine((value) => new Date(value) > new Date())"
    );
    expect(output).toContain(
      ".refine((value) => value === value.toLowerCase())"
    );
  });

  it("generates cross-field refinements", () => {
    const output = generateZod(ast(schema));

    expect(output).toContain(
      "export const Users = UsersBase.superRefine((data, ctx) => {"
    );
    expect(output).toContain("if (!(data.password === data.confirm))");
    expect(output).toContain("if (!(data.eq_value === data.count))");
    expect(output).toContain("if (!(data.neq_value !== data.count))");
    expect(output).toContain("if (!(data.finish > data.birthday))");
    expect(output).toContain(
      'if (!(!(data.status === "active") || data.role != null))'
    );
    expect(output).toContain(
      "if (!([data.phone, data.email].filter((value) => value != null).length === 1))"
    );
  });
});
