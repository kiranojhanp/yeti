import { readFileSync, writeFileSync } from "node:fs";
import { formatAst } from "@yeti-org/format";
import {
  analyzeRelations,
  getEntityAttributes,
  parseColumnTuple,
  parseCompositeReference,
  resolveRelationships,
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
  RelationInfo,
  YetiError,
} from "@yeti-org/parse";
import { EXIT, formatDiagnostic, formatReadError } from "../errors";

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
  /** Fields a skipped relation is protecting from the FK passes. */
  claimed: Set<Field>;
}

export interface MigrationResult {
  ok: boolean;
  code: string;
  changed: boolean;
  migrated: number;
  skipped: MigrationSkip[];
  errors: YetiError[];
}

export interface MigrateOptions {
  write?: boolean;
  outFile?: string;
  json?: boolean;
}

export function runMigrate(
  file: string,
  options: MigrateOptions = {}
): number {
  if (options.write && options.outFile) {
    process.stderr.write("Cannot use --write with --out-file\n");
    return EXIT.USAGE;
  }

  let source: string;

  try {
    source = readFileSync(file, "utf8");
  } catch (error) {
    process.stderr.write(`${formatReadError(file, error)}\n`);
    return EXIT.USAGE;
  }

  const result = migrateSource(source);

  if (!result.ok) {
    if (options.json) {
      process.stdout.write(
        JSON.stringify({ ok: false, errors: result.errors }, null, 2) + "\n"
      );
    } else {
      for (const error of result.errors) {
        process.stderr.write(formatDiagnostic(file, error) + "\n");
      }
    }
    return EXIT.FINDINGS;
  }

  if (options.json) {
    process.stdout.write(
      JSON.stringify(
        {
          ok: true,
          code: result.code,
          changed: result.changed,
          migrated: result.migrated,
          skipped: result.skipped,
          errors: [],
        },
        null,
        2
      ) + "\n"
    );
    return EXIT.OK;
  }

  for (const skip of result.skipped) {
    process.stderr.write(
      formatDiagnostic(file, {
        message: skip.message,
        loc: skip.loc,
        severity: "warning",
        code: skip.reason,
      }) + "\n"
    );
  }

  if (options.write) {
    if (result.changed) writeFileSync(file, result.code, "utf8");
    process.stdout.write(
      `${file}: migrated ${result.migrated}, skipped ${result.skipped.length}\n`
    );
    return EXIT.OK;
  }

  if (options.outFile) {
    writeFileSync(options.outFile, result.code, "utf8");
    return EXIT.OK;
  }

  process.stdout.write(result.code);
  return EXIT.OK;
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

  const state: MigrationState = {
    migrated: 0,
    skipped: [],
    claimed: new Set(),
  };

  for (const namespace of parsed.ast) {
    migrateScalarRelationFields(namespace, state);
    migrateManyToMany(namespace, state);
    migrateCompositeForeignKeys(namespace, state);
    migrateInlineForeignKeys(namespace, state);
    cleanupRedundantRelationFields(namespace, state);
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

function migrateManyToMany(
  namespace: Namespace,
  state: MigrationState
): void {
  const relations = analyzeRelations(namespace);
  const removed = new Set<Field>();

  for (const entity of namespace.entities) {
    for (const field of [...entity.fields]) {
      if (removed.has(field)) continue;

      const relation = relations.get(field);
      if (!relation || !field.isArray) continue;

      if (relation.through) {
        state.skipped.push({
          reason: "through-unsupported",
          message: `Cannot migrate relation "${entity.name}.${field.name}" with through:`,
          loc: field.loc,
        });
        continue;
      }

      if (relation.kind !== "manyToMany") continue;

      const target = namespace.entities.find(
        (candidate) => candidate.name === relation.target
      );
      if (!target) {
        state.skipped.push({
          reason: "unsupported-relation",
          message: `Relation "${entity.name}.${field.name}" targets unknown entity "${relation.target}"`,
          loc: field.loc,
        });
        continue;
      }

      const paired = findPairedField(
        relations,
        target,
        entity.name,
        relation
      );

      if (hasComments(field) || (paired && hasComments(paired))) {
        state.skipped.push({
          reason: "comment",
          message: `Cannot move comments from many-to-many relation "${entity.name}.${field.name}" onto a ref`,
          loc: field.loc,
        });
        continue;
      }

      const leftPk = findPrimaryKey(entity);
      const rightPk = findPrimaryKey(target);

      if (!leftPk || !rightPk) {
        state.skipped.push({
          reason: "unsupported-relation",
          message: `Many-to-many relation "${entity.name}.${field.name}" needs single-column primary keys`,
          loc: field.loc,
        });
        continue;
      }

      const options = relation.map ? [`map: ${relation.map}`] : [];
      const ref: Ref = {
        operator: "<>",
        left: { table: entity.name, columns: [leftPk] },
        right: { table: target.name, columns: [rightPk] },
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

      entity.fields = entity.fields.filter((candidate) => candidate !== field);
      removed.add(field);

      if (paired) {
        target.fields = target.fields.filter(
          (candidate) => candidate !== paired
        );
        removed.add(paired);
      }

      namespace.refs = [...(namespace.refs ?? []), ref];
      state.migrated += 1;
    }
  }
}

function findPrimaryKey(entity: Entity): string | undefined {
  const field = entity.fields.find((candidate) =>
    candidate.attributes.some(
      (attribute) => attribute.name.toLowerCase() === "pk"
    )
  );
  if (field) return field.name;

  for (const attribute of getEntityAttributes(entity)) {
    if (attribute.name.toLowerCase() !== "primary_key") continue;
    const { positional } = splitAttributeParams(attribute);
    if (positional.length === 1) return positional[0];
  }

  return undefined;
}

function migrateScalarRelationFields(
  namespace: Namespace,
  state: MigrationState
): void {
  const relations = analyzeRelations(namespace);
  const removed = new Set<Field>();

  for (const entity of namespace.entities) {
    for (const field of [...entity.fields]) {
      if (removed.has(field)) continue;

      const relation = relations.get(field);
      if (!relation || relation.kind === "manyToMany" || field.isArray) continue;

      if (relation.through) {
        state.skipped.push({
          reason: "through-unsupported",
          message: `Cannot migrate relation "${entity.name}.${field.name}" with through:`,
          loc: field.loc,
        });
        continue;
      }

      if (hasComments(field)) {
        claimRelation(entity, field, relation, null, state);
        state.skipped.push({
          reason: "comment",
          message: `Cannot move comments from relation field "${entity.name}.${field.name}" onto a ref`,
          loc: field.loc,
        });
        continue;
      }

      const fkField = findBackingField(entity, field, relation);
      const fkAttr = fkField?.attributes.find(
        (attribute) => attribute.name.toLowerCase() === "fk"
      );

      if (!fkField || !fkAttr) {
        state.skipped.push({
          reason: "logical-only",
          message: `Relation "${entity.name}.${field.name}" has no backing foreign key`,
          loc: field.loc,
        });
        continue;
      }

      const reference = fkAttr.params.find((param) =>
        SINGLE_REFERENCE.test(param.trim())
      );
      const parsed = reference ? parseSingleReference(reference) : undefined;

      if (!parsed) {
        claimRelation(entity, field, relation, null, state);
        state.skipped.push({
          reason: "unsupported-relation",
          message: `Relation "${entity.name}.${field.name}" does not use a single-column foreign key`,
          loc: field.loc,
        });
        continue;
      }

      const target = namespace.entities.find(
        (candidate) => candidate.name === relation.target
      );
      const paired = target
        ? findPairedField(relations, target, entity.name, relation)
        : undefined;

      if (paired && hasComments(paired)) {
        claimRelation(entity, field, relation, paired, state);
        state.skipped.push({
          reason: "comment",
          message: `Cannot move comments from relation field "${target?.name}.${paired.name}" onto a ref`,
          loc: paired.loc,
        });
        continue;
      }

      const options = relationOptions(
        fkAttr.params.filter((param) => param !== reference),
        relation,
        field.name,
        paired?.name
      );
      const unique = isUniqueField(entity, fkField);
      const local = { table: entity.name, columns: [fkField.name] };
      const remote = {
        namespace: parsed.namespace,
        table: parsed.table,
        columns: [parsed.column],
      };
      const ref: Ref = {
        operator: unique ? "-" : ">",
        left: unique ? remote : local,
        right: unique ? local : remote,
        attributes: [
          {
            name: "ref",
            params: options,
            paramKinds: options.map(() => "keyValue" as AttributeParamKind),
          },
        ],
      };

      fkField.attributes = fkField.attributes.filter(
        (attribute) => attribute !== fkAttr
      );
      entity.fields = entity.fields.filter((candidate) => candidate !== field);
      removed.add(field);
      state.claimed.add(field);
      state.claimed.add(fkField);

      if (paired && target) {
        target.fields = target.fields.filter(
          (candidate) => candidate !== paired
        );
        removed.add(paired);
        state.claimed.add(paired);
      }

      namespace.refs = [...(namespace.refs ?? []), ref];
      state.migrated += 1;
    }
  }
}

function claimRelation(
  entity: Entity,
  field: Field,
  relation: RelationInfo,
  paired: Field | null,
  state: MigrationState
): void {
  const fkField = findBackingField(entity, field, relation);
  state.claimed.add(field);
  if (fkField) state.claimed.add(fkField);
  if (paired) state.claimed.add(paired);
}

function findBackingField(
  entity: Entity,
  field: Field,
  relation: RelationInfo
): Field | undefined {
  const name = relation.from ?? `${field.name}_id`;
  return entity.fields.find((candidate) => candidate.name === name);
}

function findPairedField(
  relations: Map<Field, RelationInfo>,
  target: Entity,
  sourceEntity: string,
  relation: RelationInfo
): Field | undefined {
  for (const candidate of target.fields) {
    if (!candidate.isArray) continue;

    const paired = relations.get(candidate);
    if (!paired || paired.target !== sourceEntity) continue;
    if (relation.name) {
      if (paired.name?.toLowerCase() === relation.name.toLowerCase()) {
        return candidate;
      }
      continue;
    }
    if (paired.kind === relation.kind) return candidate;
  }

  return undefined;
}

function relationOptions(
  base: string[],
  relation: RelationInfo,
  forward: string,
  inverse?: string
): string[] {
  const overridesDdl = relation.from !== undefined;
  const overridden = new Set<string>();
  if (overridesDdl && relation.map) overridden.add("map");
  if (overridesDdl && relation.onDelete) overridden.add("ondelete");
  if (overridesDdl && relation.onUpdate) overridden.add("onupdate");

  const kept = base.filter((param) => {
    const match = param.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:/);
    return !match || !overridden.has(match[1]!.toLowerCase());
  });

  const options = [`as: ${forward}`];
  if (inverse) options.push(`inverse: ${inverse}`);
  options.push(...kept);
  if (overridesDdl && relation.map) options.push(`map: ${relation.map}`);
  if (overridesDdl && relation.onDelete) {
    options.push(`onDelete: ${relation.onDelete}`);
  }
  if (overridesDdl && relation.onUpdate) {
    options.push(`onUpdate: ${relation.onUpdate}`);
  }
  return options;
}

function hasComments(field: Field): boolean {
  return Boolean(
    field.docComment ||
      field.trailingComment ||
      (field.comments?.length ?? 0) > 0
  );
}

function cleanupRedundantRelationFields(
  namespace: Namespace,
  state: MigrationState
): void {
  const relations = analyzeRelations(namespace);
  const remaining = namespace.entities.flatMap((entity) =>
    entity.fields.filter((field) => relations.has(field))
  );
  if (remaining.length === 0) return;

  const copy: Namespace = {
    ...namespace,
    entities: namespace.entities.map((entity) => ({
      ...entity,
      fields: entity.fields.filter((field) => !relations.has(field)),
    })),
  };
  const refProperties = resolveRelationships([copy])
    .relationships.flatMap((relationship) => relationship.properties)
    .filter(
      (property) =>
        property.namespace === namespace.name && property.origin === "ref"
    );

  const namesByEntity = new Map<string, Set<string>>();
  for (const property of refProperties) {
    const names = namesByEntity.get(property.entity) ?? new Set<string>();
    names.add(property.name);
    namesByEntity.set(property.entity, names);
  }

  for (const entity of namespace.entities) {
    for (const field of [...entity.fields]) {
      if (!relations.has(field)) continue;
      if (state.claimed.has(field)) continue;

      if (namesByEntity.get(entity.name)?.has(field.name)) {
        if (hasComments(field)) {
          state.skipped.push({
            reason: "comment",
            message: `Cannot remove commented relation field "${entity.name}.${field.name}"`,
            loc: field.loc,
          });
          continue;
        }
        entity.fields = entity.fields.filter(
          (candidate) => candidate !== field
        );
        continue;
      }

      state.skipped.push({
        reason: "logical-only",
        message: `Relation "${entity.name}.${field.name}" has no backing foreign key`,
        loc: field.loc,
      });
    }
  }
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
      if (state.claimed.has(field)) continue;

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
