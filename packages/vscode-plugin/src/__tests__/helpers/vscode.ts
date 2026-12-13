import { vi } from "vitest";

type Listener<T> = (value: T) => void;

export class FakeEventEmitter<T> {
  private listeners: Listener<T>[] = [];
  event = (listener: Listener<T>) => {
    this.listeners.push(listener);
    return new FakeDisposable(() => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    });
  };
  fire(value: T) {
    for (const listener of [...this.listeners]) listener(value);
  }
  dispose() {
    this.listeners = [];
  }
}

export class FakeDisposable {
  constructor(private readonly onDispose: () => void = () => {}) {}
  dispose() {
    this.onDispose();
  }
  static from(...items: { dispose(): void }[]): FakeDisposable {
    return new FakeDisposable(() => items.forEach((item) => item.dispose()));
  }
}

class UriImpl {
  scheme: string;
  path: string;
  fsPath: string;
  query = "";
  fragment = "";

  constructor(scheme: string, path: string) {
    this.scheme = scheme;
    this.path = path;
    this.fsPath = scheme === "file" ? path : path;
  }

  static file(path: string) {
    return new UriImpl("file", path);
  }

  static from(parts: { scheme: string; path: string }) {
    return new UriImpl(parts.scheme, parts.path);
  }

  static joinPath(base: UriImpl, ...segments: string[]) {
    return new UriImpl(base.scheme, [base.path, ...segments].join("/").replace(/\/+/g, "/"));
  }

  toString() {
    return `${this.scheme}:${this.path}`;
  }

  with(changes: Partial<{ scheme: string; path: string }>) {
    return new UriImpl(changes.scheme ?? this.scheme, changes.path ?? this.path);
  }
}

export class Position {
  constructor(
    public line: number,
    public character: number
  ) {}
}

export class Range {
  constructor(
    public start: Position,
    public end: Position
  ) {}
}

export class Selection extends Range {}

export interface FakeDocument {
  uri: UriImpl;
  fileName: string;
  languageId: string;
  isDirty: boolean;
  version: number;
  getText(): string;
  save(): Promise<boolean>;
  positionAt?(offset: number): Position;
  offsetAt?(position: Position): number;
}

export interface FakeEditor {
  document: FakeDocument;
  selection?: unknown;
  revealRange?: ReturnType<typeof vi.fn>;
}

export interface FakeWebviewPanel {
  webview: {
    html: string;
    cspSource: string;
    asWebviewUri(uri: UriImpl): UriImpl;
    onDidReceiveMessage(listener: (message: unknown) => void): FakeDisposable;
    postMessage(message: unknown): Promise<boolean>;
  };
  visible: boolean;
  onDidChangeViewState(listener: () => void): FakeDisposable;
  onDidDispose(listener: () => void): FakeDisposable;
  reveal: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  /** Fire the view-state listeners after mutating `visible`. */
  viewState(): void;
}

export interface VscodeMockState {
  activeTextEditor: FakeEditor | undefined;
  textDocuments: FakeDocument[];
  workspaceFolders: { uri: UriImpl; name: string }[] | undefined;
  configuration: Record<string, Record<string, unknown>>;
  quickPickResult: unknown;
  inputBoxResult: string | undefined;
  inputBoxOptions: any;
  warningResult: string | undefined;
  errorResult: string | undefined;
  openDialogResult: UriImpl[] | undefined;
  saveDialogResult: UriImpl | undefined;
  webviewPanels: FakeWebviewPanel[];
  statusBarItems: any[];
  commandHandlers: Map<string, (...args: any[]) => any>;
  executedCommands: { command: string; args: unknown[] }[];
  watchedEvents: Map<string, Listener<any>>;
  providers: Map<string, any>;
  writtenFiles: { uri: UriImpl; content: Uint8Array }[];
  configurationUpdates: {
    section: string;
    key: string;
    value: unknown;
    target: unknown;
  }[];
}

export const Uri: any = UriImpl;

export const state: VscodeMockState = createState();

function createState(): VscodeMockState {
  return {
    activeTextEditor: undefined,
    textDocuments: [],
    workspaceFolders: undefined,
    configuration: {},
    quickPickResult: undefined,
    inputBoxResult: undefined,
    inputBoxOptions: undefined,
    warningResult: undefined,
    errorResult: undefined,
    openDialogResult: undefined,
    saveDialogResult: undefined,
    webviewPanels: [],
    statusBarItems: [],
    commandHandlers: new Map(),
    executedCommands: [],
    watchedEvents: new Map(),
    providers: new Map(),
    writtenFiles: [],
    configurationUpdates: [],
  };
}

export function resetVscodeMock() {
  vi.clearAllMocks();
  Object.assign(state, createState());
  state.configuration = {};
}

function configurationFor(section: string) {
  const values = (state.configuration[section] ??= {});
  return {
    get<T>(key: string, fallback?: T): T {
      return (key in values ? values[key] : fallback) as T;
    },
    update: vi.fn(async (key: string, value: unknown, target?: unknown) => {
      values[key] = value;
      state.configurationUpdates.push({ section, key, value, target });
    }),
  };
}

export function makeDocument(text: string, options: any = {}): any {
  return {
    uri: options.uri ?? Uri.file("/workspace/schema.yeti"),
    fileName: options.fileName ?? "/workspace/schema.yeti",
    languageId: options.languageId ?? "yeti",
    isDirty: options.isDirty ?? false,
    version: options.version ?? 1,
    getText: () => text,
    save: options.save ?? vi.fn(async () => true),
  };
}

export const vscodeMock = {
  Uri,
  Position,
  Range,
  Selection,
  EventEmitter: FakeEventEmitter,
  Disposable: FakeDisposable,
  StatusBarAlignment: { Left: 1, Right: 2 },
  ViewColumn: { Active: -1, Beside: -2, One: 1 },
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  TextEditorRevealType: { InCenter: 1, InCenterIfOutsideViewport: 2 },
  workspace: {
    getConfiguration: configurationFor,
    get textDocuments() {
      return state.textDocuments;
    },
    get workspaceFolders() {
      return state.workspaceFolders;
    },
    asRelativePath(uri: UriImpl) {
      return uri.fsPath.replace(/^\/workspace\//, "");
    },
    async openTextDocument(uri: UriImpl | string) {
      const target = typeof uri === "string" ? Uri.file(uri) : uri;
      const document = state.textDocuments.find(
        (item) => item.uri.toString() === target.toString()
      );
      if (document) return document;
      if (target.scheme === "yeti-sql") {
        const created = makeDocument(
          state.providers.get("yeti-sql")?.provideTextDocumentContent(target) ?? "",
          { uri: target, fileName: target.path, languageId: "plaintext" }
        );
        state.textDocuments.push(created);
        return created;
      }
      throw new Error(`Document not found: ${target.toString()}`);
    },
    registerTextDocumentContentProvider(scheme: string, provider: any) {
      state.providers.set(scheme, provider);
      return new FakeDisposable();
    },
    createFileSystemWatcher() {
      return {
        onDidChange: vi.fn(() => new FakeDisposable()),
        onDidCreate: vi.fn(() => new FakeDisposable()),
        onDidDelete: vi.fn(() => new FakeDisposable()),
        dispose: vi.fn(),
      };
    },
    onDidChangeTextDocument: vi.fn((listener: Listener<any>) => {
      state.watchedEvents.set("changeTextDocument", listener);
      return new FakeDisposable();
    }),
    onDidSaveTextDocument: vi.fn((listener: Listener<any>) => {
      state.watchedEvents.set("saveTextDocument", listener);
      return new FakeDisposable();
    }),
    onDidChangeConfiguration: vi.fn((listener: Listener<any>) => {
      state.watchedEvents.set("changeConfiguration", listener);
      return new FakeDisposable();
    }),
    fs: {
      writeFile: vi.fn(async (uri: UriImpl, content: Uint8Array) => {
        state.writtenFiles.push({ uri, content });
      }),
    },
  },
  window: {
    get activeTextEditor() {
      return state.activeTextEditor;
    },
    showWarningMessage: vi.fn(async () => state.warningResult),
    showErrorMessage: vi.fn(async () => state.errorResult),
    showInformationMessage: vi.fn(async () => undefined),
    showQuickPick: vi.fn(async () => state.quickPickResult),
    showInputBox: vi.fn(async (options?: any) => {
      state.inputBoxOptions = options;
      return state.inputBoxResult;
    }),
    showOpenDialog: vi.fn(async () => state.openDialogResult),
    showSaveDialog: vi.fn(async () => state.saveDialogResult),
    showTextDocument: vi.fn(async (document: FakeDocument) => ({
      document,
      selection: undefined,
      revealRange: vi.fn(),
    })),
    createStatusBarItem: vi.fn(() => {
      const item = {
        text: "",
        tooltip: "",
        command: "",
        name: "",
        show: vi.fn(),
        hide: vi.fn(),
        dispose: vi.fn(),
      };
      state.statusBarItems.push(item);
      return item;
    }),
    createWebviewPanel: vi.fn(() => {
      const messageListeners: ((message: unknown) => void)[] = [];
      const disposeListeners: (() => void)[] = [];
      const viewStateListeners: (() => void)[] = [];
      const panel: FakeWebviewPanel = {
        webview: {
          html: "",
          cspSource: "csp",
          asWebviewUri: (uri: UriImpl) => uri,
          onDidReceiveMessage: (listener) => {
            messageListeners.push(listener);
            return new FakeDisposable();
          },
          postMessage: vi.fn(async () => true),
        },
        visible: true,
        onDidChangeViewState: (listener) => {
          viewStateListeners.push(listener);
          return new FakeDisposable();
        },
        onDidDispose: (listener) => {
          disposeListeners.push(listener);
          return new FakeDisposable();
        },
        reveal: vi.fn(),
        dispose: vi.fn(() => disposeListeners.forEach((listener) => listener())),
        viewState: () => viewStateListeners.forEach((listener) => listener()),
      };
      (panel as any).send = (message: unknown) =>
        messageListeners.forEach((listener) => listener(message));
      state.webviewPanels.push(panel);
      return panel;
    }),
    onDidChangeActiveTextEditor: vi.fn((listener: Listener<any>) => {
      state.watchedEvents.set("changeActiveTextEditor", listener);
      return new FakeDisposable();
    }),
  },
  commands: {
    registerCommand: vi.fn((name: string, handler: (...args: any[]) => any) => {
      state.commandHandlers.set(name, handler);
      return new FakeDisposable();
    }),
    executeCommand: vi.fn(async (command: string, ...args: unknown[]) => {
      state.executedCommands.push({ command, args });
    }),
  },
  languages: {
    setTextDocumentLanguage: vi.fn(async (document: FakeDocument, language: string) => ({
      ...document,
      languageId: language,
    })),
  },
};
