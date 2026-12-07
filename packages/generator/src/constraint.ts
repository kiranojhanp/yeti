import { splitAttributeParams } from "@yeti-org/parse";
import type { Attribute } from "@yeti-org/parse";
import type { IndexOptions } from "./types";

export function constraintName(attr: Attribute): string | undefined {
  const { options } = splitAttributeParams(attr);
  return options.map ?? options.name;
}

export function namedConstraint(
  attr: Attribute,
  sql: string,
  quote: (identifier: string) => string
): string {
  const name = constraintName(attr);
  return name ? `CONSTRAINT ${quote(name)} ${sql}` : sql;
}

export function indexOptions(attr: Attribute): IndexOptions {
  const { options } = splitAttributeParams(attr);
  const sort = options.sort?.toLowerCase();

  return {
    name: options.map ?? options.name,
    type: options.type,
    sort: sort === "asc" || sort === "desc" ? sort : undefined,
    length: options.length ? Number(options.length) : undefined,
    clustered:
      options.clustered === undefined
        ? undefined
        : options.clustered === "true",
    where: options.where || undefined,
    fulltext:
      options.fulltext === undefined ? undefined : options.fulltext === "true",
    language: options.language || undefined,
  };
}

export function unwrapDbGenerated(value: string): string | undefined {
  const match = value.trim().match(/^dbgenerated\(([\s\S]*)\)$/i);
  const expression = match?.[1]?.trim();
  return expression ? expression : undefined;
}

export function isAutoincrement(value: string): boolean {
  return value.trim().toLowerCase() === "autoincrement()";
}

export function isApplicationDefault(value: string): boolean {
  return /^(cuid|nanoid|ulid)\s*\(/i.test(value.trim());
}
