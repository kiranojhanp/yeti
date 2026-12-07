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
import { TextDocument } from "vscode-languageserver-textdocument";
import { formatSource } from "@yeti-org/format";
import { YetiParser } from "@yeti-org/parse";
import type { Namespace } from "@yeti-org/parse";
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

export function startServer(
  connection: Connection = createConnection(ProposedFeatures.all)
): Connection {
  const documents = new TextDocuments(TextDocument);
  const documentCache = new Map<
    string,
    {
      version: number;
      ast: Namespace[];
      errors: ReturnType<YetiParser["parse"]>["errors"];
      symbols: YetiSymbol[];
    }
  >();
  const validationTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const VALIDATION_DEBOUNCE_MS = 150;

  const parsedDocument = (document: TextDocument) => {
    const cached = documentCache.get(document.uri);
    if (cached && cached.version === document.version) return cached;

    const parsed = new YetiParser(document.getText()).parse();
    const state = {
      version: document.version,
      ast: parsed.ast,
      errors: parsed.errors,
      symbols: collectSymbols(parsed.ast),
    };
    documentCache.set(document.uri, state);
    return state;
  };

  const validateDocument = (document: TextDocument): void => {
    const state = parsedDocument(document);
    const diagnostics = [...state.errors, ...validate(state.ast)];
    connection.sendDiagnostics({
      uri: document.uri,
      diagnostics: toLspDiagnostics(diagnostics),
    });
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
  documents.onDidChangeContent((event) => scheduleValidation(event.document));
  documents.onDidClose((event) => {
    const timer = validationTimers.get(event.document.uri);
    if (timer) clearTimeout(timer);
    validationTimers.delete(event.document.uri);
    documentCache.delete(event.document.uri);
    connection.sendDiagnostics({
      uri: event.document.uri,
      diagnostics: [],
    });
  });

  connection.onDocumentFormatting((params) => {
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
  });

  connection.onCompletion((params) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    return getCompletions(
      document.getText(),
      params.position.line,
      params.position.character,
      parsedDocument(document).ast
    );
  });

  connection.onHover((params) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const text = document.getText();
    const word = wordAt(text, document.offsetAt(params.position));
    if (!word) return null;

    const symbols = parsedDocument(document).symbols;
    const symbol =
      findSymbolByName(symbols, word.word) ??
      findSymbolAt(
        symbols,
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
  });

  connection.onDefinition((params) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const text = document.getText();
    const word = wordAt(text, document.offsetAt(params.position));
    if (!word) return null;

    const symbol = findSymbolByName(
      parsedDocument(document).symbols,
      word.word
    );

    if (!symbol?.loc) return null;

    return {
      uri: document.uri,
      range: toLspRange(symbol.loc),
    };
  });

  connection.onPrepareRename((params) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const text = document.getText();
    const word = wordAt(text, document.offsetAt(params.position));
    if (!word) return null;

    if (!findSymbolByName(parsedDocument(document).symbols, word.word)) {
      return null;
    }

    return {
      range: {
        start: document.positionAt(word.start),
        end: document.positionAt(word.end),
      },
      placeholder: word.word,
    };
  });

  connection.onRenameRequest((params) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    const text = document.getText();
    const word = wordAt(text, document.offsetAt(params.position));
    if (!word) return null;

    if (!findSymbolByName(parsedDocument(document).symbols, word.word)) {
      return null;
    }

    const pattern = new RegExp(`\\b${escapeRegExp(word.word)}\\b`, "g");
    const edits = [];

    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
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
  });

  connection.onDocumentSymbol((params) => {
    const document = documents.get(params.textDocument.uri);
    if (!document) return null;

    return parsedDocument(document)
      .symbols.filter((symbol) => symbol.loc)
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
  });

  documents.listen(connection);
  connection.listen();

  return connection;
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
      base = `enum \`${symbol.name}\`\n\n${symbol.detail ?? ""}`;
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
