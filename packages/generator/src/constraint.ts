import { splitAttributeParams } from "@yeti/parse";
import type { Attribute } from "@yeti/parse";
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
  };
}
