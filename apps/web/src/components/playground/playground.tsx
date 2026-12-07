"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { BeforeMount, Monaco, OnMount } from "@monaco-editor/react";
import type { editor, Position } from "monaco-editor";
import { formatSource } from "@yeti/format";
import {
  YETI_ATTRIBUTES,
  YETI_KEYWORDS,
  YETI_TYPES,
  yetiLanguage,
  yetiLanguageConfiguration,
  yetiMonarchLanguage,
} from "@yeti/monaco";
import type { YetiError } from "@yeti/parse";
import {
  BookOpen,
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  Download,
  FileCode2,
  Github,
  Link2,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { siteLinks } from "@/content/site-content";
import { cn } from "@/lib/utils";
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
      { token: "comment", foreground: "7c8494", fontStyle: "italic" },
      { token: "keyword", foreground: "c5b8e8" },
      { token: "keyword.constant", foreground: "e9c46a" },
      { token: "type", foreground: "8ecae6" },
      { token: "type.identifier", foreground: "e8e3dd" },
      { token: "annotation", foreground: "f4a261" },
      { token: "key", foreground: "f4a261" },
      { token: "string", foreground: "a9d6a0" },
      { token: "string.quote", foreground: "a9d6a0" },
      { token: "string.sql", foreground: "a9d6a0" },
      { token: "string.double", foreground: "a9d6a0" },
      { token: "number", foreground: "e9c46a" },
      { token: "operator", foreground: "b8a9c9" },
      { token: "operator.sql", foreground: "b8a9c9" },
      { token: "predefined.sql", foreground: "8ecae6" },
      { token: "delimiter", foreground: "8b93a1" },
    ],
    colors: {
      "editor.background": "#191b1f",
      "editor.foreground": "#e8e3dd",
      "editorLineNumber.foreground": "#4b5563",
      "editorLineNumber.activeForeground": "#a1a7b3",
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
  fontSize: 13,
  lineHeight: 21,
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

function CursorStatus({
  editor: instance,
}: {
  editor: editor.IStandaloneCodeEditor | null;
}) {
  const [cursor, setCursor] = useState({ line: 1, column: 1 });

  useEffect(() => {
    if (!instance) return;

    const update = (position: Position) =>
      setCursor({ line: position.lineNumber, column: position.column });
    const current = instance.getPosition();
    if (current) update(current);

    const listener = instance.onDidChangeCursorPosition(({ position }) =>
      update(position)
    );
    return () => listener.dispose();
  }, [instance]);

  return (
    <>
      Ln {cursor.line}, Col {cursor.column}
    </>
  );
}

function EditorPane({
  activeExampleId,
  activeExample,
  dirty,
  pending,
  source,
  setSource,
  format,
  reset,
  showProblems,
  setShowProblems,
  result,
  focusDiagnostic,
  problemCount,
  hasErrors,
  warnings,
  editorInstance,
  onMount,
}: {
  activeExampleId: string | null;
  activeExample: (typeof EXAMPLES)[number];
  dirty: boolean;
  pending: boolean;
  source: string;
  setSource: (value: string) => void;
  format: () => void;
  reset: () => void;
  showProblems: boolean;
  setShowProblems: React.Dispatch<React.SetStateAction<boolean>>;
  result: { diagnostics: YetiError[] };
  focusDiagnostic: (diagnostic: YetiError) => void;
  problemCount: number;
  hasErrors: boolean;
  warnings: YetiError[];
  editorInstance: editor.IStandaloneCodeEditor | null;
  onMount: OnMount;
}) {
  return (
    <div className="flex h-[58vh] min-h-[420px] flex-col overflow-hidden rounded-xl border border-line-soft bg-surface-2/50 lg:col-span-6 lg:h-auto lg:min-h-0 xl:col-span-7">
      <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#f4a261]" />
          <span className="truncate font-mono text-[11px] text-foreground">
            {activeExampleId ? `${activeExample.id}.yeti` : "playground.yeti"}
          </span>
          {dirty && (
            <span className="shrink-0 rounded-full bg-[#f4a261]/[0.12] px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-[0.14em] text-[#f4a261]">
              edited
            </span>
          )}
          {pending && (
            <span className="shrink-0 text-[8px] uppercase tracking-[0.16em] text-ink-soft">
              generating
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <ToolbarButton onClick={format} icon={Wand2} label="Format" />
          <ToolbarButton
            onClick={reset}
            icon={RotateCcw}
            label="Reset"
            hideLabel
          />
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          language={yetiLanguage.id}
          value={source}
          theme={THEME}
          beforeMount={handleBeforeMount}
          onMount={onMount}
          onChange={(value) => setSource(value ?? "")}
          options={baseOptions}
        />
      </div>

      {showProblems && (
        <div className="border-t border-line-soft bg-background/30">
          <div className="flex items-center justify-between px-3 py-1.5 text-[9px] font-medium uppercase tracking-[0.16em] text-ink-soft">
            <span>Problems</span>
            <span className="font-mono text-[9px] normal-case tracking-normal">
              {problemCount}
            </span>
          </div>
          {result.diagnostics.length === 0 ? (
            <div className="flex items-center gap-2 px-3 pb-3 text-xs text-ink-soft">
              <Check className="h-3.5 w-3.5 text-emerald-300" />
              Schema parses and validates cleanly.
            </div>
          ) : (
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
                      <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" />
                    ) : (
                      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] leading-snug text-foreground">
                        {diagnostic.message}
                      </span>
                      <span className="mt-0.5 block font-mono text-[9px] text-ink-soft">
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
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-line-soft px-3 py-1 text-[9px] text-ink-soft">
        <div className="flex items-center gap-3">
          <span className="font-medium text-foreground/75">Yeti</span>
          <span>UTF-8</span>
          <span className="font-mono">
            <CursorStatus editor={editorInstance} />
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowProblems((open) => !open)}
          className={cn(
            "inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-background/50",
            hasErrors
              ? "text-red-300"
              : warnings.length > 0
                ? "text-amber-300"
                : "text-emerald-300"
          )}
        >
          {problemCount === 0 ? (
            <Check className="h-3 w-3" />
          ) : (
            <CircleAlert className="h-3 w-3" />
          )}
          <span>
            {problemCount === 0
              ? "No problems"
              : `${problemCount} problem${problemCount === 1 ? "" : "s"}`}
          </span>
          <ChevronDown
            className={cn(
              "h-3 w-3 transition-transform",
              showProblems && "rotate-180"
            )}
          />
        </button>
      </div>
    </div>
  );
}

function OutputPane({
  output,
  outputFile,
  outputLanguage,
  outputLines,
  pending,
  hasErrors,
  warnings,
  outputTab,
  setOutputTab,
  dialect,
  setDialect,
  copy,
  download,
}: {
  output: string;
  outputFile: string;
  outputLanguage: string;
  outputLines: number;
  pending: boolean;
  hasErrors: boolean;
  warnings: YetiError[];
  outputTab: OutputTab;
  setOutputTab: (tab: OutputTab) => void;
  dialect: Dialect;
  setDialect: (dialect: Dialect) => void;
  copy: (text: string, message: string) => Promise<void>;
  download: () => void;
}) {
  return (
    <div className="flex h-[52vh] min-h-[360px] flex-col overflow-hidden rounded-xl border border-line-soft bg-surface-2/50 lg:col-span-4 lg:h-auto lg:min-h-0">
      <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles
            className={cn(
              "h-3.5 w-3.5 shrink-0",
              hasErrors
                ? "text-red-300"
                : warnings.length > 0
                  ? "text-amber-300"
                  : "text-emerald-300"
            )}
          />
          <span className="truncate font-mono text-[11px] text-foreground">
            {outputFile}
          </span>
          {pending && (
            <span className="shrink-0 text-[8px] uppercase tracking-[0.16em] text-ink-soft">
              generating
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <ToolbarButton
            onClick={() => copy(output, "Output copied")}
            icon={Copy}
            label="Copy"
            hideLabel
          />
          <ToolbarButton
            onClick={download}
            icon={Download}
            label="Download"
            hideLabel
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-line-soft px-3 py-1.5">
        <div className="flex rounded-md border border-line-soft bg-background/30 p-0.5">
          {OUTPUT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOutputTab(tab.id)}
              className={cn(
                "rounded px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.12em] transition-colors",
                outputTab === tab.id
                  ? "bg-foreground text-background"
                  : "text-ink-soft hover:text-foreground"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex rounded-md border border-line-soft bg-background/30 p-0.5">
          {DIALECTS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setDialect(option.id)}
              title={option.label}
              className={cn(
                "rounded px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-[0.08em] transition-colors",
                dialect === option.id
                  ? "bg-[#f4a261]/[0.15] text-[#f4a261]"
                  : "text-ink-soft hover:text-foreground"
              )}
            >
              {option.short}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          language={outputLanguage}
          value={output}
          theme={THEME}
          beforeMount={handleBeforeMount}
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

      <div className="flex items-center justify-between gap-3 border-t border-line-soft px-3 py-1 text-[9px] text-ink-soft">
        <div className="flex items-center gap-3">
          <span className="font-medium text-foreground/75">
            {outputLanguage === "typescript"
              ? "TypeScript"
              : outputLanguage.toUpperCase()}
          </span>
          <span>{outputLines} lines</span>
        </div>
        <span className="font-mono">{output.length} B</span>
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
  const errors = result.diagnostics.filter(
    (diagnostic) => diagnostic.severity === "error"
  );
  const warnings = result.diagnostics.filter(
    (diagnostic) => diagnostic.severity === "warning"
  );
  const hasErrors = errors.length > 0;
  const problemCount = errors.length + warnings.length;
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
  const outputLines = useMemo(
    () => (output ? output.split("\n").length : 0),
    [output]
  );

  return {
    errors,
    warnings,
    hasErrors,
    problemCount,
    output,
    outputFile,
    outputLanguage,
    downloadContent,
    outputLines,
  };
}

function PlaygroundHeader({
  onShare,
  onDownload,
}: {
  onShare: () => void;
  onDownload: () => void;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="hidden rounded-full border border-line-soft bg-background/40 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.2em] text-ink-soft sm:inline">
          Playground
        </span>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-serif text-2xl leading-none tracking-tight sm:text-3xl">
            Schema studio
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-1.5 py-0.5 font-sans text-[9px] font-medium uppercase tracking-[0.16em] text-emerald-300">
              <span className="h-1 w-1 rounded-full bg-emerald-300" />
              live
            </span>
          </h1>
          <p className="mt-1 truncate text-[11px] text-ink-soft sm:text-xs">
            Edit one schema. Generate SQL for four dialects and typed clients.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 rounded-lg border border-line-soft bg-background/30 p-1">
        <HeaderLink href={`${siteLinks.github}/tree/main/docs`} icon={BookOpen}>
          Docs
        </HeaderLink>
        <HeaderLink href={siteLinks.github} icon={Github}>
          GitHub
        </HeaderLink>
        <span className="mx-0.5 hidden h-4 w-px bg-line-soft sm:block" />
        <HeaderButton onClick={onShare} icon={Link2}>
          Share
        </HeaderButton>
        <HeaderButton onClick={onDownload} icon={Download}>
          Export
        </HeaderButton>
      </div>
    </div>
  );
}

function ExamplesSidebar({
  activeExampleId,
  onSelect,
}: {
  activeExampleId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-line-soft bg-surface-2/50 lg:col-span-2 xl:col-span-1">
      <div className="flex items-center justify-between border-b border-line-soft px-2.5 py-2">
        <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-ink-soft">
          Examples
        </span>
        <span className="rounded-full bg-background/60 px-1.5 py-0.5 font-mono text-[9px] text-ink-soft">
          {EXAMPLES.length}
        </span>
      </div>
      <div className="flex gap-1 overflow-x-auto p-1.5 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto">
        {EXAMPLES.map((example, index) => {
          const active = example.id === activeExampleId;

          return (
            <button
              key={example.id}
              type="button"
              onClick={() => onSelect(example.id)}
              title={example.blurb}
              aria-pressed={active}
              className={cn(
                "group flex min-w-[8.5rem] items-start gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors lg:min-w-0",
                active
                  ? "border-[#f4a261]/[0.35] bg-[#f4a261]/10"
                  : "border-transparent hover:bg-background/50"
              )}
            >
              <span
                className={cn(
                  "mt-px font-mono text-[9px] leading-4",
                  active ? "text-[#f4a261]" : "text-ink-soft/60"
                )}
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <span
                className={cn(
                  "block min-w-0 text-[11px] font-medium leading-4",
                  active
                    ? "text-foreground"
                    : "text-ink-soft group-hover:text-foreground"
                )}
              >
                {example.name}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

export function Playground() {
  const [activeExampleId, setActiveExampleId] = useState<string | null>(
    DEFAULT_EXAMPLE.id
  );
  const [source, setSource] = useState(DEFAULT_EXAMPLE.source);
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const [outputTab, setOutputTab] = useState<OutputTab>("sql");
  const [showProblems, setShowProblems] = useState(false);
  const [editorInstance, setEditorInstance] =
    useState<editor.IStandaloneCodeEditor | null>(null);
  const debouncedSource = useDebouncedValue(source, 180);
  const analysis = useMemo(() => analyze(debouncedSource), [debouncedSource]);
  const result = useMemo(
    () => compileFromAnalysis(analysis, dialect),
    [analysis, dialect]
  );
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const pending = source !== debouncedSource;

  const activeExample =
    EXAMPLES.find((example) => example.id === activeExampleId) ??
    DEFAULT_EXAMPLE;
  const dirty = activeExampleId === null || source !== activeExample.source;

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
    setEditorInstance(instance);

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

  const {
    errors,
    warnings,
    hasErrors,
    problemCount,
    output,
    outputFile,
    outputLanguage,
    downloadContent,
    outputLines,
  } = usePlaygroundOutput(result, outputTab, dialect);

  const copy = useCallback(async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(message);
    } catch {
      toast.error("Clipboard access was blocked");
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

  const share = useCallback(async () => {
    const payload = btoa(
      encodeURIComponent(JSON.stringify({ dialect, source }))
    );
    const url = `${window.location.origin}${window.location.pathname}#s=${payload}`;

    window.history.replaceState(null, "", `#s=${payload}`);
    await copy(url, "Share link copied");
  }, [copy, dialect, source]);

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

  return (
    <section className="mx-auto w-full max-w-[1800px] px-3 pb-10 pt-20 sm:px-4 md:px-6 lg:pt-24">
      <PlaygroundHeader onShare={share} onDownload={download} />

      <div className="grid grid-cols-1 gap-2.5 lg:h-[calc(100dvh-11.5rem)] lg:min-h-[620px] lg:grid-cols-12">
        <ExamplesSidebar
          activeExampleId={activeExampleId}
          onSelect={selectExample}
        />

        <EditorPane
          activeExampleId={activeExampleId}
          activeExample={activeExample}
          dirty={dirty}
          pending={pending}
          source={source}
          setSource={setSource}
          format={format}
          reset={reset}
          showProblems={showProblems}
          setShowProblems={setShowProblems}
          result={result}
          focusDiagnostic={focusDiagnostic}
          problemCount={problemCount}
          hasErrors={hasErrors}
          warnings={warnings}
          editorInstance={editorInstance}
          onMount={onMount}
        />

        <OutputPane
          output={output}
          outputFile={outputFile}
          outputLanguage={outputLanguage}
          outputLines={outputLines}
          pending={pending}
          hasErrors={hasErrors}
          warnings={warnings}
          outputTab={outputTab}
          setOutputTab={setOutputTab}
          dialect={dialect}
          setDialect={setDialect}
          copy={copy}
          download={download}
        />
      </div>
    </section>
  );
}

function HeaderLink({
  href,
  icon: Icon,
  children,
}: {
  href: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={typeof children === "string" ? children : undefined}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium text-ink-soft transition-colors hover:bg-background/60 hover:text-foreground"
    >
      <Icon className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{children}</span>
    </a>
  );
}

function HeaderButton({
  onClick,
  icon: Icon,
  children,
}: {
  onClick: () => void;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={typeof children === "string" ? children : undefined}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium text-ink-soft transition-colors hover:bg-background/60 hover:text-foreground"
    >
      <Icon className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{children}</span>
    </button>
  );
}

function ToolbarButton({
  onClick,
  icon: Icon,
  label,
  hideLabel,
}: {
  onClick: () => void;
  icon: LucideIcon;
  label: string;
  hideLabel?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="inline-flex items-center gap-1 rounded-md border border-transparent px-1.5 py-1 text-[9px] font-medium text-ink-soft transition-colors hover:border-line-soft hover:bg-background/50 hover:text-foreground"
    >
      <Icon className="h-3.5 w-3.5" />
      {!hideLabel && <span className="hidden sm:inline">{label}</span>}
    </button>
  );
}
