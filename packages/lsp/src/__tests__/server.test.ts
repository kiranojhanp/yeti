import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Connection } from "vscode-languageserver/node";
import {
  CompletionItemKind,
  SymbolKind,
  TextDocumentSyncKind,
} from "vscode-languageserver/node";
vi.mock("@yeti-org/project", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@yeti-org/project")>();
  return { ...actual, loadProject: vi.fn(actual.loadProject) };
});

import { loadProject } from "@yeti-org/project";
import { startServer } from "../server";

type Handler = (...args: any[]) => any;

interface FakeConnection {
  connection: Connection;
  handlers: Map<string, Handler>;
  diagnostics: { uri: string; diagnostics: unknown[] }[];
  errors: string[];
  consoleThrows: { value: boolean };
  sendThrows: { value: boolean };
}

function fakeConnection(): FakeConnection {
  const handlers = new Map<string, Handler>();
  const diagnostics: { uri: string; diagnostics: unknown[] }[] = [];
  const errors: string[] = [];
  const consoleThrows = { value: false };
  const sendThrows = { value: false };

  const register = (name: string) => (handler: Handler) => {
    handlers.set(name, handler);
    return { dispose() {} };
  };

  const connection = {
    onInitialize: register("initialize"),
    onDidOpenTextDocument: register("open"),
    onDidChangeTextDocument: register("change"),
    onDidCloseTextDocument: register("close"),
    onWillSaveTextDocument: register("willSave"),
    onWillSaveTextDocumentWaitUntil: register("willSaveWait"),
    onDidSaveTextDocument: register("save"),
    onDidChangeWatchedFiles: register("watched"),
    onDocumentFormatting: register("formatting"),
    onCompletion: register("completion"),
    onHover: register("hover"),
    onDefinition: register("definition"),
    onPrepareRename: register("prepareRename"),
    onRenameRequest: register("rename"),
    onDocumentSymbol: register("documentSymbol"),
    sendDiagnostics: (params: { uri: string; diagnostics: unknown[] }) => {
      if (sendThrows.value) throw new Error("send failed");
      diagnostics.push(params);
    },
    console: {
      error: (message: string) => {
        errors.push(message);
        if (consoleThrows.value) throw new Error("console failed");
      },
    },
    listen: () => {},
  } as unknown as Connection;

  return {
    connection,
    handlers,
    diagnostics,
    errors,
    consoleThrows,
    sendThrows,
  };
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), "yeti-lsp-server-"));
}

function positionOf(source: string, needle: string, delta = 0) {
  const index = source.indexOf(needle) + delta;
  const before = source.slice(0, index);
  const lines = before.split("\n");
  return {
    line: lines.length - 1,
    character: lines[lines.length - 1]!.length,
  };
}

const schema = `namespace app:
  /// Users table.
  entity users:
    /// Identifier.
    id: serial @pk
    nickname: varchar
    status: status
  enum status:
    active
    inactive
  partial audit:
    created_at: timestamp
  type email = varchar(255)
  type address:
    street: text!
  view active_users:
    sql('SELECT 1')
    id: integer!
  ref UserPosts: users.id < posts.id
`;

let fake: FakeConnection;

beforeEach(() => {
  fake = fakeConnection();
  startServer(fake.connection);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const uri = "untitled:test.yeti";

function open(text: string, documentUri = uri) {
  fake.handlers.get("open")!({
    textDocument: { uri: documentUri, languageId: "yeti", version: 1, text },
  });
}

function handler(name: string, params: unknown): any {
  return fake.handlers.get(name)!(params);
}

describe("server lifecycle", () => {
  it("advertises capabilities", () => {
    expect(handler("initialize", {})).toEqual({
      capabilities: {
        textDocumentSync: TextDocumentSyncKind.Incremental,
        documentFormattingProvider: true,
        completionProvider: { triggerCharacters: ["@", ".", ":", ">", "("] },
        hoverProvider: true,
        definitionProvider: true,
        renameProvider: { prepareProvider: true },
        documentSymbolProvider: true,
      },
    });
  });

  it("validates an open document and publishes diagnostics", () => {
    open(
      `namespace app:
  entity t:
    id: serial @pk
  entity t:
    id: serial @pk
`
    );

    expect(fake.diagnostics.at(-1)!.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "VALIDATE.DUPLICATE_ENTITY" }),
      ])
    );
  });

  it("clears diagnostics when a document closes", () => {
    open(`namespace app:\n  entity users:\n    id: serial @pk\n`);
    handler("close", { textDocument: { uri } });
    handler("close", { textDocument: { uri } });

    expect(fake.diagnostics.at(-1)).toEqual({ uri, diagnostics: [] });
  });

  it("closes a document after its validation timer has fired", () => {
    vi.useFakeTimers();
    open(`namespace app:\n  entity users:\n    id: serial @pk\n`);
    vi.advanceTimersByTime(150);
    handler("close", { textDocument: { uri } });

    expect(fake.diagnostics.at(-1)).toEqual({ uri, diagnostics: [] });
  });

  it("debounces changes, clearing any pending timer", () => {
    vi.useFakeTimers();
    open(`namespace app:\n  entity users:\n    id: serial @pk\n`);
    const before = fake.diagnostics.length;

    handler("change", {
      textDocument: { uri, version: 2 },
      contentChanges: [{ text: "namespace app:\n  entity users:\n    id: integer\n" }],
    });
    handler("change", {
      textDocument: { uri, version: 3 },
      contentChanges: [{ text: "namespace app:\n  entity users:\n    id: text\n" }],
    });
    vi.advanceTimersByTime(150);

    expect(fake.diagnostics.length).toBeGreaterThan(before);
    expect(fake.diagnostics.at(-1)!.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "VALIDATE.MISSING_PRIMARY_KEY" }),
      ])
    );
  });

  it("clears a pending validation on close", () => {
    vi.useFakeTimers();
    open(`namespace app:\n  entity users:\n    id: serial @pk\n`);
    handler("change", {
      textDocument: { uri, version: 2 },
      contentChanges: [{ text: "namespace app:\n  entity users:\n    id: text\n" }],
    });
    handler("close", { textDocument: { uri } });
    const before = fake.diagnostics.length;
    vi.advanceTimersByTime(150);

    expect(fake.diagnostics.length).toBe(before);
  });

  it("revalidates on save and watched-file changes", () => {
    open(`namespace app:\n  entity users:\n    id: serial @pk\n`);
    const before = fake.diagnostics.length;
    handler("save", { textDocument: { uri } });
    expect(fake.diagnostics.length).toBe(before + 1);

    handler("watched", { changes: [] });
    expect(fake.diagnostics.length).toBe(before + 2);
  });

  it("loads unsaved text for open files alongside a file entry", () => {
    const dir = tempDir();
    const file = join(dir, "main.yeti");
    const source = `namespace app:\n  entity users:\n    id: serial @pk\n`;
    writeFileSync(file, source);
    const mainUri = pathToFileURL(file).toString();
    open(source, mainUri);
    open(`namespace other:\n  entity things:\n    id: serial @pk\n`, "untitled:other.yeti");
    handler("save", { textDocument: { uri: mainUri } });

    expect(fake.diagnostics.length).toBeGreaterThan(0);
  });

  it("returns an internal diagnostic when project loading throws", () => {
    const dir = tempDir();
    const file = join(dir, "main.yeti");
    writeFileSync(file, `namespace app:\n  entity users:\n    id: serial @pk\n`);
    vi.mocked(loadProject).mockImplementationOnce(() => {
      const error = new Error("project boom");
      error.stack = undefined;
      throw error;
    });

    open(`namespace app:\n  entity users:\n    id: serial @pk\n`, pathToFileURL(file).toString());

    expect(fake.errors.some((message) => message.includes("project boom"))).toBe(
      true
    );
    expect(fake.diagnostics.at(-1)!.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "LSP.INTERNAL_ERROR" }),
      ])
    );
  });

  it("stringifies non-Error project failures", () => {
    const dir = tempDir();
    const file = join(dir, "main.yeti");
    writeFileSync(file, `namespace app:\n  entity users:\n    id: serial @pk\n`);
    vi.mocked(loadProject).mockImplementationOnce(() => {
      throw "project-string";
    });

    open(`namespace app:\n  entity users:\n    id: serial @pk\n`, pathToFileURL(file).toString());

    expect(fake.errors.some((message) => message.includes("project-string"))).toBe(
      true
    );
  });

  it("reports internal failures when diagnostics cannot be sent", () => {
    fake.sendThrows.value = true;
    fake.consoleThrows.value = true;
    expect(() => open(`namespace app:\n  entity users:\n    id: serial @pk\n`)).not.toThrow();
    expect(fake.errors.some((message) => message.includes("Validation failed"))).toBe(
      true
    );
  });
});

describe("formatting", () => {
  it("returns a full-document edit", () => {
    const source = "namespace app:\n  entity users:\n    id:serial @pk\n";
    open(source);
    const edits = handler("formatting", { textDocument: { uri } });

    expect(edits).toHaveLength(1);
    expect(edits[0].newText).toContain("id: serial @pk");
    expect(edits[0].range.end.line).toBe(3);
  });

  it("returns null for missing documents and parse errors", () => {
    expect(handler("formatting", { textDocument: { uri: "missing" } })).toBeNull();
    open("namespace app:\n  entity", "untitled:bad.yeti");
    expect(
      handler("formatting", { textDocument: { uri: "untitled:bad.yeti" } })
    ).toBeNull();
  });
});

describe("completion", () => {
  it("completes after @ and includes declared symbols", () => {
    const source = `${schema}\n  entity posts:\n    id: serial @pk\n    author: `;
    open(source);
    const at = positionOf(source, "author: ", "author: ".length);
    const items = handler("completion", {
      textDocument: { uri },
      position: at,
    });

    expect(items.map((item: { label: string }) => item.label)).toEqual(
      expect.arrayContaining(["users", "status", "active", "@pk", "varchar"])
    );

    const atSource = `${schema}\n  entity posts:\n    id: serial @pk\n    author: @`;
    open(atSource, "untitled:attribute.yeti");
    const attributeItems = handler("completion", {
      textDocument: { uri: "untitled:attribute.yeti" },
      position: positionOf(atSource, "@", 1),
    });
    expect(
      attributeItems.some(
        (item: { label: string }) => item.label === "pk"
      )
    ).toBe(true);
    expect(
      attributeItems.find((item: { label: string }) => item.label === "fk")
        ?.kind
    ).toBe(CompletionItemKind.Keyword);
  });

  it("returns null for missing documents", () => {
    expect(
      handler("completion", {
        textDocument: { uri: "missing" },
        position: { line: 0, character: 0 },
      })
    ).toBeNull();
  });
});

describe("hover", () => {
  it("renders markdown for every symbol kind", () => {
    open(schema);
    const expectations: [string, string][] = [
      ["namespace app:", "namespace `app`"],
      ["users", "entity `users`"],
      ["status: status", "enum `status`"],
      ["active", "enum value `status.active`"],
      ["audit", "partial `audit`"],
      ["email =", "type `email` = `varchar`"],
      ["address:", "type `address`"],
      ["active_users", "view `active_users` (sql view)"],
      ["UserPosts", "ref `UserPosts`"],
      ["nickname: varchar", "field `users.nickname`: `varchar`"],
    ];

    for (const [needle, expected] of expectations) {
      const position = positionOf(schema, needle, 1);
      const hover = handler("hover", {
        textDocument: { uri },
        position,
      });
      expect(hover?.contents.value, needle).toContain(expected);
    }
  });

  it("includes doc comments", () => {
    open(schema);
    const hover = handler("hover", {
      textDocument: { uri },
      position: positionOf(schema, "users", 1),
    });

    expect(hover.contents.value).toContain("Users table.");
  });

  it("returns null for an unknown word", () => {
    const text = `# unknownword\nnamespace app:\n  entity users:\n    id: serial @pk\n`;
    open(text);
    expect(
      handler("hover", {
        textDocument: { uri },
        position: positionOf(text, "unknownword", 1),
      })
    ).toBeNull();
  });

  it("returns null for missing documents, missing words, and unknown symbols", () => {
    expect(
      handler("hover", {
        textDocument: { uri: "missing" },
        position: { line: 0, character: 0 },
      })
    ).toBeNull();
    open(schema);
    expect(
      handler("hover", { textDocument: { uri }, position: { line: 99, character: 0 } })
    ).toBeNull();
  });
});

describe("definition and rename", () => {
  it("finds local definitions", () => {
    open(schema);
    const location = handler("definition", {
      textDocument: { uri },
      position: positionOf(schema, "users", 1),
    });

    expect(location.uri).toBe(uri);
    expect(location.range.start.line).toBe(2);
  });

  it("returns null without a document, word, or symbol", () => {
    expect(
      handler("definition", {
        textDocument: { uri: "missing" },
        position: { line: 0, character: 0 },
      })
    ).toBeNull();
    open(schema);
    expect(
      handler("definition", { textDocument: { uri }, position: { line: 1, character: 2 } })
    ).toBeNull();
    expect(
      handler("definition", {
        textDocument: { uri },
        position: positionOf(schema, "/// Users", "/// Users".length),
      })
    ).toBeNull();
  });

  it("resolves definitions in imported files", () => {
    const dir = tempDir();
    const base = join(dir, "base.yeti");
    writeFileSync(
      base,
      `namespace app:\n  entity users:\n    id: serial @pk\n`
    );
    const main = join(dir, "main.yeti");
    const source = `use * from './base'\n\nnamespace app:\n  entity posts:\n    id: serial @pk\n    user_id: integer @fk(> users.id)\n`;
    writeFileSync(main, source);
    const mainUri = pathToFileURL(main).toString();
    open(source, mainUri);

    const location = handler("definition", {
      textDocument: { uri: mainUri },
      position: positionOf(source, "> users", 3),
    });

    expect(location.uri).toBe(pathToFileURL(base).toString());
  });

  it("prepares and performs local renames", () => {
    open(schema);
    const position = positionOf(schema, "users", 1);

    const prepared = handler("prepareRename", {
      textDocument: { uri },
      position,
    });
    expect(prepared.placeholder).toBe("users");
    expect(prepared.range.start.line).toBe(2);

    const edit = handler("rename", {
      textDocument: { uri },
      position,
      newName: "accounts",
    });
    const edits = edit.changes[uri];
    expect(edits.length).toBeGreaterThan(0);
    expect(edits[0].newText).toBe("accounts");
  });

  it("returns null when rename targets are unavailable", () => {
    expect(
      handler("prepareRename", {
        textDocument: { uri: "missing" },
        position: { line: 0, character: 0 },
      })
    ).toBeNull();
    expect(
      handler("rename", {
        textDocument: { uri: "missing" },
        position: { line: 0, character: 0 },
        newName: "x",
      })
    ).toBeNull();

    open(schema);
    expect(
      handler("prepareRename", {
        textDocument: { uri },
        position: { line: 1, character: 2 },
      })
    ).toBeNull();
    expect(
      handler("rename", {
        textDocument: { uri },
        position: { line: 1, character: 2 },
        newName: "x",
      })
    ).toBeNull();
    expect(
      handler("prepareRename", {
        textDocument: { uri },
        position: positionOf(schema, "/// Users", "/// Users".length),
      })
    ).toBeNull();
    expect(
      handler("rename", {
        textDocument: { uri },
        position: positionOf(schema, "/// Users", "/// Users".length),
        newName: "x",
      })
    ).toBeNull();
  });

  it("escapes regular-expression characters in names", () => {
    open(`namespace app:\n  entity a$b:\n    id: serial @pk\n`);
    const position = positionOf(`namespace app:\n  entity a$b:\n    id: serial @pk\n`, "a$b", 1);
    const edit = handler("rename", {
      textDocument: { uri },
      position,
      newName: "c$d",
    });
    expect(edit.changes[uri].length).toBe(1);
  });
});

describe("document symbols", () => {
  it("returns symbols for the entry file only", () => {
    open(schema);
    const symbols = handler("documentSymbol", { textDocument: { uri } });
    expect(symbols.map((symbol: { name: string }) => symbol.name)).toEqual(
      expect.arrayContaining(["app", "users", "status", "audit", "active_users"])
    );
    expect(
      symbols.find((symbol: { name: string }) => symbol.name === "users")?.kind
    ).toBe(SymbolKind.Class);
  });

  it("returns null for missing documents", () => {
    expect(
      handler("documentSymbol", { textDocument: { uri: "missing" } })
    ).toBeNull();
  });
});

describe("internal error guards", () => {
  it("returns null and logs when a handler throws", () => {
    expect(
      handler("completion", undefined)
    ).toBeNull();
    expect(fake.errors.some((message) => message.includes("completion"))).toBe(
      true
    );
  });

  it("falls back to console when the connection logger throws", () => {
    fake.consoleThrows.value = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(handler("completion", undefined)).toBeNull();
    expect(spy).toHaveBeenCalled();
  });

  it("accepts syntactically invalid file URIs", () => {
    expect(() => open(`namespace app:\n  entity t:\n    id: serial @pk\n`, "file:///%E0%A4%A")).not.toThrow();
  });
});
