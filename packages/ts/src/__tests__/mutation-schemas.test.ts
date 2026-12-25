import { describe, expect, it } from "vitest";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { YetiParser } from "@yeti-org/parse";
import { generateZod } from "../index";

async function loadGenerated(source: string) {
  const packageDir = fileURLToPath(new URL("../../", import.meta.url));
  const file = join(
    packageDir,
    `.generated-mutation-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`
  );
  const js = generateZod(ast(source))
    .split("\n")
    .filter((line) => !line.startsWith("export type "))
    .join("\n");
  writeFileSync(file, js);
  try {
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(file, { force: true });
  }
}

function ast(source: string) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

function schemaLine(output: string, name: string): string {
  const line = output
    .split("\n")
    .find((candidate) => candidate.startsWith(`export const ${name} =`));
  expect(line, `line for ${name}`).toBeDefined();
  return line!;
}

const todosSchema = `namespace app:
  entity todos:
    id: uuid @pk @default(dbgenerated(gen_random_uuid()))
    owner_id: uuid!
    title: varchar(280)!
    note: text
    status: todo_status! @default('pending')
    position: integer! @default(0)
    created_at: timestamp! @default(now())
    updated_at: timestamp! @updated_at @on_update(now())
  enum todo_status:
    pending
    done
`;

describe("Zod mutation schemas", () => {
  it("derives insert and update schemas from a shared base object", () => {
    const output = generateZod(ast(todosSchema));

    expect(output).toContain("const TodosBase = z.object({");
    expect(output).toContain("export const Todos = TodosBase;");
    expect(output).toContain("export type Todos = z.infer<typeof Todos>;");
    expect(
      schemaLine(output, "TodosInsertSchema")
    ).toBe(
      "export const TodosInsertSchema = TodosBase.omit({ id: true, created_at: true, updated_at: true }).partial({ note: true, status: true, position: true }).strict();"
    );
    expect(output).toContain(
      "export type TodosInsert = z.infer<typeof TodosInsertSchema>;"
    );
    expect(
      schemaLine(output, "TodosUpdateSchema")
    ).toBe(
      "export const TodosUpdateSchema = TodosBase.omit({ id: true, created_at: true, updated_at: true }).partial().strict();"
    );
    expect(output).toContain(
      "export type TodosUpdate = z.infer<typeof TodosUpdateSchema>;"
    );
    expect(output).not.toContain("superRefine");
  });

  it("keeps non-generated primary keys required on insert and omits them on update", () => {
    const output = generateZod(
      ast(`namespace app:
  entity users:
    id: uuid @pk
    email: text!
`)
    );

    expect(schemaLine(output, "UsersInsertSchema")).toBe(
      "export const UsersInsertSchema = UsersBase.strict();"
    );
    expect(schemaLine(output, "UsersUpdateSchema")).toBe(
      "export const UsersUpdateSchema = UsersBase.omit({ id: true }).partial().strict();"
    );
  });

  it("quotes unusual field names in masks", () => {
    const output = generateZod(
      ast(`namespace app:
  entity "user data":
    "user id": uuid @pk
    "user name": text
`)
    );

    expect(schemaLine(output, "UserDataInsertSchema")).toBe(
      'export const UserDataInsertSchema = UserDataBase.partial({ "user name": true }).strict();'
    );
    expect(schemaLine(output, "UserDataUpdateSchema")).toBe(
      'export const UserDataUpdateSchema = UserDataBase.omit({ "user id": true }).partial().strict();'
    );
  });

  const refSchema = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref posts.author_id > users.id [as: author, inverse: authored_posts]
`;

  it("omits relation properties from mutation schemas when relations are enabled", () => {
    const output = generateZod(ast(refSchema), { relations: true });

    expect(schemaLine(output, "UsersInsertSchema")).toBe(
      "export const UsersInsertSchema = UsersBase.omit({ id: true, authored_posts: true }).strict();"
    );
    expect(schemaLine(output, "UsersUpdateSchema")).toBe(
      "export const UsersUpdateSchema = UsersBase.omit({ id: true, authored_posts: true }).partial().strict();"
    );
    expect(schemaLine(output, "PostsInsertSchema")).toBe(
      "export const PostsInsertSchema = PostsBase.omit({ id: true, author: true }).strict();"
    );
    expect(schemaLine(output, "PostsUpdateSchema")).toBe(
      "export const PostsUpdateSchema = PostsBase.omit({ id: true, author: true }).partial().strict();"
    );
    expect(output).toContain("author: z.lazy(() => Users).optional(),");
    expect(output).toContain(
      "authored_posts: z.lazy(() => z.array(Posts)).optional(),"
    );
  });

  it("does not mention relation properties when relations are disabled", () => {
    const output = generateZod(ast(refSchema));

    expect(schemaLine(output, "UsersInsertSchema")).toBe(
      "export const UsersInsertSchema = UsersBase.omit({ id: true }).strict();"
    );
    expect(schemaLine(output, "UsersInsertSchema")).not.toContain(
      "authored_posts"
    );
    expect(schemaLine(output, "PostsInsertSchema")).not.toContain("author");
  });

  it("applies cross-field refinements to insert and update schemas", () => {
    const output = generateZod(
      ast(`namespace app:
  entity accounts:
    id: serial @pk
    password: text @equalsField('confirm')
    confirm: text
    role: text @requiredIf('status', 'active')
    status: text
`)
    );

    expect(
      schemaLine(output, "AccountsInsertSchema")
    ).toBe(
      'export const AccountsInsertSchema = AccountsBase.omit({ id: true }).partial({ password: true, confirm: true, role: true, status: true }).strict().superRefine((data, ctx) => {'
    );
    expect(output).toContain("if (!(data.password === data.confirm)) {");
    expect(output).toContain(
      'if (!(!(data.status === "active") || data.role != null)) {'
    );

    expect(
      schemaLine(output, "AccountsUpdateSchema")
    ).toBe(
      "export const AccountsUpdateSchema = AccountsBase.omit({ id: true }).partial().strict().superRefine((data, ctx) => {"
    );
    expect(output).toContain(
      "if (data.password !== undefined && data.confirm !== undefined && !(data.password === data.confirm)) {"
    );
    expect(output).toContain(
      'if (data.status !== undefined && data.role !== undefined && !(!(data.status === "active") || data.role != null)) {'
    );
  });

  it("guards comparison refinements when optional operands are omitted on insert", () => {
    const output = generateZod(
      ast(`namespace app:
  entity windows:
    id: serial @pk
    min: integer! @default(0) @compareField('max', '<=')
    max: integer! @default(10)
    starts_at: timestamp @afterField('ends_at')
    ends_at: timestamp
`)
    );
    const insertStart = output.indexOf("export const WindowsInsertSchema =");
    const insertEnd = output.indexOf("export type WindowsInsert =");
    const insertSection = output.slice(insertStart, insertEnd);

    expect(insertSection).toContain(
      "if (data.min !== undefined && data.max !== undefined && !(data.min <= data.max)) {"
    );
    expect(insertSection).toContain(
      "if (data.starts_at !== undefined && data.ends_at !== undefined && !(data.starts_at > data.ends_at)) {"
    );
  });

  it("skips refinements that reference fields absent from derived schemas", () => {
    const output = generateZod(
      ast(`namespace app:
  entity items:
    id: serial @pk
    code: text @equalsField('id')
    alias: text
`)
    );

    expect(output.match(/data\.code === data\.id/g)).toHaveLength(1);
  });
});

describe("generated mutation schemas at runtime", () => {
  it("parses inserts and updates with the expected defaults and omissions", async () => {
    const generated = await loadGenerated(todosSchema);

    expect(
      generated.TodosInsertSchema.parse({ owner_id: "u", title: "t" })
    ).toEqual({ owner_id: "u", title: "t" });
    expect(
      generated.TodosInsertSchema.parse({
        owner_id: "u",
        title: "t",
        status: "done",
        position: 2,
      })
    ).toEqual({
      owner_id: "u",
      title: "t",
      status: "done",
      position: 2,
    });
    expect(() =>
      generated.TodosInsertSchema.parse({ title: "t" })
    ).toThrow();
    expect(() =>
      generated.TodosInsertSchema.parse({ owner_id: "u" })
    ).toThrow();
    expect(() =>
      generated.TodosInsertSchema.parse({
        owner_id: "u",
        title: "t",
        id: "x",
      })
    ).toThrow();
    expect(() =>
      generated.TodosInsertSchema.parse({
        owner_id: "u",
        title: "t",
        extra: true,
      })
    ).toThrow();

    expect(generated.TodosUpdateSchema.parse({ title: "t2" })).toEqual({
      title: "t2",
    });
    expect(generated.TodosUpdateSchema.parse({ status: "done" })).toEqual({
      status: "done",
    });
    expect(generated.TodosUpdateSchema.parse({ note: null })).toEqual({
      note: null,
    });
    expect(() => generated.TodosUpdateSchema.parse({ id: "x" })).toThrow();
    expect(() =>
      generated.TodosUpdateSchema.parse({ extra: true })
    ).toThrow();
  });

  it("enforces cross-field refinements on insert and guards them on update", async () => {
    const generated = await loadGenerated(`namespace app:
  entity accounts:
    id: serial @pk
    password: text @equalsField('confirm')
    confirm: text
    role: text @requiredIf('status', 'active')
    status: text
`);

    expect(
      generated.AccountsInsertSchema.safeParse({
        password: "a",
        confirm: "a",
      }).success
    ).toBe(true);
    expect(
      generated.AccountsInsertSchema.safeParse({ password: "a" }).success
    ).toBe(false);
    expect(
      generated.AccountsInsertSchema.safeParse({
        password: "a",
        confirm: "b",
      }).success
    ).toBe(false);

    expect(
      generated.AccountsUpdateSchema.safeParse({ password: "a" }).success
    ).toBe(true);
    expect(
      generated.AccountsUpdateSchema.safeParse({
        password: "a",
        confirm: "b",
      }).success
    ).toBe(false);
    expect(
      generated.AccountsUpdateSchema.safeParse({
        password: "a",
        confirm: "a",
      }).success
    ).toBe(true);
  });

  it("accepts omitted optional comparison operands on insert", async () => {
    const generated = await loadGenerated(`namespace app:
  entity windows:
    id: serial @pk
    min: integer! @default(0) @compareField('max', '<=')
    max: integer! @default(10)
    starts_at: timestamp @afterField('ends_at')
    ends_at: timestamp
`);

    expect(generated.WindowsInsertSchema.parse({})).toEqual({});
    expect(
      generated.WindowsInsertSchema.parse({ min: 1, max: 3 })
    ).toEqual({ min: 1, max: 3 });
    expect(
      generated.WindowsInsertSchema.safeParse({ min: 5, max: 3 }).success
    ).toBe(false);
    expect(
      generated.WindowsInsertSchema.safeParse({
        starts_at: "2026-01-01",
        ends_at: "2026-01-02",
      }).success
    ).toBe(false);
  });

  it("supports quoted field names in generated code", async () => {
    const generated = await loadGenerated(`namespace app:
  entity "user data":
    "user id": uuid @pk
    "user name": text
`);

    expect(
      generated.UserDataInsertSchema.parse({
        "user id": "id-1",
        "user name": "Ada",
      })
    ).toEqual({ "user id": "id-1", "user name": "Ada" });
    expect(
      generated.UserDataUpdateSchema.parse({ "user name": "Grace" })
    ).toEqual({ "user name": "Grace" });
    expect(() =>
      generated.UserDataUpdateSchema.parse({ "user id": "x" })
    ).toThrow();
  });
});
