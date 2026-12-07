import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import { MySQLDialect, MySQLGenerator } from "../index";

const schema = `namespace app:
  entity users @note('Application users'):
    id: serial @pk
    email: varchar(255)! @unique @index @note('Login email')
    active: boolean! @default(true)
    status: status
  entity posts:
    id: serial @pk
    user_id: integer! @fk(> users.id, onDelete: cascade)

  enum status:
    draft
    published
`;

describe("MySQL generator", () => {
  const { ast, errors } = new YetiParser(schema).parse();
  const sql = new MySQLGenerator().generateSQL(ast);

  it("parses without errors", () => {
    expect(errors).toEqual([]);
  });

  it("uses backticks and MySQL types", () => {
    expect(sql).toContain("CREATE SCHEMA IF NOT EXISTS `app`;");
    expect(sql).toContain("CREATE TABLE `app`.`users`");
    expect(sql).toContain("`id` INT AUTO_INCREMENT PRIMARY KEY");
    expect(sql).toContain("`email` VARCHAR(255) UNIQUE NOT NULL");
    expect(sql).toContain("`active` TINYINT(1) DEFAULT 1 NOT NULL");
  });

  it("emits enums inline", () => {
    expect(sql).toContain(
      "`status` ENUM('draft', 'published')"
    );
  });

  it("emits indexes and foreign keys", () => {
    expect(sql).toContain(
      "CREATE INDEX `users_email_idx` ON `app`.`users` (`email`);"
    );
    expect(sql).toContain(
      "ALTER TABLE `app`.`posts` ADD CONSTRAINT `user_id` " +
        "FOREIGN KEY (`user_id`) REFERENCES `app`.`users` (`id`) " +
        "ON DELETE CASCADE;"
    );
  });

  it("emits table and column comments", () => {
    expect(sql).toContain("COMMENT = 'Application users'");
    expect(sql).toContain("COMMENT 'Login email'");
  });

  it("honors typed default params", () => {
    const dialect = new MySQLDialect();

    expect(dialect.generateDefaultConstraint("42", "string")).toBe(
      "DEFAULT '42'"
    );
    expect(dialect.generateDefaultConstraint("true", "boolean")).toBe(
      "DEFAULT 1"
    );
    expect(dialect.generateDefaultConstraint("uuid()", "expression")).toBe(
      "DEFAULT (uuid())"
    );
  });

  it("rejects arrays", () => {
    const arrayAst = new YetiParser(
      `namespace app:\n  entity t:\n    tags: text[]`
    ).parse().ast;

    expect(() => new MySQLGenerator().generateSQL(arrayAst)).toThrow(
      /Arrays are not supported/
    );
  });
});
