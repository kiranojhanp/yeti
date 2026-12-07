type TokenKind =
  | "keyword"
  | "type"
  | "annotation"
  | "identifier"
  | "number"
  | "comment"
  | "plain";

type CodeToken = {
  text: string;
  kind: TokenKind;
};

type CodeLine = {
  tokens: CodeToken[];
};

const rawYetiLines: CodeLine[] = [
  {
    tokens: [
      { text: "namespace", kind: "keyword" },
      { text: " todo_app", kind: "identifier" },
      { text: ":", kind: "plain" },
    ],
  },
  { tokens: [] },
  {
    tokens: [
      { text: "entity", kind: "keyword" },
      { text: " users", kind: "identifier" },
      { text: ":", kind: "plain" },
    ],
  },
  {
    tokens: [
      { text: "  id", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " serial", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@pk", kind: "annotation" },
    ],
  },
  {
    tokens: [
      { text: "  username", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " varchar", kind: "type" },
    ],
  },
  {
    tokens: [
      { text: "  email", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " varchar", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@unique", kind: "annotation" },
    ],
  },
  {
    tokens: [
      { text: "  created_at", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " timestamp", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@default", kind: "annotation" },
      { text: "(now())", kind: "plain" },
    ],
  },
  { tokens: [] },
  {
    tokens: [
      { text: "entity", kind: "keyword" },
      { text: " projects", kind: "identifier" },
      { text: ":", kind: "plain" },
    ],
  },
  {
    tokens: [
      { text: "  id", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " serial", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@pk", kind: "annotation" },
    ],
  },
  {
    tokens: [
      { text: "  owner_id", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " integer", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@fk", kind: "annotation" },
      { text: "(> users.id)", kind: "plain" },
    ],
  },
  {
    tokens: [
      { text: "  name", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " varchar", kind: "type" },
    ],
  },
  {
    tokens: [
      { text: "  visibility", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " varchar", kind: "type" },
    ],
  },
  {
    tokens: [
      { text: "  created_at", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " timestamp", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@default", kind: "annotation" },
      { text: "(now())", kind: "plain" },
    ],
  },
  { tokens: [] },
  {
    tokens: [
      { text: "entity", kind: "keyword" },
      { text: " tasks", kind: "identifier" },
      { text: ":", kind: "plain" },
    ],
  },
  {
    tokens: [
      { text: "  id", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " serial", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@pk", kind: "annotation" },
    ],
  },
  {
    tokens: [
      { text: "  project_id", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " integer", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@fk", kind: "annotation" },
      { text: "(> projects.id)", kind: "plain" },
    ],
  },
  {
    tokens: [
      { text: "  assignee_id", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " integer", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@fk", kind: "annotation" },
      { text: "(> users.id)", kind: "plain" },
    ],
  },
  {
    tokens: [
      { text: "  title", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " varchar", kind: "type" },
    ],
  },
  {
    tokens: [
      { text: "  description", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " text", kind: "type" },
    ],
  },
  {
    tokens: [
      { text: "  status", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " varchar", kind: "type" },
    ],
  },
  {
    tokens: [
      { text: "  created_at", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " timestamp", kind: "type" },
      { text: " ", kind: "plain" },
      { text: "@default", kind: "annotation" },
      { text: "(now())", kind: "plain" },
    ],
  },
  {
    tokens: [
      { text: "  due_date", kind: "identifier" },
      { text: ":", kind: "plain" },
      { text: " timestamp", kind: "type" },
    ],
  },
];

const yetiLines = rawYetiLines.map((line, index) => ({
  ...line,
  id: `line-${index}-${line.tokens.map((token) => `${token.kind}:${token.text}`).join("|")}`,
}));

export function SchemaSnippet() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line-soft bg-slate-950 shadow-[0_30px_80px_-50px_rgba(0,0,0,0.6)] md:rounded-3xl">
      <div className="relative max-h-[620px] overflow-hidden px-2 py-4 sm:px-4 sm:py-5">
        <div className="pointer-events-none absolute inset-y-0 left-0 w-10 border-r border-white/10 bg-white/[0.02] sm:w-12" />
        <div className="relative z-10 space-y-1 font-mono text-[11px] leading-6 sm:text-xs">
          {yetiLines.map((line, idx) => (
            <div key={line.id} className="group/line flex items-start">
              <span className="w-10 pr-3 text-right text-slate-500 transition group-hover/line:text-slate-300 sm:w-12">
                {idx + 1}
              </span>
              <span className="flex-1 whitespace-pre-wrap pl-1">
                {line.tokens.map((token, tokenIdx) => (
                  <span key={tokenIdx} className={tokenClassName(token.kind)}>
                    {token.text}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950 to-transparent" />
      </div>
    </div>
  );
}

function tokenClassName(kind: TokenKind): string {
  switch (kind) {
    case "keyword":
      return "text-cyan-300";
    case "type":
      return "text-orange-300";
    case "annotation":
      return "text-emerald-300";
    case "identifier":
      return "text-slate-100";
    case "number":
      return "text-fuchsia-300";
    case "comment":
      return "text-slate-500";
    default:
      return "text-slate-300";
  }
}
