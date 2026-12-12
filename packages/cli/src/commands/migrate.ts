import { formatAst } from "@yeti-org/format";
import {
  getEntityAttributes,
  parseColumnTuple,
  parseCompositeReference,
  splitAttributeParams,
  YetiParser,
} from "@yeti-org/parse";
import type {
  AttributeParamKind,
  Entity,
  Field,
  Location,
  Namespace,
  Ref,
  YetiError,
} from "@yeti-org/parse";

export type MigrationSkipReason =
  | "through-unsupported"
  | "logical-only"
  | "comment"
  | "unresolved-target"
  | "ambiguous-property"
  | "unsupported-relation";

export interface MigrationSkip {
  reason: MigrationSkipReason;
  message: string;
  loc?: Location;
}

export interface MigrationState {
  migrated: number;
  skipped: MigrationSkip[];
}

export interface MigrationResult {
  ok: boolean;
  code: string;
  changed: boolean;
  migrated: number;
  skipped: MigrationSkip[];
  errors: YetiError[];
}

const IMPORT_PATTERN =
  /^\s*(?:use\s+\*\s+from|import)\s+['"]([^'"]+)['"]\s*(?:#.*)?$/;

const SINGLE_REFERENCE =
  /^>\s*[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){1,2}$/;

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Rewrite legacy relationship syntax as top-level refs in one source string.
 * The source is parsed without loading imports; the import lines are preserved
 * verbatim and re-added in front of the formatted output.
 */
export function migrateSource(source: string): MigrationResult {
  const imports: string[] = [];
  const stripped = source
    .split(/\r?\n/)
    .map((line) => {
      const match = line.match(IMPORT_PATTERN);
      if (!match) return line;
      imports.push(`use * from '${match[1]}'`);
      return "";
    })
    .join("\n");

  const parsed = new YetiParser(stripped).parse();

  if (parsed.errors.length > 0) {
    return {
      ok: false,
      code: source,
      changed: false,
      migrated: 0,
      skipped: [],
      errors: parsed.errors,
    };
  }

  const state: MigrationState = { migrated: 0, skipped: [] };

  for (const namespace of parsed.ast) {
    migrateCompositeForeignKeys(namespace, state);
    migrateInlineForeignKeys(namespace, state);
  }

  const body = formatAst(parsed.ast);

  if (imports.length === 0 && body === "") {
    return {
      ok: true,
      code: "",
      changed: source !== "",
      migrated: state.migrated,
      skipped: state.skipped,
      errors: [],
    };
  }

  const prefix = imports.length > 0 ? `${imports.join("\n")}\n\n` : "";
  const code = `${prefix}${body}`.replace(/\s+$/, "") + "\n";

  return {
    ok: true,
    code,
    changed: code !== source,
    migrated: state.migrated,
    skipped: state.skipped,
    errors: [],
  };
}

function migrateCompositeForeignKeys(
  namespace: Namespace,
  state: MigrationState
): void {
  for (const entity of namespace.entities) {
    for (const attribute of getEntityAttributes(entity)) {
      if (attribute.name.toLowerCase() !== "fk") continue;

      const reference = attribute.params.find(
        (param) => parseCompositeReference(param) !== undefined
      );
      if (!reference) continue;

      const parsed = parseCompositeReference(reference)!;
      const localTuple = attribute.params.find(
        (param) => param.trim().startsWith("(") && param.trim().endsWith(")")
      );
      const localColumns = localTuple
        ? (parseColumnTuple(localTuple) ?? parsed.columns)
        : parsed.columns;

      const options = attribute.params.filter(
        (param) => param !== reference && param !== localTuple
      );
      const unique = isUniqueTuple(entity, localColumns);
      const local = { table: entity.name, columns: localColumns };
      const remote = {
        namespace: parsed.namespace,
        table: parsed.table,
        columns: parsed.columns,
      };

      const ref: Ref = {
        operator: unique ? "-" : ">",
        left: unique ? remote : local,
        right: unique ? local : remote,
        attributes:
          options.length > 0
            ? [
                {
                  name: "ref",
                  params: options,
                  paramKinds: options.map(
                    () => "keyValue" as AttributeParamKind
                  ),
                },
              ]
            : undefined,
      };

      entity.attributes = (entity.attributes ?? []).filter(
        (candidate) => candidate !== attribute
      );
      entity.bodyAttributes = (entity.bodyAttributes ?? []).filter(
        (candidate) => candidate !== attribute
      );
      namespace.refs = [...(namespace.refs ?? []), ref];
      state.migrated += 1;
    }
  }
}

function migrateInlineForeignKeys(
  namespace: Namespace,
  state: MigrationState
): void {
  for (const entity of namespace.entities) {
    for (const field of entity.fields) {
      const attribute = field.attributes.find(
        (candidate) => candidate.name.toLowerCase() === "fk"
      );
      if (!attribute) continue;

      const reference = attribute.params.find((param) =>
        SINGLE_REFERENCE.test(param.trim())
      );
      if (!reference) continue;

      const parsed = parseSingleReference(reference);
      if (!parsed) {
        state.skipped.push({
          reason: "unresolved-target",
          message: `Cannot parse foreign key reference "${reference}" on "${entity.name}.${field.name}"`,
          loc: attribute.loc,
        });
        continue;
      }

      const options = attribute.params.filter((param) => param !== reference);
      const local = {
        table: entity.name,
        columns: [field.name],
      };
      const remote = {
        namespace: parsed.namespace,
        table: parsed.table,
        columns: [parsed.column],
      };
      const unique = isUniqueField(entity, field);
      const ref: Ref = {
        operator: unique ? "-" : ">",
        left: unique ? remote : local,
        right: unique ? local : remote,
        attributes:
          options.length > 0
            ? [
                {
                  name: "ref",
                  params: options,
                  paramKinds: options.map(
                    () => "keyValue" as AttributeParamKind
                  ),
                },
              ]
            : undefined,
      };

      field.attributes = field.attributes.filter(
        (candidate) => candidate !== attribute
      );
      namespace.refs = [...(namespace.refs ?? []), ref];
      state.migrated += 1;
    }
  }
}

function parseSingleReference(
  value: string
): { namespace?: string; table: string; column: string } | undefined {
  const parts = value
    .trim()
    .replace(/^>\s*/, "")
    .split(".");

  if (!parts.every((part) => IDENTIFIER.test(part))) return undefined;
  if (parts.length === 2) {
    return { table: parts[0]!, column: parts[1]! };
  }
  if (parts.length === 3) {
    return { namespace: parts[0]!, table: parts[1]!, column: parts[2]! };
  }
  return undefined;
}

function isUniqueField(entity: Entity, field: Field): boolean {
  if (
    field.attributes.some((attribute) => {
      const name = attribute.name.toLowerCase();
      return name === "pk" || name === "unique";
    })
  ) {
    return true;
  }

  return getEntityAttributes(entity).some((attribute) => {
    const name = attribute.name.toLowerCase();
    if (name !== "unique" && name !== "primary_key") return false;

    const { positional } = splitAttributeParams(attribute);
    return positional.length === 1 && positional[0] === field.name;
  });
}

function isUniqueTuple(entity: Entity, columns: string[]): boolean {
  const target = [...columns].sort();

  return getEntityAttributes(entity).some((attribute) => {
    const name = attribute.name.toLowerCase();
    if (name !== "unique" && name !== "primary_key") return false;

    const { positional } = splitAttributeParams(attribute);
    if (positional.length !== target.length) return false;

    return [...positional]
      .sort()
      .every((column, index) => column === target[index]);
  });
}
