import { describe, expect, it } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { generateZod } from "../index";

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
