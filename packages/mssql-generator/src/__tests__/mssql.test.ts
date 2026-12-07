import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MSSQLDialect, MSSQLGenerator } from "../index";

const schema = `namespace app:
  entity users @note('Application users'):
    id: serial @pk
    email: varchar(255)! @unique @index @note('Login email')
    active: boolean! @default(true)
    status: status
    created_at: timestamp! @default(now())
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id, onDelete: cascade)

  enum status:
    draft
    published
`;

describe("MSSQL generator", () => {
  const { ast, errors } = new YetiParser(schema).parse();
  const sql = new MSSQLGenerator().generateSQL(ast);

  it("parses without errors", () => {
    expect(errors).toEqual([]);
  });

  it("uses bracket quoting and SQL Server types", () => {
    expect(sql).toContain(
      "IF SCHEMA_ID(N'app') IS NULL EXEC(N'CREATE SCHEMA [app]');"
    );
    expect(sql).toContain("CREATE TABLE [app].[users]");
    expect(sql).toContain("[id] INT IDENTITY(1,1) PRIMARY KEY");
    expect(sql).toContain("[email] NVARCHAR(255) UNIQUE NOT NULL");
    expect(sql).toContain("[active] BIT DEFAULT 1 NOT NULL");
    expect(sql).toContain(
      "[created_at] DATETIME2 DEFAULT GETDATE() NOT NULL"
    );
  });

  it("emits enums as NVARCHAR + CHECK", () => {
    expect(sql).toContain(
      "[status] NVARCHAR(255) CHECK ([status] IN ('draft', 'published'))"
    );
  });

  it("emits indexes and foreign keys", () => {
    expect(sql).toContain(
      "CREATE INDEX [users_email_idx] ON [app].[users] ([email]);"
    );
    expect(sql).toContain(
      "ALTER TABLE [app].[posts] ADD CONSTRAINT [user_id] " +
        "FOREIGN KEY ([user_id]) REFERENCES [app].[users] ([id]) " +
        "ON DELETE CASCADE;"
    );
  });

  it("emits extended-property comments", () => {
    expect(sql).toContain("EXEC sp_addextendedproperty");
    expect(sql).toContain("@value = N'Application users'");
    expect(sql).toContain("@value = N'Login email'");
  });

  it("honors typed default params", () => {
    const dialect = new MSSQLDialect();

    expect(dialect.generateDefaultConstraint("true", "string")).toBe(
      "DEFAULT 'true'"
    );
    expect(dialect.generateDefaultConstraint("true", "boolean")).toBe(
      "DEFAULT 1"
    );
    expect(dialect.generateDefaultConstraint("uuid()", "expression")).toBe(
      "DEFAULT NEWID()"
    );
  });

  it("rejects arrays", () => {
    const arrayAst = new YetiParser(
      `namespace app:\n  entity t:\n    tags: text[]`
    ).parse().ast;

    expect(() => new MSSQLGenerator().generateSQL(arrayAst)).toThrow(
      /Arrays are not supported/
    );
  });
});
