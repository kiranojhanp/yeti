import {
  CompletionItemKind,
  CompletionItemTag,
  type CompletionItem,
  type Range,
} from "vscode-languageserver/node";
import { YetiParser } from "@yeti-org/parse";
import type { Namespace } from "@yeti-org/parse";
import { wordAt } from "./symbols";

const ATTRIBUTES = [
  "pk",
  "unique",
  "default",
  "fk",
  "index",
  "primary_key",
  "check",
  "note",
  "map",
  "not_null",
  "null",
  "renamed_from",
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

const TYPES = [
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
  "timestamp",
  "timestamptz",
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
];

const KEYWORDS = [
  "namespace",
  "entity",
  "enum",
  "partial",
  "type",
  "view",
  "ref",
];

export function getCompletions(
  source: string,
  line: number,
  character: number,
  parsedAst?: Namespace[]
): CompletionItem[] {
  const astOf = () => parsedAst ?? new YetiParser(source).parse().ast;
  const offset = offsetAt(source, line, character);
  const word = wordAt(source, offset);
  const range = word
    ? rangeAt(source, word.start, word.end)
    : { start: { line, character }, end: { line, character } };
  const before = source.slice(0, word ? word.start : offset);
  const items = new Map<string, CompletionItem>();

  const add = (
    label: string,
    kind: CompletionItemKind,
    detail?: string,
    deprecated = false
  ) => {
    if (items.has(label)) return;
    items.set(label, {
      label,
      kind,
      detail,
      tags: deprecated ? [CompletionItemTag.Deprecated] : undefined,
      textEdit: { range, newText: label },
    });
  };

  if (/@\s*$/.test(before)) {
    for (const attribute of ATTRIBUTES) {
      add(
        attribute,
        CompletionItemKind.Keyword,
        `@${attribute}`,
        attribute === "fk"
      );
    }
    return [...items.values()];
  }

  if (/~\s*$/.test(before)) {
    // The parser always materializes partials; the fallback is defensive.
    /* v8 ignore start */
    for (const namespace of astOf()) {
      for (const partial of namespace.partials ?? []) {
        /* v8 ignore stop */
        add(partial.name, CompletionItemKind.Module, "Partial");
      }
    }

    return [...items.values()];
  }

  if (/@fk\([^)]*>\s*$/.test(before)) {
    for (const namespace of astOf()) {
      for (const entity of namespace.entities) {
        for (const field of entity.fields) {
          add(
            `${entity.name}.${field.name}`,
            CompletionItemKind.Reference,
            "Same namespace"
          );
          add(
            `${namespace.name}.${entity.name}.${field.name}`,
            CompletionItemKind.Reference,
            "Qualified reference"
          );
        }
      }
    }

    return [...items.values()];
  }

  for (const keyword of KEYWORDS) {
    add(keyword, CompletionItemKind.Keyword);
  }
  for (const type of TYPES) {
    add(type, CompletionItemKind.TypeParameter);
  }
  for (const attribute of ATTRIBUTES) {
    add(`@${attribute}`, CompletionItemKind.Keyword);
  }

  for (const namespace of astOf()) {
    for (const enumDef of namespace.enums) {
      add(enumDef.name, CompletionItemKind.Enum);
      for (const value of enumDef.values) {
        add(value, CompletionItemKind.EnumMember);
      }
    }
    // The parser always materializes views; the fallback is defensive.
    /* v8 ignore start */
    for (const view of namespace.views ?? []) {
      /* v8 ignore stop */
      add(view.name, CompletionItemKind.Interface, "View");
      for (const field of view.fields) {
        add(field.name, CompletionItemKind.Field);
      }
    }
    // The parser always materializes type declarations; fallback is defensive.
    /* v8 ignore start */
    for (const type of namespace.types ?? []) {
      /* v8 ignore stop */
      add(type.name, CompletionItemKind.TypeParameter, "Declared type");
      if (type.kind === "composite") {
        for (const field of type.fields) {
          add(field.name, CompletionItemKind.Field);
        }
      }
    }
    // The parser always materializes partials; the fallback is defensive.
    /* v8 ignore start */
    for (const partial of namespace.partials ?? []) {
      /* v8 ignore stop */
      add(partial.name, CompletionItemKind.Module, "Partial");
      for (const field of partial.fields) {
        add(field.name, CompletionItemKind.Field);
      }
    }
    for (const entity of namespace.entities) {
      add(entity.name, CompletionItemKind.Class);
      for (const field of entity.fields) {
        add(field.name, CompletionItemKind.Field);
      }
    }
  }

  return [...items.values()];
}

function offsetAt(source: string, line: number, character: number): number {
  const lines = source.split("\n");
  let offset = 0;

  for (let index = 0; index < line; index += 1) {
    offset += (lines[index] ?? "").length + 1;
  }

  return offset + character;
}

function rangeAt(source: string, start: number, end: number): Range {
  return {
    start: positionAt(source, start),
    end: positionAt(source, end),
  };
}

function positionAt(
  source: string,
  offset: number
): { line: number; character: number } {
  const lines = source.slice(0, offset).split("\n");
  return {
    line: lines.length - 1,
    /* v8 ignore start */
    character: (lines[lines.length - 1] ?? "").length,
    /* v8 ignore stop */
  };
}
