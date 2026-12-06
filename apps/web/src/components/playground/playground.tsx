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
  YETI_TYPES,
  yetiLanguage,
  yetiLanguageConfiguration,
  yetiMonarchLanguage,
} from "@yeti/monaco";
import type { YetiError } from "@yeti/parse";
import {
  Check,
  CircleAlert,
  Copy,
  Download,
  Link2,
  RotateCcw,
  TriangleAlert,
  Wand2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { compile, DIALECTS, isDialect, type Dialect } from "./compile";
import { sampleSchema } from "./sample";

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
            ...["namespace", "entity", "enum"].map((keyword) => ({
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
      { token: "number", foreground: "e9c46a" },
      { token: "operator", foreground: "b8a9c9" },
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
  fontSize: 14,
  lineHeight: 22,
  fontFamily:
    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
  padding: { top: 16, bottom: 16 },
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
    verticalScrollbarSize: 10,
    horizontalScrollbarSize: 10,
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

export function Playground() {
  const [source, setSource] = useState(sampleSchema);
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const [outputTab, setOutputTab] = useState<OutputTab>("sql");
  const debouncedSource = useDebouncedValue(source, 180);
  const result = useMemo(
    () => compile(debouncedSource, dialect),
    [debouncedSource, dialect]
  );
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const pending = source !== debouncedSource;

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
      }
      if (isDialect(payload.dialect)) {
        setDialect(payload.dialect);
      }
    });

    return () => cancelAnimationFrame(frame);
  }, []);

  const errors = result.diagnostics.filter(
    (diagnostic) => diagnostic.severity === "error"
  );
  const warnings = result.diagnostics.filter(
    (diagnostic) => diagnostic.severity === "warning"
  );
  const hasErrors = errors.length > 0;
  const dialectInfo =
    DIALECTS.find((candidate) => candidate.id === dialect) ?? DIALECTS[0];

  const output =
    outputTab === "sql"
      ? result.sql ||
        (hasErrors
          ? "-- Fix the errors below to generate SQL."
          : "-- Your schema is empty.")
      : outputTab === "ast"
        ? JSON.stringify(result.ast, null, 2)
        : outputTab === "types"
          ? result.types ||
            (hasErrors
              ? "// Fix the errors below to generate TypeScript types."
              : "// Your schema is empty.")
          : result.zod ||
            (hasErrors
              ? "// Fix the errors below to generate Zod schemas."
              : "// Your schema is empty.");

  const outputFile =
    outputTab === "sql"
      ? dialectInfo.file
      : outputTab === "ast"
        ? "ast.json"
        : outputTab === "types"
          ? "types.ts"
          : "schemas.ts";
  const outputLanguage =
    outputTab === "sql" ? "sql" : outputTab === "ast" ? "json" : "typescript";
  const downloadContent =
    outputTab === "sql"
      ? result.sql
      : outputTab === "ast"
        ? JSON.stringify(result.ast, null, 2)
        : outputTab === "types"
          ? result.types
          : result.zod;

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

  const reset = useCallback(() => {
    setSource(sampleSchema);
    setDialect("postgres");
    setOutputTab("sql");
    window.history.replaceState(null, "", window.location.pathname);
    toast.success("Sample restored");
  }, []);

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
    <section className="mx-auto w-full max-w-[1600px] px-4 pb-12 pt-24 sm:px-6 md:px-10 md:pt-28 lg:px-12">
      <div className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="section-label mb-3 inline-block">
            <span className="section-label-text">Playground</span>
          </div>
          <h1 className="font-serif text-4xl leading-none tracking-tight sm:text-5xl md:text-6xl">
            Write schema.{" "}
            <em className="premium-gradient-hero italic">Ship SQL.</em>
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft sm:text-base">
            Edit a Yeti schema and watch DDL for PostgreSQL, MySQL, SQLite, or
            SQL Server render live. Diagnostics update as you type.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="SQL dialect"
          className="flex flex-wrap gap-1 self-start rounded-full border border-line-soft bg-background/40 p-1 lg:self-auto"
        >
          {DIALECTS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={dialect === option.id}
              onClick={() => setDialect(option.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                dialect === option.id
                  ? "bg-foreground text-background"
                  : "text-ink-soft hover:text-foreground"
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-line-soft bg-surface-2/60 shadow-[0_30px_90px_-70px_rgba(0,0,0,0.95)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-4 py-2.5">
            <div className="flex items-center gap-2.5 text-xs text-ink-soft">
              <span className="flex gap-1">
                <span className="h-2 w-2 rounded-full bg-red-400/70" />
                <span className="h-2 w-2 rounded-full bg-amber-300/70" />
                <span className="h-2 w-2 rounded-full bg-emerald-400/70" />
              </span>
              <span className="font-mono">schema.yeti</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ActionButton onClick={format} title="Format schema">
                <Wand2 className="h-3.5 w-3.5" />
                Format
              </ActionButton>
              <ActionButton onClick={reset} title="Restore the sample schema">
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </ActionButton>
            </div>
          </div>
          <div className="h-[58vh] min-h-[440px] lg:h-[66vh]">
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
        </div>

        <div className="overflow-hidden rounded-2xl border border-line-soft bg-surface-2/60 shadow-[0_30px_90px_-70px_rgba(0,0,0,0.95)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-4 py-2.5">
            <div className="flex items-center gap-2.5 text-xs text-ink-soft">
              <Sparkles
                className={cn(
                  "h-3.5 w-3.5",
                  hasErrors
                    ? "text-red-300"
                    : warnings.length > 0
                      ? "text-amber-300"
                      : "text-emerald-300"
                )}
              />
              <span className="font-mono">{outputFile}</span>
              {pending && (
                <span className="text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                  generating
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex rounded-full border border-line-soft p-0.5">
                {OUTPUT_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOutputTab(tab.id)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide transition-colors",
                      outputTab === tab.id
                        ? "bg-foreground text-background"
                        : "text-ink-soft hover:text-foreground"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <ActionButton onClick={share} title="Copy a shareable link">
                <Link2 className="h-3.5 w-3.5" />
                Share
              </ActionButton>
              <ActionButton
                onClick={download}
                title="Download the current output"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </ActionButton>
              <ActionButton
                onClick={() => copy(output, "Output copied")}
                title="Copy output"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </ActionButton>
            </div>
          </div>
          <div className="h-[58vh] min-h-[440px] lg:h-[66vh]">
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
                renderLineHighlight: "none",
                lineNumbersMinChars: 4,
              }}
            />
          </div>
        </div>
      </div>

      <section className="mt-4 overflow-hidden rounded-2xl border border-line-soft bg-surface-2/60">
        <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-2.5">
          <span className="text-[11px] font-medium uppercase tracking-[0.2em] text-ink-soft">
            Diagnostics
          </span>
          <span
            className={cn(
              "text-xs",
              hasErrors
                ? "text-red-300"
                : warnings.length > 0
                  ? "text-amber-300"
                  : "text-emerald-300"
            )}
          >
            {hasErrors
              ? `${errors.length} error${errors.length === 1 ? "" : "s"}`
              : warnings.length > 0
                ? `${warnings.length} warning${warnings.length === 1 ? "" : "s"}`
                : "No problems"}
          </span>
        </div>

        {result.diagnostics.length === 0 ? (
          <div className="flex items-center gap-2 px-4 py-4 text-sm text-ink-soft">
            <Check className="h-4 w-4 text-emerald-300" />
            Schema parses and validates cleanly.
          </div>
        ) : (
          <ul className="max-h-56 divide-y divide-line-soft/70 overflow-auto">
            {result.diagnostics.map((diagnostic, index) => (
              <li key={`${diagnostic.code ?? "diag"}-${index}`}>
                <button
                  type="button"
                  onClick={() => focusDiagnostic(diagnostic)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-background/40"
                >
                  {diagnostic.severity === "error" ? (
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
                  ) : (
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-foreground">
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
        )}
      </section>
    </section>
  );
}

function ActionButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="inline-flex items-center gap-1.5 rounded-full border border-line-soft bg-background/50 px-2.5 py-1.5 text-[11px] font-medium text-ink-soft transition-colors hover:border-foreground/20 hover:text-foreground"
    >
      {children}
    </button>
  );
}
