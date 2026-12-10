"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BeforeMount, Monaco, OnMount } from "@monaco-editor/react";
import type { editor, Position } from "monaco-editor";
import { formatSource } from "@yeti-org/format";
import {
  YETI_ATTRIBUTES,
  YETI_KEYWORDS,
  YETI_TYPES,
  yetiLanguage,
  yetiLanguageConfiguration,
  yetiMonarchLanguage,
} from "@yeti-org/monaco";
import type { YetiError } from "@yeti-org/parse";
import {
  CircleAlert,
  Check,
  ChevronDown,
  Copy,
  Download,
  RotateCcw,
  TriangleAlert,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useDefaultLayout, type LayoutStorage } from "react-resizable-panels";
import { cn } from "@/lib/utils";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { useMediaQuery, useIsHydrated } from "@/hooks/use-media-query";
import {
  analyze,
  compileFromAnalysis,
  DIALECTS,
  isDialect,
  type CompileResult,
  type Dialect,
} from "./compile";
import { DEFAULT_EXAMPLE, EXAMPLES } from "./examples";

const Editor = dynamic(
  () => import("@monaco-editor/react").then((module) => module.Editor),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-ink-soft">
        Loading editor…
      </div>
    ),
  }
);

const THEME = "yeti-dark";
let languageRegistered = false;

// the split is remembered per orientation; guard storage so SSR and private-mode
// browsers never throw
const layoutStorage: LayoutStorage = {
  getItem(key) {
    try {
      return typeof window === "undefined"
        ? null
        : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(key, value);
    } catch {
      // storage is optional
    }
  },
};

type OutputTab = "sql" | "ast" | "types" | "zod";

const OUTPUT_TABS: { id: OutputTab; label: string }[] = [
  { id: "sql", label: "SQL" },
  { id: "ast", label: "AST" },
  { id: "types", label: "TS" },
  { id: "zod", label: "Zod" },
];

const handleBeforeMount: BeforeMount = (monaco) => {
  if (!languageRegistered) {
    if (
      !monaco.languages
        .getLanguages()
        .some((language: { id: string }) => language.id === yetiLanguage.id)
    ) {
      monaco.languages.register({
        id: yetiLanguage.id,
        extensions: yetiLanguage.extensions,
        aliases: yetiLanguage.aliases,
        mimetypes: [yetiLanguage.mimetype],
      });
    }

    monaco.languages.setMonarchTokensProvider(
      yetiLanguage.id,
      yetiMonarchLanguage as unknown as Parameters<
        Monaco["languages"]["setMonarchTokensProvider"]
      >[1]
    );
    monaco.languages.setLanguageConfiguration(
      yetiLanguage.id,
      yetiLanguageConfiguration as unknown as Parameters<
        Monaco["languages"]["setLanguageConfiguration"]
      >[1]
    );
    monaco.languages.registerCompletionItemProvider(yetiLanguage.id, {
      provideCompletionItems(model: editor.ITextModel, position: Position) {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };

        return {
          suggestions: [
            ...YETI_KEYWORDS.map((keyword) => ({
              label: keyword,
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: keyword,
              range,
            })),
            ...YETI_TYPES.map((type) => ({
              label: type,
              kind: monaco.languages.CompletionItemKind.TypeParameter,
              insertText: type,
              range,
            })),
            ...YETI_ATTRIBUTES.map((attribute) => ({
              label: `@${attribute}`,
              kind: monaco.languages.CompletionItemKind.Property,
              insertText: `@${attribute}`,
              range,
            })),
          ],
        };
      },
    });

    languageRegistered = true;
  }

  monaco.editor.defineTheme(THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "6b7280", fontStyle: "italic" },
      { token: "keyword", foreground: "c5b8e8" },
      { token: "type", foreground: "8ecae6" },
      { token: "string", foreground: "a9d6a0" },
    ],
    colors: {
      "editor.background": "#191b1f",
      "editor.foreground": "#e8e3dd",
      "editorLineNumber.foreground": "#6b7280",
      "editorLineNumber.activeForeground": "#9ca3af",
      "editorCursor.foreground": "#f4a261",
      "editor.selectionBackground": "#33415566",
      "editor.inactiveSelectionBackground": "#33415533",
      "editor.lineHighlightBackground": "#ffffff08",
      "editorIndentGuide.background1": "#ffffff0d",
      "editorIndentGuide.activeBackground1": "#ffffff20",
      "editorWidget.background": "#1f2228",
      "editorWidget.border": "#333842",
      "scrollbarSlider.background": "#ffffff14",
      "scrollbarSlider.hoverBackground": "#ffffff24",
    },
  });
};

const baseOptions: editor.IStandaloneEditorConstructionOptions = {
  minimap: { enabled: false },
  fontSize: 14,
  lineHeight: 22,
  fontFamily:
    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
  padding: { top: 14, bottom: 14 },
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  tabSize: 2,
  wordWrap: "on",
  automaticLayout: true,
  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
  guides: { indentation: false },
  lineNumbersMinChars: 3,
  scrollbar: {
    verticalScrollbarSize: 9,
    horizontalScrollbarSize: 9,
  },
};

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);

  return debounced;
}

function EditorPane({
  activeExampleId,
  source,
  setSource,
  format,
  reset,
  onSelectExample,
  showProblems,
  setShowProblems,
  result,
  focusDiagnostic,
  problemCount,
  active,
  onFocus,
  onMount,
}: {
  activeExampleId: string | null;
  source: string;
  setSource: (value: string) => void;
  format: () => void;
  reset: () => void;
  onSelectExample: (id: string) => void;
  showProblems: boolean;
  setShowProblems: React.Dispatch<React.SetStateAction<boolean>>;
  result: { diagnostics: YetiError[] };
  focusDiagnostic: (diagnostic: YetiError) => void;
  problemCount: number;
  active: boolean;
  onFocus: () => void;
  onMount: OnMount;
}) {
  const handleMount: OnMount = (instance, monaco) => {
    onMount(instance, monaco);
    instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () =>
      format()
    );
  };

  return (
    <div
      onFocusCapture={onFocus}
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-lg border bg-surface-2/50 transition-colors",
        active ? "border-foreground/25" : "border-line-soft"
      )}
    >
      <div
        className={cn(
          "flex h-11 items-center justify-between gap-2 border-b border-line-soft px-3 transition-opacity",
          active ? "opacity-100" : "opacity-70"
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <label
            htmlFor="playground-example"
            className="shrink-0 text-[12px] text-ink-soft"
          >
            Examples
          </label>
          <select
            id="playground-example"
            value={activeExampleId ?? ""}
            onChange={(event) => {
              if (event.target.value) onSelectExample(event.target.value);
            }}
            className="min-w-0 max-w-[12rem] cursor-pointer truncate bg-transparent text-base font-medium text-foreground outline-none [@media(pointer:fine)]:text-[12px]"
          >
            <option value="">Custom</option>
            {EXAMPLES.map((example) => (
              <option key={example.id} value={example.id}>
                {example.name}
              </option>
            ))}
          </select>
          {problemCount > 0 && (
            <button
              type="button"
              onClick={() => setShowProblems((open) => !open)}
              aria-expanded={showProblems}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-red-600 transition-colors hover:bg-red-500/10"
            >
              <CircleAlert className="h-3.5 w-3.5" />
              {problemCount}
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
          <ToolbarButton onClick={format} icon={Wand2} label="Format" iconOnly />
          <ToolbarButton onClick={reset} icon={RotateCcw} label="Reset" iconOnly />
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          language={yetiLanguage.id}
          value={source}
          theme={THEME}
          beforeMount={handleBeforeMount}
          onMount={handleMount}
          onChange={(value) => setSource(value ?? "")}
          options={baseOptions}
        />
      </div>

      {showProblems && problemCount > 0 && (
        <div className="border-t border-line-soft bg-background/70">
          <div className="flex items-center justify-between px-3 py-2 text-[12px] font-medium text-ink-soft">
            <span>Problems</span>
            <span className="font-mono text-[11px]">{problemCount}</span>
          </div>
          <ul className="max-h-44 divide-y divide-line-soft/60 overflow-auto">
            {result.diagnostics.map((diagnostic) => (
              <li
                key={`${diagnostic.code ?? "diag"}-${diagnostic.loc?.startLine ?? 0}-${diagnostic.loc?.startColumn ?? 0}-${diagnostic.message}`}
              >
                <button
                  type="button"
                  onClick={() => focusDiagnostic(diagnostic)}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors hover:bg-background/50"
                >
                  {diagnostic.severity === "error" ? (
                    <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                  ) : (
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] leading-snug text-foreground">
                      {diagnostic.message}
                    </span>
                    <span className="mt-0.5 block font-mono text-[11px] text-ink-soft">
                      {diagnostic.code ? `${diagnostic.code} · ` : ""}
                      {diagnostic.loc
                        ? `line ${diagnostic.loc.startLine}:${diagnostic.loc.startColumn}`
                        : "generator"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function OutputPane({
  output,
  outputLanguage,
  outputTab,
  setOutputTab,
  dialect,
  setDialect,
  copy,
  download,
  active,
  onFocus,
}: {
  output: string;
  outputLanguage: string;
  outputTab: OutputTab;
  setOutputTab: (tab: OutputTab) => void;
  dialect: Dialect;
  setDialect: (dialect: Dialect) => void;
  copy: (text: string, message?: string) => Promise<boolean>;
  download: () => void;
  active: boolean;
  onFocus: () => void;
}) {
  const outputEditorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const previousOutputRef = useRef(output);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const handleCopy = async () => {
    const ok = await copy(output);
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const instance = outputEditorRef.current;
    const monaco = monacoRef.current;
    if (!instance || !monaco) return;

    const previous = previousOutputRef.current;
    previousOutputRef.current = output;
    if (previous === output) return;

    const before = previous.split("\n");
    const after = output.split("\n");
    let start = 0;
    while (
      start < before.length &&
      start < after.length &&
      before[start] === after[start]
    ) {
      start += 1;
    }
    if (start >= after.length) return;

    let endBefore = before.length - 1;
    let endAfter = after.length - 1;
    while (
      endBefore >= start &&
      endAfter >= start &&
      before[endBefore] === after[endAfter]
    ) {
      endBefore -= 1;
      endAfter -= 1;
    }

    const end = Math.max(start, endAfter) + 1;
    const decorations = instance.deltaDecorations(
      [],
      [
        {
          range: new monaco.Range(start + 1, 1, end, 1),
          options: {
            isWholeLine: true,
            className: "output-line-flash",
          },
        },
      ]
    );
    const timer = window.setTimeout(() => {
      instance.deltaDecorations(decorations, []);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [output]);

  const onMount: OnMount = (instance, monaco) => {
    outputEditorRef.current = instance;
    monacoRef.current = monaco;
  };

  return (
    <div
      onFocusCapture={onFocus}
      className={cn(
        "flex h-full min-h-0 @container flex-col overflow-hidden rounded-lg border bg-surface-2/50 transition-colors",
        active ? "border-foreground/25" : "border-line-soft"
      )}
    >
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line-soft px-3 py-1">
        <div className="flex items-center gap-1">
          {OUTPUT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOutputTab(tab.id)}
              className={cn(
                "rounded px-1.5 py-1 text-[12px] font-medium transition-colors sm:px-2",
                outputTab === tab.id
                  ? "bg-foreground text-background"
                  : "text-ink-soft/75 hover:text-foreground"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {outputTab === "sql" && (
          <div className="animate-dialect-in relative ml-1">
            <select
              value={dialect}
              onChange={(event) => setDialect(event.target.value as Dialect)}
              aria-label="SQL dialect"
              className="hidden cursor-pointer appearance-none rounded-md bg-transparent py-1 pl-2 pr-6 text-base font-medium text-ink-soft [@media(pointer:fine)]:text-[12px] @min-[400px]:block transition-colors hover:bg-background/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {DIALECTS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              value={dialect}
              onChange={(event) => setDialect(event.target.value as Dialect)}
              aria-label="SQL dialect"
              className="cursor-pointer appearance-none rounded-md bg-transparent py-1 pl-1.5 pr-5 text-base font-medium text-ink-soft [@media(pointer:fine)]:text-[12px] @min-[400px]:hidden transition-colors hover:bg-background/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {DIALECTS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.short}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-ink-soft" />
          </div>
        )}

        <div className="ml-auto flex items-center gap-1">
          <ToolbarButton
            onClick={handleCopy}
            icon={copied ? Check : Copy}
            label={copied ? "Copied" : "Copy"}
            strong
          />
          <ToolbarButton
            onClick={download}
            icon={Download}
            label="Download"
            iconOnly
          />
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          language={outputLanguage}
          value={output}
          theme={THEME}
          beforeMount={handleBeforeMount}
          onMount={onMount}
          options={{
            ...baseOptions,
            readOnly: true,
            domReadOnly: true,
            lineNumbers: "off",
            folding: false,
            glyphMargin: false,
            renderLineHighlight: "none",
            lineNumbersMinChars: 0,
          }}
        />
      </div>
    </div>
  );
}

function useSharedSource({
  setSource,
  setActiveExampleId,
  setDialect,
}: {
  setSource: (value: string) => void;
  setActiveExampleId: (id: string | null) => void;
  setDialect: (dialect: Dialect) => void;
}) {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith("#s=")) return;

    let payload: { dialect?: unknown; source?: unknown };

    try {
      payload = JSON.parse(decodeURIComponent(atob(hash.slice(3)))) as {
        dialect?: unknown;
        source?: unknown;
      };
    } catch {
      // Ignore malformed share links.
      return;
    }

    const frame = requestAnimationFrame(() => {
      if (typeof payload.source === "string") {
        setSource(payload.source);
        setActiveExampleId(null);
      }
      if (isDialect(payload.dialect)) {
        setDialect(payload.dialect);
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [setSource, setActiveExampleId, setDialect]);
}

function usePlaygroundOutput(
  result: CompileResult,
  outputTab: OutputTab,
  dialect: Dialect
) {
  const hasErrors = result.diagnostics.some(
    (diagnostic) => diagnostic.severity === "error"
  );
  const problemCount = result.diagnostics.length;
  const dialectInfo =
    DIALECTS.find((candidate) => candidate.id === dialect) ?? DIALECTS[0];

  const astJson = useMemo(
    () => JSON.stringify(result.ast, null, 2),
    [result.ast]
  );
  const output = useMemo(
    () =>
      outputTab === "sql"
        ? result.sql ||
          (hasErrors
            ? "-- Fix the errors to generate SQL."
            : "-- Your schema is empty.")
        : outputTab === "ast"
          ? astJson
          : outputTab === "types"
            ? result.types ||
              (hasErrors
                ? "// Fix the errors to generate TypeScript types."
                : "// Your schema is empty.")
            : result.zod ||
              (hasErrors
                ? "// Fix the errors to generate Zod schemas."
                : "// Your schema is empty."),
    [outputTab, result, hasErrors, astJson]
  );

  const outputFile = useMemo(
    () =>
      outputTab === "sql"
        ? dialectInfo.file
        : outputTab === "ast"
          ? "ast.json"
          : outputTab === "types"
            ? "types.ts"
            : "schemas.ts",
    [outputTab, dialectInfo.file]
  );
  const outputLanguage = useMemo(
    () =>
      outputTab === "sql" ? "sql" : outputTab === "ast" ? "json" : "typescript",
    [outputTab]
  );
  const downloadContent = useMemo(
    () =>
      outputTab === "sql"
        ? result.sql
        : outputTab === "ast"
          ? astJson
          : outputTab === "types"
            ? result.types
            : result.zod,
    [outputTab, result, astJson]
  );
  return {
    problemCount,
    output,
    outputFile,
    outputLanguage,
    downloadContent,
  };
}

export function Playground() {
  const [activeExampleId, setActiveExampleId] = useState<string | null>(
    DEFAULT_EXAMPLE.id
  );
  const [source, setSource] = useState(DEFAULT_EXAMPLE.source);
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const [outputTab, setOutputTab] = useState<OutputTab>("sql");
  const [showProblems, setShowProblems] = useState(false);
  const [activePane, setActivePane] = useState<"editor" | "output">("editor");
  const hydrated = useIsHydrated();
  const isWide = useMediaQuery("(min-width: 1024px)");
  const orientation: "horizontal" | "vertical" = isWide
    ? "horizontal"
    : "vertical";
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: `yeti-playground-${orientation}`,
    onlySaveAfterUserInteractions: true,
    storage: layoutStorage,
  });
  const debouncedSource = useDebouncedValue(source, 180);
  const analysis = useMemo(() => analyze(debouncedSource), [debouncedSource]);
  const result = useMemo(
    () => compileFromAnalysis(analysis, dialect),
    [analysis, dialect]
  );
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);

  const activeExample =
    EXAMPLES.find((example) => example.id === activeExampleId) ??
    DEFAULT_EXAMPLE;

  const applyMarkers = useCallback(
    (monaco: Monaco, model: editor.ITextModel) => {
      monaco.editor.setModelMarkers(
        model,
        "yeti",
        result.diagnostics.map((diagnostic) => ({
          severity:
            diagnostic.severity === "error"
              ? monaco.MarkerSeverity.Error
              : monaco.MarkerSeverity.Warning,
          message: diagnostic.message,
          startLineNumber: diagnostic.loc?.startLine ?? 1,
          startColumn: diagnostic.loc?.startColumn ?? 1,
          endLineNumber:
            diagnostic.loc?.endLine ?? diagnostic.loc?.startLine ?? 1,
          endColumn:
            diagnostic.loc?.endColumn ?? diagnostic.loc?.startColumn ?? 1,
        }))
      );
    },
    [result.diagnostics]
  );

  const onMount: OnMount = (instance, monaco) => {
    editorRef.current = instance;
    monacoRef.current = monaco;

    const model = instance.getModel();
    if (model) applyMarkers(monaco, model);
  };

  useEffect(() => {
    const model = editorRef.current?.getModel();
    const monaco = monacoRef.current;
    if (!model || !monaco) return;

    applyMarkers(monaco, model);
  }, [applyMarkers]);

  useSharedSource({ setSource, setActiveExampleId, setDialect });

  const { problemCount, output, outputFile, outputLanguage, downloadContent } =
    usePlaygroundOutput(result, outputTab, dialect);

  const copy = useCallback(async (text: string, message?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (message) toast.success(message);
      return true;
    } catch {
      if (message) toast.error("Clipboard access was blocked");
      return false;
    }
  }, []);

  const format = useCallback(() => {
    const { code, errors: formatErrors } = formatSource(source);

    if (formatErrors.length > 0) {
      toast.error("Fix parse errors before formatting");
      return;
    }

    setSource(code);
    toast.success("Formatted");
  }, [source]);

  const download = useCallback(() => {
    if (!downloadContent) {
      toast.error("Generate output before downloading");
      return;
    }

    const blob = new Blob([downloadContent], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = outputFile;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [downloadContent, outputFile]);

  const selectExample = useCallback((exampleId: string) => {
    const example = EXAMPLES.find((candidate) => candidate.id === exampleId);
    if (!example) return;

    setActiveExampleId(example.id);
    setSource(example.source);
    setDialect("postgres");
    setOutputTab("sql");
    setShowProblems(false);
    requestAnimationFrame(() => editorRef.current?.setScrollTop(0));
  }, []);

  const reset = useCallback(() => {
    const example =
      EXAMPLES.find((candidate) => candidate.id === activeExampleId) ??
      DEFAULT_EXAMPLE;

    setActiveExampleId(example.id);
    setSource(example.source);
    setDialect("postgres");
    setOutputTab("sql");
    setShowProblems(false);
    window.history.replaceState(null, "", window.location.pathname);
    requestAnimationFrame(() => editorRef.current?.setScrollTop(0));
    toast.success(`${example.name} restored`);
  }, [activeExampleId]);

  const focusDiagnostic = useCallback((diagnostic: YetiError) => {
    const instance = editorRef.current;
    if (!instance) return;

    const lineNumber = diagnostic.loc?.startLine ?? 1;
    const column = diagnostic.loc?.startColumn ?? 1;

    instance.revealPositionInCenter({ lineNumber, column });
    instance.setPosition({ lineNumber, column });
    instance.focus();
  }, []);

  const editorPane = (
    <EditorPane
      activeExampleId={activeExampleId}
      source={source}
      setSource={setSource}
      format={format}
      reset={reset}
      onSelectExample={selectExample}
      showProblems={showProblems}
      setShowProblems={setShowProblems}
      result={result}
      focusDiagnostic={focusDiagnostic}
      problemCount={problemCount}
      active={activePane === "editor"}
      onFocus={() => setActivePane("editor")}
      onMount={onMount}
    />
  );

  const outputPane = (
    <OutputPane
      output={output}
      outputLanguage={outputLanguage}
      outputTab={outputTab}
      setOutputTab={setOutputTab}
      dialect={dialect}
      setDialect={setDialect}
      copy={copy}
      download={download}
      active={activePane === "output"}
      onFocus={() => setActivePane("output")}
    />
  );

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[1800px] flex-1 flex-col px-5 py-2 sm:px-6 sm:py-3 md:px-10 lg:px-12">
      {hydrated ? (
        <ResizablePanelGroup
          key={orientation}
          orientation={orientation}
          defaultLayout={defaultLayout}
          onLayoutChanged={onLayoutChanged}
          className="min-h-0 flex-1"
        >
          <ResizablePanel
            id="editor"
            defaultSize="50%"
            minSize="20%"
            className="min-h-0"
          >
            {editorPane}
          </ResizablePanel>

          <ResizableHandle
            withHandle
            aria-label="Resize editor and output panels"
          />

          <ResizablePanel
            id="output"
            defaultSize="50%"
            minSize="20%"
            className="min-h-0"
          >
            {outputPane}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        // the server and first client render use the old CSS grid, which is
        // correct at first paint; the resizable group takes over on hydration
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-2 lg:grid-cols-2 lg:grid-rows-1">
          {editorPane}
          {outputPane}
        </div>
      )}
    </div>
  );
}

function ToolbarButton({
  onClick,
  icon: Icon,
  label,
  strong = false,
  iconOnly = false,
}: {
  onClick: () => void;
  icon: LucideIcon;
  label: string;
  strong?: boolean;
  iconOnly?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex h-7 items-center justify-center rounded-md text-[12px] font-medium text-ink-soft transition-colors hover:bg-background/70 hover:text-foreground",
        iconOnly ? "w-7" : "gap-1.5 px-1.5 py-1 sm:px-2",
        strong && "text-foreground"
      )}
    >
      <Icon className="h-4 w-4" />
      {!iconOnly && <span className="hidden @min-[380px]:inline">{label}</span>}
    </button>
  );
}
