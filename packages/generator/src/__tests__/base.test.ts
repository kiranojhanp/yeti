import { describe, it, expect } from "vitest";
import { BaseSQLGenerator } from "../base";
import type {
  SQLDialect,
  TemplateProvider,
  FKParams,
  CompositeFKParams,
  IndexColumn,
  IndexOptions,
} from "../types";
import type { Attribute, Entity, Field, Namespace } from "@yeti-org/parse";

// --- Test dialect ---------------------------------------------------------

const quote = (identifier: string) => `"${identifier}"`;

const DEFAULT_TYPE_MAP = new Map<string, string>([
  ["integer", "INTEGER"],
  ["int", "INTEGER"],
  ["varchar", "VARCHAR(255)"],
  ["text", "TEXT"],
  ["bigint", "BIGINT"],
  ["smallint", "SMALLINT"],
  ["boolean", "BOOLEAN"],
  ["timestamp", "TIMESTAMP"],
  ["decimal", "DECIMAL"],
  ["enum", "VARCHAR(64)"],
  ["bigserial", "BIGSERIAL"],
  ["smallserial", "SMALLSERIAL"],
]);

const DEFAULT_NATIVE_TYPE_MAP = new Map<string, string>([
  ["jsonb", "JSONB"],
  ["decimal", "DECIMAL"],
]);

function makeDialect(overrides: Partial<SQLDialect> = {}): SQLDialect {
  return {
    name: "test",
    typeMap: new Map(DEFAULT_TYPE_MAP),
    nativeTypeMap: new Map(DEFAULT_NATIVE_TYPE_MAP),
    quoteIdentifier: quote,
    serialType: "SERIAL",
    supportsArrays: true,
    generateConstraint(attr: Attribute, fieldType: string): string | null {
      const name = attr.name.toLowerCase();
      if (name === "pk") return "PRIMARY KEY";
      if (name === "unique") return "UNIQUE";
      if (name === "tag") return `TAG(${fieldType})`;
      if (name === "default") {
        const value = attr.params[0] ?? "";
        if (value.trim().toLowerCase() === "autoincrement()") return null;
        return `DEFAULT ${value}`;
      }
      return null;
    },
    ...overrides,
  };
}

// --- Test templates -------------------------------------------------------

function indexTemplate(
  namespace: string,
  table: string,
  columns: IndexColumn[],
  options: IndexOptions = {}
): string {
  const kind = options.fulltext ? "FULLTEXT " : "";
  const name = options.name ? ` ${options.name}` : "";
  const rendered = columns
    .map((column) => {
      const sort = column.sort ?? options.sort;
      return `${column.sql}${sort ? ` ${sort.toUpperCase()}` : ""}`;
    })
    .join(", ");
  const where = options.where ? ` WHERE ${options.where}` : "";
  const extras: string[] = [];
  if (options.type) extras.push(`type=${options.type}`);
  if (options.length !== undefined) extras.push(`length=${options.length}`);
  if (options.clustered !== undefined) extras.push(`clustered=${options.clustered}`);
  if (options.language) extras.push(`language=${options.language}`);
  const suffix = extras.length > 0 ? ` /* ${extras.join(" ")} */` : "";
  return `CREATE ${kind}INDEX${name} ON ${namespace}.${table} (${rendered})${where};${suffix}`;
}

function foreignKeyTemplate(params: FKParams): string {
  const parts = [
    `ALTER TABLE ${params.namespace}.${params.tableName}`,
    `ADD CONSTRAINT ${params.constraintName}`,
    `FOREIGN KEY (${params.fieldName})`,
    `REFERENCES ${params.targetNamespace}.${params.targetTable} (${params.targetColumn})`,
  ];
  if (params.onDelete) parts.push(`ON DELETE ${params.onDelete}`);
  if (params.onUpdate) parts.push(`ON UPDATE ${params.onUpdate}`);
  return `${parts.join(" ")};`;
}

function compositeForeignKeyTemplate(params: CompositeFKParams): string {
  const parts = [
    `ALTER TABLE ${params.namespace}.${params.tableName}`,
    `ADD CONSTRAINT ${params.constraintName}`,
    `FOREIGN KEY (${params.columns.join(", ")})`,
    `REFERENCES ${params.targetNamespace}.${params.targetTable} (${params.targetColumns.join(", ")})`,
  ];
  if (params.onDelete) parts.push(`ON DELETE ${params.onDelete}`);
  if (params.onUpdate) parts.push(`ON UPDATE ${params.onUpdate}`);
  return `${parts.join(" ")};`;
}

const defaultTemplates: TemplateProvider = {
  schema: (namespace) => `CREATE SCHEMA ${namespace};`,
  enum: (namespace, name, values) =>
    `CREATE TYPE ${namespace}.${name} AS ENUM (${values});`,
  compositeType: (namespace, name, fields) =>
    `CREATE TYPE ${namespace}.${name} AS (\n  ${fields}\n);`,
  view: (namespace, name, sql) => `CREATE VIEW ${namespace}.${name} AS ${sql};`,
  table: (namespace, name, columns) =>
    `CREATE TABLE ${namespace}.${name} (\n  ${columns}\n);`,
  compositeForeignKey: compositeForeignKeyTemplate,
  index: indexTemplate,
  uniqueIndex: (namespace, table, field) =>
    `CREATE UNIQUE INDEX ${table}_${field}_unique ON ${namespace}.${table} (${field});`,
  foreignKey: foreignKeyTemplate,
};

function makeTemplates(
  overrides: Partial<TemplateProvider> = {}
): TemplateProvider {
  return { ...defaultTemplates, ...overrides };
}

const templatesWithoutOptionals: TemplateProvider = {
  schema: defaultTemplates.schema,
  enum: defaultTemplates.enum,
  table: defaultTemplates.table,
  index: defaultTemplates.index,
  uniqueIndex: defaultTemplates.uniqueIndex,
  foreignKey: defaultTemplates.foreignKey,
};

// --- Generators -----------------------------------------------------------

interface Capabilities {
  enums?: boolean;
  comments?: boolean;
  compositeTypes?: boolean;
  views?: boolean;
  expressionIndexes?: boolean;
  fullTextIndexes?: boolean;
}

class DefaultGenerator extends BaseSQLGenerator {
  constructor(
    dialect: SQLDialect = makeDialect(),
    templates: TemplateProvider = defaultTemplates
  ) {
    super(dialect, templates);
  }

  protected supportsEnums(): boolean {
    return true;
  }
}

class CapabilityGenerator extends BaseSQLGenerator {
  constructor(
    private readonly capabilities: Capabilities,
    dialect: SQLDialect = makeDialect(),
    templates: TemplateProvider = defaultTemplates
  ) {
    super(dialect, templates);
  }

  protected supportsEnums(): boolean {
    return this.capabilities.enums ?? true;
  }

  protected supportsComments(): boolean {
    return this.capabilities.comments ?? false;
  }

  protected supportsCompositeTypes(): boolean {
    return this.capabilities.compositeTypes ?? false;
  }

  protected supportsViews(): boolean {
    return this.capabilities.views ?? true;
  }

  protected supportsExpressionIndexes(): boolean {
    return this.capabilities.expressionIndexes ?? false;
  }

  protected supportsFullTextIndexes(): boolean {
    return this.capabilities.fullTextIndexes ?? false;
  }
}

// --- AST helpers ----------------------------------------------------------

function attr(name: string, params: string[] = []): Attribute {
  return { name, params };
}

function field(
  name: string,
  type: string,
  attributes: Attribute[] = [],
  extra: Partial<Field> = {}
): Field {
  return { name, type, attributes, ...extra };
}

function entity(
  name: string,
  fields: Field[],
  attributes: Attribute[] = [],
  extra: Partial<Entity> = {}
): Entity {
  return { name, fields, attributes, ...extra };
}

function namespace(
  name: string,
  entities: Entity[],
  extra: Partial<Namespace> = {}
): Namespace {
  return { name, entities, enums: [], ...extra };
}

function enumDef(name: string, values: string[], members?: Namespace["enums"][number]["members"]) {
  return { name, values, members };
}

class ExposedGenerator extends DefaultGenerator {
  parseReference(reference: string) {
    return this.parseForeignKeyReference(reference);
  }
}

const usersTable = () =>
  entity("users", [
    field("id", "serial", [attr("pk")]),
    field("email", "varchar", [attr("unique")]),
  ]);

// --- Tests ----------------------------------------------------------------

describe("namespace structure", () => {
  it("emits the schema, table, and blank-line layout", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [usersTable()]),
    ]);

    expect(sql).toBe(
      [
        'CREATE SCHEMA "public";',
        "",
        'CREATE TABLE "public"."users" (',
        '  "id" SERIAL PRIMARY KEY,',
        '  "email" VARCHAR(255) UNIQUE',
        ");",
        "",
      ].join("\n")
    );
  });

  it("emits every namespace in order", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("auth", [entity("users", [field("id", "serial", [attr("pk")])])]),
      namespace("app", [entity("posts", [field("id", "serial", [attr("pk")])])]),
    ]);

    expect(sql.indexOf('CREATE SCHEMA "auth";')).toBeLessThan(
      sql.indexOf('CREATE SCHEMA "app";')
    );
    expect(sql).toContain('CREATE TABLE "auth"."users"');
    expect(sql).toContain('CREATE TABLE "app"."posts"');
  });

  it("is deterministic across repeated calls", () => {
    const generator = new DefaultGenerator();
    const ast = [namespace("public", [usersTable()])];

    expect(generator.generateSQL(ast)).toBe(generator.generateSQL(ast));
  });

  it("supports an entity with no columns", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [entity("empty", [])]),
    ]);

    expect(sql).toContain('CREATE TABLE "public"."empty" (\n  \n);');
  });
});

describe("enums", () => {
  it("creates enum types using physical values and escapes quotes", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [], {
        enums: [
          {
            name: "status",
            values: ["active", "inactive"],
            members: [
              { name: "active", attributes: [] },
              { name: "inactive", map: "disabled", attributes: [] },
              { name: "quote", map: "it's", attributes: [] },
            ],
          },
        ],
      }),
    ]);

    expect(sql).toContain(
      'CREATE TYPE "public"."status" AS ENUM (\'active\', \'disabled\', \'it\'\'s\');'
    );
  });

  it("uses the physical enum name in a column and matches the type case-insensitively", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace(
        "public",
        [entity("users", [field("status", "STATUS")])],
        { enums: [enumDef("status", ["active"])] }
      ),
    ]);

    expect(sql).toContain('"status" "public"."status"');
  });

  it("skips enum creation when the dialect does not support enums", () => {
    const sql = new CapabilityGenerator({ enums: false }).generateSQL([
      namespace("public", [], { enums: [enumDef("status", ["active"])] }),
    ]);

    expect(sql).not.toContain("CREATE TYPE");
  });

  it("throws for an enum with no values", () => {
    expect(() =>
      new DefaultGenerator().generateSQL([
        namespace("public", [], { enums: [enumDef("status", [])] }),
      ])
    ).toThrow('Enum "status" must define at least one value');
  });

  it("falls back to the dialect enum type when enums are unsupported", () => {
    const sql = new CapabilityGenerator({ enums: false }).generateSQL([
      namespace(
        "public",
        [entity("users", [field("status", "status")])],
        { enums: [enumDef("status", ["active"])] }
      ),
    ]);

    expect(sql).toContain('"status" VARCHAR(64)');
  });

  it("falls back to VARCHAR(255) when no enum type is mapped", () => {
    const typeMap = new Map(DEFAULT_TYPE_MAP);
    typeMap.delete("enum");
    const dialect = makeDialect({ typeMap });
    const sql = new CapabilityGenerator({ enums: false }, dialect).generateSQL([
      namespace(
        "public",
        [entity("users", [field("status", "status")])],
        { enums: [enumDef("status", ["active"])] }
      ),
    ]);

    expect(sql).toContain('"status" VARCHAR(255)');
  });
});

describe("composite types", () => {
  const composite = {
    kind: "composite" as const,
    name: "address",
    fields: [
      field("street", "varchar", [attr("map", ["street_name"])]),
      field("zip", "integer"),
    ],
  };

  it("creates a composite type with quoted, mapped fields", () => {
    const sql = new CapabilityGenerator({ compositeTypes: true }).generateSQL([
      namespace("public", [], { types: [composite] }),
    ]);

    expect(sql).toContain(
      'CREATE TYPE "public"."address" AS (\n  "street_name" VARCHAR(255),\n  "zip" INTEGER\n);'
    );
  });

  it("references a composite type from a column", () => {
    const sql = new CapabilityGenerator({ compositeTypes: true }).generateSQL([
      namespace("public", [entity("users", [field("home", "address")])], {
        types: [composite],
      }),
    ]);

    expect(sql).toContain('"home" "public"."address"');
  });

  it("throws when the dialect does not support composite types", () => {
    expect(() =>
      new CapabilityGenerator({ compositeTypes: false }).generateSQL([
        namespace("public", [], { types: [composite] }),
      ])
    ).toThrow('Composite types are not supported by test');
  });

  it("throws with the default capability set when composite types are present", () => {
    expect(() =>
      new DefaultGenerator().generateSQL([
        namespace("public", [], { types: [composite] }),
      ])
    ).toThrow('Composite types are not supported by test');
  });

  it("throws when the template provider has no composite hook", () => {
    expect(() =>
      new CapabilityGenerator(
        { compositeTypes: true },
        makeDialect(),
        templatesWithoutOptionals
      ).generateSQL([namespace("public", [], { types: [composite] })])
    ).toThrow('Composite types are not supported by test');
  });

  it("throws for a composite type with no fields", () => {
    expect(() =>
      new CapabilityGenerator({ compositeTypes: true }).generateSQL([
        namespace("public", [], {
          types: [{ kind: "composite", name: "empty", fields: [] }],
        }),
      ])
    ).toThrow('Composite type "empty" must define at least one field');
  });
});

describe("views", () => {
  const view = (sql?: string, attributes: Attribute[] = []) => ({
    name: "active_users",
    sql,
    fields: [field("id", "integer")],
    attributes,
  });

  it("creates a view with a mapped name and trimmed SQL", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [], {
        views: [view("  SELECT * FROM users  ", [attr("map", ["active_accounts"])])],
      }),
    ]);

    expect(sql).toContain(
      'CREATE VIEW "public"."active_accounts" AS SELECT * FROM users;'
    );
  });

  it("creates a view using its logical name when no map is present", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [], { views: [view("SELECT 1")] }),
    ]);

    expect(sql).toContain('CREATE VIEW "public"."active_users" AS SELECT 1;');
  });

  it("skips a view that has no SQL", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [], { views: [view()] }),
    ]);

    expect(sql).not.toContain("CREATE VIEW");
  });

  it("skips views when the dialect does not support them", () => {
    const sql = new CapabilityGenerator({ views: false }).generateSQL([
      namespace("public", [], { views: [view("SELECT 1")] }),
    ]);

    expect(sql).not.toContain("CREATE VIEW");
  });

  it("skips views when the template provider has no view hook", () => {
    const sql = new DefaultGenerator(makeDialect(), templatesWithoutOptionals).generateSQL([
      namespace("public", [], { views: [view("SELECT 1")] }),
    ]);

    expect(sql).not.toContain("CREATE VIEW");
  });
});

describe("comments", () => {
  it("emits table and column comments from notes and doc comments and escapes quotes", () => {
    const sql = new CapabilityGenerator({ comments: true }).generateSQL([
      namespace("public", [
        entity(
          "users",
          [
            field("id", "integer", [], { docComment: "Primary key" }),
            field("email", "varchar", [attr("note", ["Owner's email"])], {
              docComment: "ignored",
            }),
          ],
          [attr("note", ["User's table"])],
          { docComment: "ignored" }
        ),
      ]),
    ]);

    expect(sql).toContain('COMMENT ON TABLE "public"."users" IS \'User\'\'s table\';');
    expect(sql).toContain(
      'COMMENT ON COLUMN "public"."users"."id" IS \'Primary key\';'
    );
    expect(sql).toContain(
      'COMMENT ON COLUMN "public"."users"."email" IS \'Owner\'\'s email\';'
    );
  });

  it("uses doc comments when no note attribute is present", () => {
    const sql = new CapabilityGenerator({ comments: true }).generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer")], [], { docComment: "Users" }),
      ]),
    ]);

    expect(sql).toContain('COMMENT ON TABLE "public"."users" IS \'Users\';');
  });

  it("skips relation fields and fields without notes", () => {
    const sql = new CapabilityGenerator({ comments: true }).generateSQL([
      namespace("public", [
        entity("User", [field("id", "integer")]),
        entity("posts", [
          field("id", "integer"),
          field("user", "User", [], { docComment: "relation" }),
        ]),
      ]),
    ]);

    expect(sql).not.toContain('COMMENT ON COLUMN "public"."posts"."user"');
    expect(sql).not.toContain('COMMENT ON COLUMN "public"."posts"."id"');
  });

  it("emits no comments when nothing has a note", () => {
    const sql = new CapabilityGenerator({ comments: true }).generateSQL([
      namespace("public", [entity("users", [field("id", "integer")])]),
    ]);

    expect(sql).not.toContain("COMMENT ON");
  });

  it("skips comments when the dialect does not support them", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer")], [], { docComment: "Users" }),
      ]),
    ]);

    expect(sql).not.toContain("COMMENT ON");
  });
});

describe("column definitions", () => {
  function column(sql: string, name = "value"): string {
    const match = sql.match(new RegExp(`  "${name}" ([^\\n]*)`));
    return match ? match[1]! : "";
  }

  function render(fieldValue: Field, dialect = makeDialect()): string {
    const sql = new DefaultGenerator(dialect).generateSQL([
      namespace("public", [entity("things", [fieldValue])]),
    ]);
    return column(sql, fieldValue.name);
  }

  it("maps known types and uppercases unknown ones", () => {
    expect(render(field("a", "integer"))).toBe("INTEGER");
    expect(render(field("a", "geometry"))).toBe("GEOMETRY");
    expect(render(field("a", "serial"))).toBe("SERIAL");
  });

  it("replaces the default parameter list with explicit type arguments", () => {
    expect(render(field("a", "varchar", [], { typeArgs: ["100"] }))).toBe(
      "VARCHAR(100)"
    );
    expect(render(field("a", "decimal", [], { typeArgs: ["10", "2"] }))).toBe(
      "DECIMAL(10, 2)"
    );
  });

  it("resolves native dialect types with and without arguments", () => {
    expect(render(field("a", "text", [attr("db.jsonb")]))).toBe("JSONB");
    expect(render(field("a", "text", [attr("db.decimal", ["10", "2"])]))).toBe(
      "DECIMAL(10, 2)"
    );
  });

  it("ignores an unknown native type attribute", () => {
    expect(render(field("a", "varchar", [attr("db.money", ["10"])]))).toBe(
      "VARCHAR(255)"
    );
  });

  it("resolves bigint and smallint autoincrement columns", () => {
    expect(
      render(field("a", "bigint", [attr("default", ["autoincrement()"]), attr("tag")]))
    ).toBe("BIGSERIAL TAG(serial)");
    expect(
      render(
        field("a", "smallint", [attr("default", ["autoincrement()"]), attr("tag")])
      )
    ).toBe("SMALLSERIAL TAG(serial)");
  });

  it("falls back to serialType when no big/small serial type is mapped", () => {
    const typeMap = new Map(DEFAULT_TYPE_MAP);
    typeMap.delete("bigserial");
    typeMap.delete("smallserial");
    const dialect = makeDialect({ typeMap, serialType: "SEQUENCE" });

    expect(
      render(
        field("a", "bigint", [attr("default", ["autoincrement()"]), attr("tag")]),
        dialect
      )
    ).toBe("SEQUENCE TAG(serial)");
    expect(
      render(
        field("a", "smallint", [attr("default", ["autoincrement()"]), attr("tag")]),
        dialect
      )
    ).toBe("SEQUENCE TAG(serial)");
  });

  it.each(["integer", "int", "serial"])(
    "maps %s autoincrement to the serial type",
    (type) => {
      expect(
        render(field("a", type, [attr("default", ["autoincrement()"]), attr("tag")]))
      ).toBe("SERIAL TAG(serial)");
    }
  );

  it("does not convert other autoincrement types to a serial type", () => {
    const typeMap = new Map(DEFAULT_TYPE_MAP);
    typeMap.set("uuid", "UUID");
    const dialect = makeDialect({ typeMap });

    expect(
      render(
        field("a", "uuid", [attr("default", ["autoincrement()"]), attr("tag")]),
        dialect
      )
    ).toBe("UUID TAG(serial)");
  });

  it("handles default attributes with and without a value", () => {
    expect(render(field("a", "timestamp", [attr("default", ["now()"])]))).toBe(
      "TIMESTAMP DEFAULT now()"
    );
    expect(render(field("a", "timestamp", [attr("default")]))).toBe(
      "TIMESTAMP DEFAULT "
    );
  });

  it("appends array markers for scalar and native types", () => {
    expect(render(field("a", "integer", [], { isArray: true }))).toBe("INTEGER[]");
    expect(
      render(field("a", "text", [attr("db.jsonb")], { isArray: true }))
    ).toBe("JSONB[]");
  });

  it("rejects native arrays when the dialect does not support them", () => {
    expect(() =>
      render(
        field("a", "text", [attr("db.jsonb")], { isArray: true }),
        makeDialect({ supportsArrays: false })
      )
    ).toThrow("Arrays are not supported by test");
  });

  it("rejects arrays when the dialect does not support them", () => {
    expect(() =>
      render(field("a", "integer", [], { isArray: true }), makeDialect({ supportsArrays: false }))
    ).toThrow("Arrays are not supported by test");
  });

  it("rejects autoincrement arrays", () => {
    expect(() =>
      render(
        field("a", "integer", [attr("default", ["autoincrement()"])], {
          isArray: true,
        })
      )
    ).toThrow("Arrays are not supported by test");
  });

  it("adds NOT NULL for not_null fields only", () => {
    expect(render(field("a", "integer", [], { nullability: "not_null" }))).toBe(
      "INTEGER NOT NULL"
    );
    expect(render(field("a", "integer", [], { nullability: "nullable" }))).toBe(
      "INTEGER"
    );
  });

  it("skips null constraints and keeps attribute order before NOT NULL", () => {
    expect(
      render(
        field("a", "integer", [attr("unique"), attr("ignored"), attr("pk")], {
          nullability: "not_null",
        })
      )
    ).toBe("INTEGER UNIQUE PRIMARY KEY NOT NULL");
  });

  it("quotes physical table and column names from map attributes", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity(
          "users",
          [field("id", "integer", [attr("map", ["user_id"])])],
          [attr("map", ["accounts"])]
        ),
      ]),
    ]);

    expect(sql).toContain('CREATE TABLE "public"."accounts"');
    expect(sql).toContain('"user_id" INTEGER');
  });

  it("ignores map attributes without a parameter", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer", [attr("map")])], [attr("map")]),
      ]),
    ]);

    expect(sql).toContain('CREATE TABLE "public"."users"');
    expect(sql).toContain('"id" INTEGER');
  });
});

describe("entity constraints", () => {
  function definitions(sql: string): string[] {
    return sql
      .split("\n")
      .filter((line) => line.startsWith("  ") && !line.startsWith("  \""));
  }

  it("emits named primary keys, unique constraints, and checks", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity(
          "users",
          [
            field("id", "integer"),
            field("email", "varchar", [attr("map", ["email_address"])]),
          ],
          [
            attr("primary_key", ["id"]),
            attr("unique", ["email", "map: users_email_key"]),
            attr("check", ["age > 0"]),
            attr("check", ["name IS NOT NULL", "name: name_check"]),
          ]
        ),
      ]),
    ]);

    expect(sql).toContain('PRIMARY KEY ("id")');
    expect(sql).toContain('CONSTRAINT "users_email_key" UNIQUE ("email_address")');
    expect(sql).toContain("CHECK (age > 0)");
    expect(sql).toContain('CONSTRAINT "name_check" CHECK (name IS NOT NULL)');
  });

  it("ignores constraints with no columns or expression", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer")], [
          attr("primary_key"),
          attr("unique"),
          attr("check"),
          attr("index", ["id"]),
        ]),
      ]),
    ]);

    expect(sql).not.toContain("PRIMARY KEY (");
    expect(sql).not.toContain("UNIQUE (");
    expect(sql).not.toContain("CHECK (");
  });

  it("reads constraints from body attributes", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer")], [], {
          bodyAttributes: [attr("primary_key", ["id"])],
        }),
      ]),
    ]);

    expect(sql).toContain('PRIMARY KEY ("id")');
  });

  it("emits field-level checks with a derived name and named overrides", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [
          field("age", "integer", [
            attr("check", ["age >= 0"]),
            attr("check", ["age < 200", "map: age_max"]),
            attr("check", ["age <> 10", "name: age_ten"]),
            attr("check"),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain('CONSTRAINT "users_age_check" CHECK (age >= 0)');
    expect(sql).toContain('CONSTRAINT "age_max" CHECK (age < 200)');
    expect(sql).toContain('CONSTRAINT "age_ten" CHECK (age <> 10)');
  });

  it("emits validation checks from field attributes", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("age", "integer", [attr("min", ["18"])])]),
      ]),
    ]);

    expect(sql).toContain(
      'CONSTRAINT "users_age_min_check" CHECK ("age" >= 18)'
    );
  });

  it("keeps an unknown column name when resolving a constraint column", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer")], [attr("primary_key", ["ghost"])]),
      ]),
    ]);

    expect(sql).toContain('PRIMARY KEY ("ghost")');
  });

  it("resolves physical column names inside primary keys and unique constraints", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity(
          "users",
          [field("email", "varchar", [attr("map", ["email_address"])])],
          [attr("primary_key", ["email"])]
        ),
      ]),
    ]);

    expect(sql).toContain('PRIMARY KEY ("email_address")');
  });
});

describe("indexes", () => {
  it("emits a field index with physical names, sort, type, length, where, and language", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [
          field("email", "varchar", [
            attr("map", ["email_address"]),
            attr("index", [
              "map: users_email_idx",
              "type: btree",
              "sort: desc",
              "length: 10",
              "clustered: true",
              "where: deleted_at IS NULL",
              "language: english",
            ]),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain(
      'CREATE INDEX users_email_idx ON "public"."users" ("email_address" DESC) WHERE deleted_at IS NULL; /* type=btree length=10 clustered=true language=english */'
    );
  });

  it("emits a composite entity index with expressions and per-column sort", () => {
    const sql = new CapabilityGenerator({ expressionIndexes: true }).generateSQL([
      namespace("public", [
        entity(
          "users",
          [
            field("email", "varchar", [attr("map", ["email_address"])]),
            field("created_at", "timestamp"),
            field("name", "varchar"),
          ],
          [
            attr("index", [
              "email",
              "created_at: desc",
              "lower(email)",
              "map: users_lookup",
              "where: deleted_at IS NULL",
            ]),
          ]
        ),
      ]),
    ]);

    expect(sql).toContain(
      'CREATE INDEX users_lookup ON "public"."users" ("email_address", "created_at" DESC, lower(email)) WHERE deleted_at IS NULL;'
    );
  });

  it("supports the expression option form", () => {
    const sql = new CapabilityGenerator({ expressionIndexes: true }).generateSQL([
      namespace("public", [
        entity("users", [field("name", "varchar")], [
          attr("index", ["expression: COALESCE(name, '')"]),
        ]),
      ]),
    ]);

    expect(sql).toContain("(COALESCE(name, ''))");
    expect(sql).not.toContain('"COALESCE');
  });

  it("skips an index attribute with no columns", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer")], [attr("index", ["map: empty"])]),
      ]),
    ]);

    expect(sql).not.toContain("CREATE INDEX");
  });

  it("rejects full-text indexes when unsupported and permits them when supported", () => {
    const ast = [
      namespace("public", [
        entity("posts", [field("body", "text")], [
          attr("index", ["body", "fulltext: true"]),
        ]),
      ]),
    ];

    expect(() => new DefaultGenerator().generateSQL(ast)).toThrow(
      "Full-text indexes are not supported by test"
    );
    expect(
      new CapabilityGenerator({ fullTextIndexes: true }).generateSQL(ast)
    ).toContain('CREATE FULLTEXT INDEX ON "public"."posts" ("body");');
  });

  it("rejects expression indexes when unsupported and permits them when supported", () => {
    const ast = [
      namespace("public", [
        entity("users", [field("email", "varchar")], [
          attr("index", ["lower(email)"]),
        ]),
      ]),
    ];

    expect(() => new DefaultGenerator().generateSQL(ast)).toThrow(
      "Expression indexes are not supported by test"
    );
    expect(
      new CapabilityGenerator({ expressionIndexes: true }).generateSQL(ast)
    ).toContain("(lower(email))");
  });

  it("never emits a separate index for a unique field", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("email", "varchar", [attr("unique")])]),
      ]),
    ]);

    expect(sql).toContain('"email" VARCHAR(255) UNIQUE');
    expect(sql).not.toContain("CREATE UNIQUE INDEX");
  });
});

describe("foreign keys", () => {
  const users = () =>
    entity("users", [field("id", "serial", [attr("pk")])]);

  it("emits a field foreign key with a derived constraint name", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        users(),
        entity("posts", [field("user_id", "integer", [attr("fk", ["> users.id"])])]),
      ]),
    ]);

    expect(sql).toContain(
      'ALTER TABLE "public"."posts" ADD CONSTRAINT "user_id" FOREIGN KEY ("user_id") REFERENCES "public"."users" ("id");'
    );
  });

  it("shares relation metadata analysis across several foreign keys", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        users(),
        entity("posts", [
          field("user_id", "integer", [attr("fk", ["> users.id"])]),
          field("editor_id", "integer", [attr("fk", ["> users.id"])]),
        ]),
      ]),
    ]);

    expect(sql).toContain('ADD CONSTRAINT "user_id"');
    expect(sql).toContain('ADD CONSTRAINT "editor_id"');
  });

  it("uses map/name options and normalizes referential actions", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        users(),
        entity("posts", [
          field("user_id", "integer", [
            attr("fk", [
              "> users.id",
              "map: posts_user_fk",
              "ondelete: set null",
              "onupdate: no action",
            ]),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain(
      'ADD CONSTRAINT "posts_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;'
    );
  });

  it("uses the name option when map is absent", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        users(),
        entity("posts", [
          field("user_id", "integer", [
            attr("fk", ["> users.id", "name: posts_user_fk"]),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain('ADD CONSTRAINT "posts_user_fk"');
  });

  it("resolves physical table and column names on both ends", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity(
          "users",
          [field("id", "integer", [attr("map", ["user_pk"])])],
          [attr("map", ["accounts"])]
        ),
        entity("posts", [
          field("author", "integer", [
            attr("map", ["author_id"]),
            attr("fk", ["> users.id"]),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain(
      'ALTER TABLE "public"."posts" ADD CONSTRAINT "author_id" FOREIGN KEY ("author_id") REFERENCES "public"."accounts" ("user_pk");'
    );
  });

  it("supports three-part references", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("auth", [entity("users", [field("id", "integer")])]),
      namespace("public", [
        entity("posts", [field("user_id", "integer", [attr("fk", ["> auth.users.id"])])]),
      ]),
    ]);

    expect(sql).toContain(
      'REFERENCES "auth"."users" ("id")'
    );
  });

  it("resolves an unqualified reference to a unique entity in another namespace", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("posts", [field("user_id", "integer", [attr("fk", ["> users.id"])])]),
      ]),
      namespace("auth", [entity("users", [field("id", "integer")])]),
    ]);

    expect(sql).toContain('REFERENCES "auth"."users" ("id")');
  });

  it("keeps an ambiguous unqualified reference in the current namespace", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("posts", [field("user_id", "integer", [attr("fk", ["> users.id"])])]),
      ]),
      namespace("one", [entity("users", [field("id", "integer")])]),
      namespace("two", [entity("users", [field("id", "integer")])]),
    ]);

    expect(sql).toContain('REFERENCES "public"."users" ("id")');
  });

  it("falls back to raw identifiers when the target entity is unknown", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("posts", [field("user_id", "integer", [attr("fk", ["> missing.id"])])]),
      ]),
    ]);

    expect(sql).toContain('REFERENCES "public"."missing" ("id")');
  });

  it("falls back to a raw target column when the target field is unknown", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        users(),
        entity("posts", [
          field("user_id", "integer", [attr("fk", ["> users.unknown_column"])]),
        ]),
      ]),
    ]);

    expect(sql).toContain('REFERENCES "public"."users" ("unknown_column")');
  });

  it("prefers relation metadata over attribute options", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("User", [field("id", "integer", [attr("pk")])]),
        entity("posts", [
          field("id", "integer", [attr("pk")]),
          field("user_id", "integer", [attr("fk", ["> User.id"])]),
          field("user", "User", [
            attr("relation", [
              "from: user_id",
              "map: relation_fk",
              "onDelete: cascade",
              "onUpdate: set default",
            ]),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain(
      'ADD CONSTRAINT "relation_fk" FOREIGN KEY ("user_id") REFERENCES "public"."User" ("id") ON DELETE CASCADE ON UPDATE SET DEFAULT;'
    );
    expect(sql).toContain('CREATE TABLE "public"."posts" (\n  "id" INTEGER PRIMARY KEY,\n  "user_id" INTEGER\n);');
  });

  it("supports relation name metadata as the constraint name", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("User", [field("id", "integer")]),
        entity("posts", [
          field("user_id", "integer", [attr("fk", ["> User.id"])]),
          field("user", "User", [attr("relation", ["from: user_id"]), attr("map", ["rel_name"])]),
        ]),
      ]),
    ]);

    expect(sql).toContain('ADD CONSTRAINT "rel_name"');
  });

  it("skips foreign keys with empty params", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("posts", [field("user_id", "integer", [attr("fk")])]),
      ]),
    ]);

    expect(sql).not.toContain("FOREIGN KEY");
  });

  it("rejects a foreign key without a reference parameter", () => {
    expect(() =>
      new DefaultGenerator().generateSQL([
        namespace("public", [
          entity("posts", [field("user_id", "integer", [attr("fk", ["users.id"])])]),
        ]),
      ])
    ).toThrow(
      'Foreign key on "posts.user_id" is missing a reference (expected @fk(> table.column))'
    );
  });

  it("rejects an invalid foreign key reference", () => {
    expect(() =>
      new DefaultGenerator().generateSQL([
        namespace("public", [
          entity("posts", [field("user_id", "integer", [attr("fk", ["> users"])])]),
        ]),
      ])
    ).toThrow('Invalid foreign key reference "> users" on "posts.user_id"');
  });

  it("reports an invalid reference without a context suffix", () => {
    expect(() => new ExposedGenerator().parseReference("> not a reference")).toThrow(
      'Invalid foreign key reference "> not a reference". Expected "> table.column" or "> schema.table.column".'
    );
  });

  it("ignores malformed options while parsing the rest", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        users(),
        entity("posts", [
          field("user_id", "integer", [
            attr("fk", ["> users.id", "not-an-option", "onDelete : cascade"]),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain("ON DELETE CASCADE");
  });
});

describe("composite foreign keys", () => {
  it("emits a composite foreign key with a derived name", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("shipments", [field("x", "integer"), field("y", "integer")]),
        entity(
          "orders",
          [field("a", "integer"), field("b", "integer")],
          [attr("fk", ["(a, b)", "> shipments.(x, y)"])]
        ),
      ]),
    ]);

    expect(sql).toContain(
      'ALTER TABLE "public"."orders" ADD CONSTRAINT "orders_a_b_fkey" FOREIGN KEY ("a", "b") REFERENCES "public"."shipments" ("x", "y");'
    );
  });

  it("uses physical names, an explicit name, and referential actions", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("shipments", [
          field("x", "integer", [attr("map", ["target_x"])]),
          field("y", "integer"),
        ]),
        entity(
          "orders",
          [
            field("a", "integer", [attr("map", ["source_a"])]),
            field("b", "integer"),
          ],
          [
            attr("fk", [
              "(a, b)",
              "> shipments.(x, y)",
              "map: orders_shipments_fk",
              "onDelete: cascade",
              "onUpdate: restrict",
            ]),
          ]
        ),
      ]),
    ]);

    expect(sql).toContain(
      'ALTER TABLE "public"."orders" ADD CONSTRAINT "orders_shipments_fk" FOREIGN KEY ("source_a", "b") REFERENCES "public"."shipments" ("target_x", "y") ON DELETE CASCADE ON UPDATE RESTRICT;'
    );
  });

  it("falls back to raw identifiers when the target entity is unknown", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity(
          "orders",
          [field("a", "integer"), field("b", "integer")],
          [attr("fk", ["(a, b)", "> missing.(x, y)"])]
        ),
      ]),
    ]);

    expect(sql).toContain(
      'REFERENCES "public"."missing" ("x", "y")'
    );
  });

  it("honors an explicit target namespace and a local column with no field", () => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("auth", [
        entity("shipments", [field("x", "integer"), field("y", "integer")]),
      ]),
      namespace("public", [
        entity("orders", [field("b", "integer")], [
          attr("fk", ["> auth.shipments.(x, y)", "(missing, b)"]),
        ]),
      ]),
    ]);

    expect(sql).toContain(
      'ALTER TABLE "public"."orders" ADD CONSTRAINT "orders_missing_b_fkey" FOREIGN KEY ("missing", "b") REFERENCES "auth"."shipments" ("x", "y");'
    );
  });

  it("throws when the template provider has no composite foreign key hook", () => {
    expect(() =>
      new DefaultGenerator(makeDialect(), templatesWithoutOptionals).generateSQL([
        namespace("public", [
          entity("shipments", [field("x", "integer"), field("y", "integer")]),
          entity(
            "orders",
            [field("a", "integer"), field("b", "integer")],
            [attr("fk", ["(a, b)", "> shipments.(x, y)"])]
          ),
        ]),
      ])
    ).toThrow("Composite foreign keys are not supported by test");
  });
});

describe("referential actions", () => {
  it.each([
    ["cascade", "CASCADE"],
    ["restrict", "RESTRICT"],
    ["set null", "SET NULL"],
    ["set_default", "SET DEFAULT"],
    ["NO   ACTION", "NO ACTION"],
  ])("normalizes %s", (value, expected) => {
    const sql = new DefaultGenerator().generateSQL([
      namespace("public", [
        entity("users", [field("id", "integer")]),
        entity("posts", [
          field("user_id", "integer", [
            attr("fk", ["> users.id", `ondelete: ${value}`]),
          ]),
        ]),
      ]),
    ]);

    expect(sql).toContain(`ON DELETE ${expected}`);
  });

  it("rejects an unknown referential action", () => {
    expect(() =>
      new DefaultGenerator().generateSQL([
        namespace("public", [
          entity("users", [field("id", "integer")]),
          entity("posts", [
            field("user_id", "integer", [
              attr("fk", ["> users.id", "ondelete: explode"]),
            ]),
          ]),
        ]),
      ])
    ).toThrow('Invalid onDelete value "explode"');
  });

  it("rejects an unknown update action", () => {
    expect(() =>
      new DefaultGenerator().generateSQL([
        namespace("public", [
          entity("users", [field("id", "integer")]),
          entity("posts", [
            field("user_id", "integer", [
              attr("fk", ["> users.id", "onupdate: explode"]),
            ]),
          ]),
        ]),
      ])
    ).toThrow('Invalid onUpdate value "explode"');
  });
});
