export interface MonacoLanguageDefinition {
  id: string;
  extensions: string[];
  aliases: string[];
  mimetype: string;
}

export type MonarchRule =
  | [RegExp, string]
  | [RegExp, string, string]
  | { include: string };

export interface MonarchLanguage {
  defaultToken: string;
  tokenPostfix: string;
  keywords: string[];
  typeKeywords: string[];
  attributes: string[];
  constants: string[];
  tokenizer: Record<string, MonarchRule[]>;
}

export const yetiLanguage: MonacoLanguageDefinition = {
  id: "yeti",
  extensions: [".yeti"],
  aliases: ["Yeti", "yeti"],
  mimetype: "text/x-yeti",
};

export const YETI_KEYWORDS = [
  "namespace",
  "entity",
  "enum",
  "partial",
  "type",
  "view",
  "ref",
];

export const YETI_TYPES = [
  "serial",
  "bigserial",
  "smallserial",
  "integer",
  "int",
  "bigint",
  "smallint",
  "varchar",
  "string",
  "text",
  "char",
  "bpchar",
  "timestamp",
  "timestamptz",
  "datetime",
  "date",
  "time",
  "boolean",
  "bool",
  "float",
  "real",
  "double",
  "decimal",
  "numeric",
  "json",
  "jsonb",
  "uuid",
  "bytea",
  "blob",
  "money",
  "xml",
  "inet",
  "cidr",
  "macaddr",
  "tsvector",
  "interval",
];

export const YETI_ATTRIBUTES = [
  "pk",
  "unique",
  "index",
  "fk",
  "default",
  "note",
  "map",
  "primary_key",
  "check",
  "renamed_from",
  "not_null",
  "null",
  "updated_at",
  "on_create",
  "on_update",
  "relation",
  "updatedAt",
  "onCreate",
  "onUpdate",
  "db.Text",
  "db.VarChar",
  "db.Char",
  "db.Uuid",
  "db.Timestamp",
  "db.Timestamptz",
  "db.Decimal",
  "db.Json",
  "db.JsonB",
  "db.Int",
  "db.BigInt",
  "db.Boolean",
  "db.NVarChar",
  "db.NChar",
  "db.DateTime2",
  "db.UniqueIdentifier",
  "db.ByteA",
  "db.Blob",
  "length",
  "email",
  "url",
  "uuid",
  "regex",
  "startsWith",
  "endsWith",
  "contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "trim",
  "lower",
  "upper",
  "date",
  "time",
  "datetime",
  "phone",
  "min",
  "max",
  "between",
  "positive",
  "negative",
  "nonnegative",
  "nonpositive",
  "int",
  "multipleOf",
  "in",
  "notIn",
  "notBlank",
  "noWhitespace",
  "equals",
  "minItems",
  "maxItems",
  "nonEmpty",
  "past",
  "future",
  "pastOrPresent",
  "futureOrPresent",
  "beforeDate",
  "afterDate",
  "slug",
  "hostname",
  "ipv4",
  "ipv6",
  "json",
  "base64",
  "hex",
  "semver",
  "lowercase",
  "uppercase",
  "equalsField",
  "compareField",
  "afterField",
  "beforeField",
  "requiredIf",
  "exactlyOneOf",
  "atLeastOneOf",
];

function wordPattern(words: string[]): RegExp {
  return new RegExp(`\\b(?:${words.join("|")})\\b`);
}

export const yetiMonarchLanguage: MonarchLanguage = {
  defaultToken: "",
  tokenPostfix: ".yeti",
  keywords: YETI_KEYWORDS,
  typeKeywords: YETI_TYPES,
  attributes: YETI_ATTRIBUTES,
  constants: ["true", "false", "null"],
  tokenizer: {
    root: [
      [/#.*$/, "comment"],
      [wordPattern(YETI_KEYWORDS), "keyword"],
      [wordPattern(["true", "false", "null"]), "keyword.constant"],
      [/@[A-Za-z_][A-Za-z0-9_.]*/, "annotation"],
      [/\b(onDelete|onUpdate)\b(?=\s*:)/, "key"],
      [wordPattern(YETI_TYPES), "type"],
      [/[A-Za-z_][A-Za-z0-9_]*(?=\s*:)/, "type.identifier"],
      [/[A-Za-z_][A-Za-z0-9_]*/, "identifier"],
      [/'([^'\\]|\\.)*'/, "string"],
      [/"([^"\\]|\\.)*"/, "string"],
      [/\d+(\.\d+)?/, "number"],
      [/[{}()[\]]/, "@brackets"],
      [/[<>]/, "operator"],
      [/[,:]/, "delimiter"],
      [/\s+/, "white"],
    ],
  },
};

export const yetiLanguageConfiguration = {
  comments: {
    lineComment: "#",
  },
  brackets: [
    ["{", "}"],
    ["[", "]"],
    ["(", ")"],
  ],
  autoClosingPairs: [
    { open: "{", close: "}" },
    { open: "[", close: "]" },
    { open: "(", close: ")" },
    { open: "'", close: "'" },
    { open: '"', close: '"' },
  ],
  surroundingPairs: [
    { open: "{", close: "}" },
    { open: "[", close: "]" },
    { open: "(", close: ")" },
    { open: "'", close: "'" },
    { open: '"', close: '"' },
  ],
  indentationRules: {
    increaseIndentPattern: /^\s*(namespace|entity|enum)\b.*:\s*$/,
    decreaseIndentPattern: /^\s*$/,
  },
};
