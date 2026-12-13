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

describe("symbols for the remaining declaration kinds", () => {
  const source = `namespace app:
  type email = varchar(255)
  type address:
    street: text!
  view active_users:
    sql('SELECT 1')
    id: integer!
  view legacy @map('legacy_view'):
    id: integer!
  partial audit:
    created_at: timestamp
  entity users:
    id: serial @pk
  entity posts:
    id: serial @pk
    author_id: integer!
  ref PostAuthor: posts.author_id > users.id
  ref users.id - posts.author_id
`;

  it("collects types, views, partials, refs, and their fields", () => {
    const { ast, errors } = new YetiParser(source).parse();
    expect(errors).toEqual([]);

    const symbols = collectSymbols(ast);
    const type = symbols.find(
      (symbol) => symbol.kind === "type" && symbol.name === "email"
    );
    const composite = symbols.find(
      (symbol) => symbol.kind === "type" && symbol.name === "address"
    );
    const view = symbols.find(
      (symbol) => symbol.kind === "view" && symbol.name === "active_users"
    );
    const legacyView = symbols.find(
      (symbol) => symbol.kind === "view" && symbol.name === "legacy"
    );
    const partial = symbols.find((symbol) => symbol.kind === "partial");
    const refs = symbols.filter((symbol) => symbol.kind === "ref");

    expect(type?.detail).toBe("varchar");
    expect(composite?.detail).toBeUndefined();
    expect(
      symbols.find((symbol) => symbol.name === "street")?.entity
    ).toBe("address");
    expect(view?.detail).toBe("sql view");
    expect(legacyView?.detail).toBe("existing view");
    expect(
      symbols.find(
        (symbol) => symbol.name === "id" && symbol.entity === "active_users"
      )
    ).toBeDefined();
    expect(partial?.name).toBe("audit");
    expect(
      symbols.find((symbol) => symbol.name === "created_at")?.entity
    ).toBe("audit");
    expect(refs.map((symbol) => symbol.name)).toEqual(
      expect.arrayContaining(["PostAuthor", "users_posts"])
    );
    expect(refs[0]?.detail).toContain("posts.author_id > users.id");
  });

  it("filters symbols by namespace and entity before falling back to a global match", () => {
    const { ast } = new YetiParser(source).parse();
    const symbols = collectSymbols(ast);

    expect(findSymbolByName(symbols, "users", "other")?.kind).toBe("entity");
    expect(findSymbolByName(symbols, "id", "app", "active_users")?.entity).toBe(
      "active_users"
    );
    expect(findSymbolByName(symbols, "missing")).toBeUndefined();
  });

  it("handles positions outside a symbol's range", () => {
    const { ast } = new YetiParser(source).parse();
    const symbols = collectSymbols(ast);
    const namespace = symbols.find((symbol) => symbol.kind === "namespace")!;

    expect(findSymbolAt(symbols, 1, 1)?.kind).toBe("namespace");
    expect(findSymbolAt(symbols, 100, 1)).toBeUndefined();
    expect(
      findSymbolAt([namespace], namespace.loc!.startLine - 1, 1)
    ).toBeUndefined();
    expect(
      findSymbolAt([namespace], namespace.loc!.endLine + 1, 1)
    ).toBeUndefined();
    expect(
      findSymbolAt([namespace], namespace.loc!.startLine, 0)
    ).toBeUndefined();
    expect(
      findSymbolAt([namespace], namespace.loc!.endLine, 9999)
    ).toBeUndefined();
  });

  it("returns no word for offsets on whitespace", () => {
    expect(wordAt("namespace app:\n  entity users:", 15)).toBeNull();
    expect(wordAt("", 0)).toBeNull();
    expect(wordAt("id", -1)).toBeNull();
  });
});

describe("completion details", () => {
  const source = `namespace app:
  type email = varchar(255)
  type address:
    street: text!
  view active_users:
    sql('SELECT 1')
    id: integer!
  partial audit:
    created_at: timestamp
  entity users:
    id: serial @pk
`;

  it("completes partials after ~", () => {
    const items = getCompletions(
      `namespace app:\n  partial audit:\n    created_at: timestamp\n  entity users:\n    id: serial @pk\n    ~`,
      5,
      5
    );

    expect(items.find((item) => item.label === "audit")?.detail).toBe("Partial");
  });

  it("completes declared types, views, and partials", () => {
    const labels = getCompletions(source, 12, 2).map((item) => item.label);

    expect(labels).toEqual(
      expect.arrayContaining([
        "email",
        "address",
        "street",
        "active_users",
        "audit",
        "created_at",
      ])
    );
  });

  it("uses a pre-parsed AST when supplied", () => {
    const { ast } = new YetiParser(source).parse();
    const labels = getCompletions(source, 12, 2, ast).map(
      (item) => item.label
    );

    expect(labels).toContain("active_users");
  });

  it("replaces the word under the cursor", () => {
    const items = getCompletions(
      "namespace app:\n  entity users:\n    id: serial",
      1,
      4
    );

    const range = items[0]?.textEdit;
    expect(range && "range" in range ? range.range : undefined).toEqual({
      start: { line: 1, character: 2 },
      end: { line: 1, character: 8 },
    });
  });

  it("tolerates a cursor past the end of the document", () => {
    expect(() => getCompletions("namespace app:", 10, 0)).not.toThrow();
  });
});

describe("diagnostic details", () => {
  it("maps warnings and diagnostics without locations", () => {
    const [warning, located] = toLspDiagnostics([
      {
        message: "heads up",
        severity: "warning",
        code: "VALIDATE.WARNING",
      },
      {
        message: "still here",
        severity: "error",
        code: "VALIDATE.ERROR",
        loc: {
          startLine: 2,
          startColumn: 3,
          endLine: 2,
          endColumn: 7,
        },
      },
    ]);

    expect(warning?.severity).toBe(DiagnosticSeverity.Warning);
    expect(warning?.range).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 1 },
    });
    expect(located?.range).toEqual({
      start: { line: 1, character: 2 },
      end: { line: 1, character: 6 },
    });
  });
});
