import type { Location, Namespace, YetiError } from "@yeti/parse";

export interface Diagnostic extends YetiError {
  quickFix?: {
    title: string;
    replacement: string;
  };
}

export const KNOWN_ATTRIBUTES = new Set([
  "pk",
  "unique",
  "default",
  "fk",
  "index",
  "primary_key",
  "check",
  "note",
  "map",
  "renamed_from",
  "not_null",
  "null",
  "updated_at",
  "updatedat",
  "on_create",
  "oncreate",
  "on_update",
  "onupdate",
  "relation",
  "manytomany",
  "length",
  "email",
  "url",
  "uuid",
  "regex",
  "startsWith",
  "startswith",
  "starts_with",
  "endsWith",
  "endswith",
  "ends_with",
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
]);

/**
 * Common PostgreSQL and SQLite type names. Unknown types are warnings rather
 * than errors so native/custom types still pass validation.
 */
export const KNOWN_TYPES = new Set([
  "serial",
  "bigserial",
  "smallserial",
  "integer",
  "int",
  "bigint",
  "smallint",
  "int2",
  "int4",
  "int8",
  "varchar",
  "string",
  "text",
  "char",
  "bpchar",
  "timestamp",
  "datetime",
  "timestamptz",
  "date",
  "time",
  "interval",
  "boolean",
  "bool",
  "float",
  "float4",
  "float8",
  "real",
  "double",
  "decimal",
  "numeric",
  "money",
  "json",
  "jsonb",
  "uuid",
  "bytea",
  "blob",
  "inet",
  "cidr",
  "macaddr",
  "tsvector",
  "xml",
  "point",
]);

export function diagnostic(
  code: string,
  message: string,
  severity: "error" | "warning" = "error",
  loc?: Location
): Diagnostic {
  return { code, message, severity, loc };
}

export function findEnum(namespace: Namespace, name: string) {
  return namespace.enums.find(
    (enumDef) => enumDef.name.toLowerCase() === name.toLowerCase()
  );
}

export function parseReference(
  reference: string
): { namespace?: string; table: string; column: string } | null {
  const match = reference.match(
    /^>\s*([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){1,2})$/
  );
  if (!match) return null;

  const parts = match[1].split(".");
  return parts.length === 3
    ? { namespace: parts[0], table: parts[1], column: parts[2] }
    : { table: parts[0], column: parts[1] };
}

export function normalizeReferentialAction(value: string): string | null {
  const normalized = value.toLowerCase().replace(/[\s_]+/g, "");
  const actions: Record<string, string> = {
    cascade: "CASCADE",
    restrict: "RESTRICT",
    setnull: "SET NULL",
    setdefault: "SET DEFAULT",
    noaction: "NO ACTION",
  };

  return actions[normalized] ?? null;
}
