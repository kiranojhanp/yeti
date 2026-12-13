import {
  createConnection,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
  SymbolKind,
  type Connection,
  type InitializeResult,
  type SymbolInformation,
  type WorkspaceEdit,
} from "vscode-languageserver/node";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import { formatSource } from "@yeti-org/format";
import { YetiParser } from "@yeti-org/parse";
import type { Namespace, YetiError } from "@yeti-org/parse";
import { loadProject } from "@yeti-org/project";
import { validate } from "@yeti-org/validate";
import { getCompletions } from "./completion";
import { toLspDiagnostics } from "./diagnostics";
import {
  collectSymbols,
  findSymbolAt,
  findSymbolByName,
  toLspRange,
  wordAt,
  type YetiSymbol,
} from "./symbols";

const IMPORT_PATTERN =
  /^\s*(?:use\s+\*\s+from|import)\s+['"][^'"]+['"]\s*(?:#.*)?$/gm;

interface DocumentState {
  version: number;
  revision: number;
  ast: Namespace[];
  errors: YetiError[];
  symbols: YetiSymbol[];
  entryFile?: string;
}

export function startServer(
  connection: Connection = createConnection(ProposedFeatures.all)
): Connection {
  const documents = new TextDocuments(TextDocument);
  const documentCache = new Map<string, DocumentState>();
  const validationTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const VALIDATION_DEBOUNCE_MS = 150;
  let revision = 0;

  const internalError = (context: string, error: unknown): void => {
    const detail =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    try {
      connection.console.error(`[yeti] ${context}: ${detail}`);
    } catch {
      console.error(`[yeti] ${context}: ${detail}`);
    }
  };

  const internalDiagnostic = (error: unknown, file?: string): YetiError => ({
    message: `Yeti language server error: ${
      error instanceof Error ? error.message : String(error)
    }`,
    severity: "error",
    code: "LSP.INTERNAL_ERROR",
    loc: file
      ? {
          startLine: 1,
          endLine: 1,
          startColumn: 1,
          endColumn: 1,
          file,
        }
      : undefined,
  });

  const guard = <Args extends unknown[], Result>(
    name: string,
    handler: (...args: Args) => Result
  ): ((...args: Args) => Result | null) => {
    return (...args) => {
      try {
        return handler(...args);
      } catch (error) {
        internalError(name, error);
        return null;
      }
    };
  };

  const buildDocumentState = (
    document: TextDocument
  ): Omit<DocumentState, "version" | "revision"> => {
    const entryFile = filePathOf(document.uri);

    try {
      if (!entryFile) {
        const parsed = new YetiParser(stripImports(document.getText())).parse();
        return {
          ast: parsed.ast,
          errors: parsed.errors,
          symbols: collectSymbols(parsed.ast),
        };
      }

      // Use the in-memory text of every open file, including imported ones.
      // Closed files fall back to the project loader's disk reads.
      const openText = new Map<string, string>();
      for (const open of documents.all()) {
        const path = filePathOf(open.uri);
        if (path) openText.set(resolve(path), open.getText());
      }

      const project = loadProject(entryFile, {
        readFile: (file) => openText.get(resolve(file)),
      });

      return {
        ast: project.ast,
        errors: project.errors,
        symbols: collectSymbols(project.ast),
        entryFile,
      };
    } catch (error) {
      internalError("Failed to build the project state", error);
      return {
        ast: [],
        errors: [internalDiagnostic(error, entryFile)],
        symbols: [],
        entryFile,
      };
    }
  };

  const parsedDocument = (document: TextDocument): DocumentState => {
    const cached = documentCache.get(document.uri);
    if (
      cached &&
      cached.version === document.version &&
      cached.revision === revision
    ) {
      return cached;
    }

    const state: DocumentState = {
      ...buildDocumentState(document),
      version: document.version,
      revision,
    };
    documentCache.set(document.uri, state);
    return state;
  };

  const validateDocument = (document: TextDocument): void => {
    try {
      const state = parsedDocument(document);
      const diagnostics = [...state.errors, ...validate(state.ast)].filter(
        (error) => isForEntryFile(error.loc, state.entryFile)
      );
      connection.sendDiagnostics({
        uri: document.uri,
        diagnostics: toLspDiagnostics(diagnostics),
      });
    } catch (error) {
      internalError("Validation failed", error);
      try {
        connection.sendDiagnostics({
          uri: document.uri,
          diagnostics: toLspDiagnostics([
            internalDiagnostic(error, filePathOf(document.uri)),
          ]),
        });
      } catch (sendError) {
        internalError("Failed to send diagnostics", sendError);
      }
    }
  };

  const scheduleValidation = (document: TextDocument): void => {
    const existing = validationTimers.get(document.uri);
    if (existing) clearTimeout(existing);
    validationTimers.set(
      document.uri,
      setTimeout(() => {
        validationTimers.delete(document.uri);
        validateDocument(document);
      }, VALIDATION_DEBOUNCE_MS)
    );
  };

  connection.onInitialize((): InitializeResult => {
    return {
      capabilities: {
        textDocumentSync: TextDocumentSyncKind.Incremental,
        documentFormattingProvider: true,
        completionProvider: {
          triggerCharacters: ["@", ".", ":", ">", "("],
        },
        hoverProvider: true,
        definitionProvider: true,
        renameProvider: { prepareProvider: true },
        documentSymbolProvider: true,
      },
    };
  });

  documents.onDidOpen((event) => validateDocument(event.document));
  documents.onDidChangeContent(() => {
    revision += 1;
    // An edit can change validation in every file in the project, so refresh
    // each open document after the debounce.
    for (const document of documents.all()) {
      scheduleValidation(document);
    }
  });
  documents.onDidSave((event) => {
    revision += 1;
    documentCache.clear();
    for (const document of documents.all()) {
      validateDocument(document);
    }
  });
  documents.onDidClose((event) => {
    revision += 1;
    const timer = validationTimers.get(event.document.uri);
    if (timer) clearTimeout(timer);
    validationTimers.delete(event.document.uri);
    documentCache.delete(event.document.uri);
    connection.sendDiagnostics({
      uri: event.document.uri,
      diagnostics: [],
    });
  });

  // Imported files are read from disk by the project loader. When the client
  // reports a watched `.yeti` file change, drop every cached project state.
  connection.onDidChangeWatchedFiles(() => {
    revision += 1;
    documentCache.clear();
    for (const document of documents.all()) {
      validateDocument(document);
    }
  });

  connection.onDocumentFormatting(
    guard("formatting", (params) => {
      const document = documents.get(params.textDocument.uri);
      if (!document) return null;

      const { code, errors } = formatSource(document.getText());
      if (errors.length > 0) return null;

      return [
        {
          range: {
            start: { line: 0, character: 0 },
            end: document.positionAt(document.getText().length),
          },
          newText: code,
        },
      ];
    })
  );

  connection.onCompletion(
    guard("completion", (params) => {
      const document = documents.get(params.textDocument.uri);
      if (!document) return null;

      return getCompletions(
        document.getText(),
        params.position.line,
        params.position.character,
        parsedDocument(document).ast
      );
    })
  );

  connection.onHover(
    guard("hover", (params) => {
      const document = documents.get(params.textDocument.uri);
      if (!document) return null;

      const text = document.getText();
      const word = wordAt(text, document.offsetAt(params.position));
      if (!word) return null;

      const state = parsedDocument(document);
      const localSymbols = state.symbols.filter((symbol) =>
        isForEntryFile(symbol.loc, state.entryFile)
      );
      const symbol =
        findSymbolByName(state.symbols, word.word) ??
        findSymbolAt(
          localSymbols,
          params.position.line + 1,
          params.position.character + 1
        );

      if (!symbol) return null;

      return {
        contents: {
          kind: "markdown",
          value: hoverMarkdown(symbol),
        },
      };
    })
  );

  connection.onDefinition(
    guard("definition", (params) => {
      const document = documents.get(params.textDocument.uri);
      if (!document) return null;

      const text = document.getText();
      const word = wordAt(text, document.offsetAt(params.position));
      if (!word) return null;

      const state = parsedDocument(document);
      const symbol = findSymbolByName(state.symbols, word.word);

      if (!symbol?.loc) return null;

      const targetUri =
        symbol.loc.file && !isForEntryFile(symbol.loc, state.entryFile)
          ? pathToFileURL(symbol.loc.file).toString()
          : document.uri;

      return {
        uri: targetUri,
        range: toLspRange(symbol.loc),
      };
    })
  );

  connection.onPrepareRename(
    guard("prepareRename", (params) => {
      const document = documents.get(params.textDocument.uri);
      if (!document) return null;

      const text = document.getText();
      const word = wordAt(text, document.offsetAt(params.position));
      if (!word) return null;

      const state = parsedDocument(document);
      const localSymbol = state.symbols.find(
        (symbol) =>
          symbol.name === word.word &&
          isForEntryFile(symbol.loc, state.entryFile)
      );

      if (!localSymbol) return null;

      return {
        range: {
          start: document.positionAt(word.start),
          end: document.positionAt(word.end),
        },
        placeholder: word.word,
      };
    })
  );

  connection.onRenameRequest(
    guard("rename", (params) => {
      const document = documents.get(params.textDocument.uri);
      if (!document) return null;

      const text = document.getText();
      const word = wordAt(text, document.offsetAt(params.position));
      if (!word) return null;

      const state = parsedDocument(document);
      const localSymbol = state.symbols.find(
        (symbol) =>
          symbol.name === word.word &&
          isForEntryFile(symbol.loc, state.entryFile)
      );

      if (!localSymbol) return null;

      const pattern = new RegExp(`\\b${escapeRegExp(word.word)}\\b`, "g");
      const edits = [];

      for (const match of text.matchAll(pattern)) {
        // RegExp string matches always report a zero-or-greater index.
        /* v8 ignore start */
        const start = match.index ?? 0;
        /* v8 ignore stop */
        edits.push({
          range: {
            start: document.positionAt(start),
            end: document.positionAt(start + word.word.length),
          },
          newText: params.newName,
        });
      }

      const edit: WorkspaceEdit = {
        changes: { [document.uri]: edits },
      };

      return edit;
    })
  );

  connection.onDocumentSymbol(
    guard("documentSymbol", (params) => {
      const document = documents.get(params.textDocument.uri);
      if (!document) return null;

      const state = parsedDocument(document);
      return state.symbols
        .filter(
          (symbol) => symbol.loc && isForEntryFile(symbol.loc, state.entryFile)
        )
        .map(
          (symbol): SymbolInformation => ({
            name: symbol.name,
            kind: symbolKind(symbol.kind),
            location: {
              uri: document.uri,
              range: toLspRange(symbol.loc!),
            },
            containerName: symbol.entity ?? symbol.enumName ?? symbol.namespace,
          })
        );
    })
  );

  documents.listen(connection);
  connection.listen();

  return connection;
}

function filePathOf(uri: string): string | undefined {
  if (!uri.startsWith("file:")) return undefined;
  try {
    return fileURLToPath(uri);
  } catch {
    return undefined;
  }
}

function isForEntryFile(
  loc: { file?: string } | undefined,
  entryFile?: string
): boolean {
  if (!entryFile || !loc?.file) return true;
  return resolve(loc.file) === resolve(entryFile);
}

function stripImports(text: string): string {
  return text.replace(IMPORT_PATTERN, "");
}

function hoverMarkdown(symbol: YetiSymbol): string {
  let base: string;

  switch (symbol.kind) {
    case "namespace":
      base = `namespace \`${symbol.name}\``;
      break;
    case "entity":
      base = `entity \`${symbol.name}\``;
      break;
    case "enum":
      // Enum symbols always carry their joined value list as detail.
      /* v8 ignore start */
      base = `enum \`${symbol.name}\`\n\n${symbol.detail ?? ""}`;
      /* v8 ignore stop */
      break;
    case "partial":
      base = `partial \`${symbol.name}\``;
      break;
    case "type":
      base = symbol.detail
        ? `type \`${symbol.name}\` = \`${symbol.detail}\``
        : `type \`${symbol.name}\``;
      break;
    case "view":
      base = `view \`${symbol.name}\` (${symbol.detail})`;
      break;
    case "ref":
      base = `ref \`${symbol.name}\`: ${symbol.detail}`;
      break;
    case "enumValue":
      base = `enum value \`${symbol.enumName}.${symbol.name}\``;
      break;
    case "field":
      base = `field \`${symbol.entity}.${symbol.name}\`: \`${symbol.detail}\``;
      break;
  }

  return symbol.docComment ? `${base}\n\n---\n\n${symbol.docComment}` : base;
}

function symbolKind(kind: YetiSymbol["kind"]): SymbolKind {
  switch (kind) {
    case "namespace":
      return SymbolKind.Module;
    case "entity":
      return SymbolKind.Class;
    case "enum":
      return SymbolKind.Enum;
    case "partial":
      return SymbolKind.Module;
    case "type":
      return SymbolKind.TypeParameter;
    case "view":
      return SymbolKind.Interface;
    case "ref":
      return SymbolKind.Interface;
    case "enumValue":
      return SymbolKind.EnumMember;
    case "field":
      return SymbolKind.Field;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
