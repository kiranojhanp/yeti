import { describe, it, expect } from "vitest";
import {
  CompletionItemTag,
  DiagnosticSeverity,
} from "vscode-languageserver/node";
import { YetiParser } from "@yeti-org/parse";
import { getCompletions } from "../completion";
import { toLspDiagnostics } from "../diagnostics";
import {
  collectSymbols,
  findSymbolAt,
  findSymbolByName,
  toLspRange,
  wordAt,
} from "../symbols";

const schema = `namespace app:
  enum status:
    active
    inactive
  entity users:
    id: serial @pk
    status: status
`;

describe("symbols", () => {
  it("collects namespace, enum, entity, and field symbols", () => {
    const { ast } = new YetiParser(schema).parse();
    const symbols = collectSymbols(ast);

    expect(symbols.map((symbol) => symbol.name)).toEqual(
      expect.arrayContaining([
        "app",
        "status",
        "active",
        "inactive",
        "users",
        "id",
      ])
    );
    expect(findSymbolByName(symbols, "users")?.kind).toBe("entity");
    expect(findSymbolByName(symbols, "status")?.kind).toBe("enum");
  });

  it("finds the innermost symbol at a position", () => {
    const { ast } = new YetiParser(schema).parse();
    const symbols = collectSymbols(ast);

    expect(findSymbolAt(symbols, 1, 3)?.kind).toBe("namespace");
    expect(findSymbolAt(symbols, 6, 5)?.kind).toBe("field");
    expect(findSymbolAt(symbols, 6, 5)?.name).toBe("id");
  });

  it("finds words around an offset", () => {
    const text = "  id: serial @pk";

    expect(wordAt(text, 3)).toEqual({
      word: "id",
      start: 2,
      end: 4,
    });
    expect(wordAt(text, 1)).toBeNull();
  });

  it("converts 1-based locations to LSP ranges", () => {
    const { ast } = new YetiParser(schema).parse();
    const users = ast[0]?.entities[0];

    expect(toLspRange(users!.loc!)).toEqual({
      start: { line: 4, character: 2 },
      end: expect.objectContaining({ line: 6 }),
    });
  });
});

describe("incomplete code", () => {
  it("ignores incomplete refs when collecting symbols", () => {
    const { ast } = new YetiParser("namespace app:\n  ref x:\n").parse();

    expect(() => collectSymbols(ast)).not.toThrow();
    expect(collectSymbols(ast).some((symbol) => symbol.kind === "ref")).toBe(
      false
    );
  });
});

describe("diagnostics", () => {
  it("maps parser errors to LSP diagnostics", () => {
    const { errors } = new YetiParser(
      "namespace app:\n  entity t:\n    x: ;;;"
    ).parse();
    const diagnostics = toLspDiagnostics(errors);

    expect(diagnostics[0]?.severity).toBe(DiagnosticSeverity.Error);
    expect(diagnostics[0]?.source).toBe("yeti");
    expect(diagnostics[0]?.range.start.line).toBe(2);
  });

  it("clamps missing parser locations", () => {
    const diagnostics = toLspDiagnostics([
      {
        message: "syntax error",
        severity: "error",
        code: "PARSE.SYNTAX_ERROR",
        loc: {
          startLine: null as unknown as number,
          startColumn: null as unknown as number,
          endLine: null as unknown as number,
          endColumn: null as unknown as number,
        },
      },
    ]);

    expect(diagnostics[0]?.range).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 0 },
    });
  });
});

describe("completion", () => {
  it("suggests enum types and attributes in type position", () => {
    const source = `namespace app:
  enum status:
    active
  entity users:
    id: serial @pk
    status: `;
    const labels = getCompletions(source, 5, 12).map((item) => item.label);

    expect(labels).toContain("status");
    expect(labels).toContain("@pk");
    expect(labels).toContain("varchar");
    expect(labels).toContain("ref");
  });

  it("suggests attributes after @", () => {
    const source = `namespace app:
  entity users:
    id: serial @`;
    const labels = getCompletions(source, 2, 16).map((item) => item.label);

    expect(labels).toContain("pk");
    expect(labels).toContain("unique");
    expect(labels).toContain("renamed_from");
    expect(labels).toContain("db.VarChar");
    expect(labels).toContain("on_create");
    expect(labels).toContain("email");
    expect(labels).toContain("relation");
  });

  it("marks inline @fk completions deprecated", () => {
    const items = getCompletions("@", 0, 1);

    expect(items.find((item) => item.label === "fk")?.tags).toContain(
      CompletionItemTag.Deprecated
    );
    expect(
      items.find((item) => item.label === "relation")?.tags
    ).toBeUndefined();
  });

  it("suggests FK targets after >", () => {
    const source = `namespace app:
  entity users:
    id: serial @pk
  entity posts:
    user_id: integer @fk(> `;
    const labels = getCompletions(source, 4, 27).map((item) => item.label);

    expect(labels).toContain("users.id");
    expect(labels).toContain("app.users.id");
  });
});

describe("doc comments", () => {
  it("includes doc comments in symbols", () => {
    const source = `/// App.
namespace app:
  /// Users.
  entity users:
    /// Email.
    email: varchar

  /// Roles.
  enum role:
    /// Admin.
    admin
`;
    const { ast, errors } = new YetiParser(source).parse();
    expect(errors).toEqual([]);

    const symbols = collectSymbols(ast);

    expect(symbols.find((symbol) => symbol.name === "users")?.docComment).toBe(
      "Users."
    );
    expect(symbols.find((symbol) => symbol.name === "email")?.docComment).toBe(
      "Email."
    );
    expect(symbols.find((symbol) => symbol.name === "role")?.docComment).toBe(
      "Roles."
    );
    expect(symbols.find((symbol) => symbol.name === "admin")?.docComment).toBe(
      "Admin."
    );
  });
});
