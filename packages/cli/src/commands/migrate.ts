import { readFileSync, writeFileSync } from "node:fs";
import { formatAst, splitImports } from "@yeti-org/format";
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
  /** Fields that are claimed by a migration or a skip and must not be touched again. */
  claimed: Set<Field>;
  /** Fields already reported, to avoid duplicate skip messages. */
  reported: Set<Field>;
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

export function runMigrate(file: string, options: MigrateOptions = {}): number {
  if (options.write && options.outFile) {
    process.stderr.write("Cannot use --write with --out-file\n");
    return EXIT.USAGE;
  }

  if (options.json && (options.write || options.outFile)) {
    process.stderr.write("Cannot use --json with --write or --out-file\n");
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
    process.stderr.write(
      `${file}: migrated ${result.migrated}, skipped ${result.skipped.length}\n`
    );
    return EXIT.OK;
  }

  process.stderr.write(
    `${file}: migrated ${result.migrated}, skipped ${result.skipped.length}\n`
  );
  process.stdout.write(result.code);
  return EXIT.OK;
}

const SINGLE_REFERENCE =
  /^>\s*[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){1,2}$/;

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Rewrite legacy relationship syntax as top-level refs in one source string.
 * The source is parsed without loading imports; the import lines are preserved
 * verbatim and re-added in front of the formatted output.
 */
export function migrateSource(source: string): MigrationResult {
  const { imports, body: stripped } = splitImports(source);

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
    reported: new Set(),
  };

  for (const namespace of parsed.ast) {
    migrateScalarRelationFields(namespace, state);
    migrateManyToMany(namespace, state);
    migrateLogicalArrayRelations(namespace, state);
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

  const prefix =
    imports.length > 0
      ? `${imports.map((entry) => entry.line).join("\n")}\n\n`
      : "";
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

function migrateLogicalRelation(
  namespace: Namespace,
  entity: Entity,
  field: Field,
  relation: RelationInfo,
  relations: Map<Field, RelationInfo>,
  state: MigrationState
): boolean {
  const target = namespace.entities.find(
    (candidate) => candidate.name === relation.target
  );
  // analyzeRelations only returns relations whose target entity exists.
  /* v8 ignore start */
  if (!target) return false;
  /* v8 ignore stop */

  const paired = findPairedField(relations, target, entity.name, relation, {
    allowScalar: true,
    exclude: field,
  });

  if (paired) {
    const pairedRelation = relations.get(paired);
    // findPairedField only returns fields that have a relation entry.
    /* v8 ignore start */
    if (pairedRelation) {
      /* v8 ignore stop */
      const pairedFk = findBackingField(target, paired, pairedRelation);
      if (
        pairedFk?.attributes.some(
          (attribute) => attribute.name.toLowerCase() === "fk"
        )
      ) {
        return false;
      }
    }
  }

  // migrateLogicalRelation is only called for scalar fields; "~<" is handled
  // by the array migrator, so this true arm is defensive.
  /* v8 ignore start */
  const operator = field.isArray
    ? "~<"
    : paired
      ? paired.isArray
        ? "~>"
        : "~-"
      : "~>";
  /* v8 ignore stop */
  const options = paired ? [`inverse: ${paired.name}`] : [];
  const ref: Ref = {
    operator,
    left: { table: entity.name, columns: [field.name] },
    right: { table: target.name, columns: [] },
    loc: field.loc,
    docComment: relationDocComment(field, paired),
    comments: relationComments(field, paired),
    headerComment: field.trailingComment ?? paired?.trailingComment,
    attributes:
      options.length > 0
        ? [
            {
              name: "ref",
              params: options,
              paramKinds: ["keyValue"],
            },
          ]
        : undefined,
  };
  const removed = new Set([field, ...(paired ? [paired] : [])]);
  const accepted = tryEmitRef(namespace, ref, removed, entity.name, [
    field.name,
  ]);

  if (!accepted) {
    skipRelation(
      state,
      [field, ...(paired ? [paired] : [])],
      "ambiguous-property",
      `Cannot migrate relation "${entity.name}.${field.name}" without a property collision`,
      field.loc
    );
    return true;
  }

  entity.fields = entity.fields.filter((candidate) => candidate !== field);
  state.claimed.add(field);

  if (paired) {
    target.fields = target.fields.filter((candidate) => candidate !== paired);
    state.claimed.add(paired);
  }

  /* v8 ignore start -- the parser always materializes refs */
  const nextRefs = namespace.refs ?? [];
  /* v8 ignore stop */
  nextRefs.push(accepted);
  namespace.refs = nextRefs;
  state.migrated += 1;
  return true;
}

function migrateLogicalArrayRelations(
  namespace: Namespace,
  state: MigrationState
): void {
  const relations = analyzeRelations(namespace);

  for (const entity of namespace.entities) {
    for (const field of [...entity.fields]) {
      if (state.claimed.has(field) || !field.isArray) continue;

      const relation = relations.get(field);
      if (!relation || relation.kind === "manyToMany" || relation.through) {
        continue;
      }

      if (hasForwardBackingRelation(namespace, entity, relation, relations)) {
        continue;
      }

      const target = namespace.entities.find(
        (candidate) => candidate.name === relation.target
      );
      // analyzeRelations only returns relations whose target entity exists.
      /* v8 ignore start */
      if (!target) continue;
      /* v8 ignore stop */

      const ref: Ref = {
        operator: "~<",
        left: { table: entity.name, columns: [field.name] },
        right: { table: target.name, columns: [] },
        loc: field.loc,
        docComment: field.docComment,
        comments: field.comments,
        headerComment: field.trailingComment,
      };
      const accepted = tryEmitRef(
        namespace,
        ref,
        new Set([field]),
        entity.name,
        [field.name]
      );

      if (!accepted) {
        skipRelation(
          state,
          [field],
          "ambiguous-property",
          `Cannot migrate relation "${entity.name}.${field.name}" without a property collision`,
          field.loc
        );
        continue;
      }

      entity.fields = entity.fields.filter((candidate) => candidate !== field);
      state.claimed.add(field);
      /* v8 ignore start -- the parser always materializes refs */
      const nextRefs = namespace.refs ?? [];
      /* v8 ignore stop */
      nextRefs.push(accepted);
      namespace.refs = nextRefs;
      state.migrated += 1;
    }
  }
}

function migrateManyToMany(namespace: Namespace, state: MigrationState): void {
  const relations = analyzeRelations(namespace);
  const removed = new Set<Field>();

  for (const entity of namespace.entities) {
    for (const field of [...entity.fields]) {
      if (removed.has(field) || state.claimed.has(field)) continue;

      const relation = relations.get(field);
      if (!relation || !field.isArray) continue;

      const target = namespace.entities.find(
        (candidate) => candidate.name === relation.target
      );

      // analyzeRelations guarantees a target, so the else branch is defensive.
      /* v8 ignore start */
      const paired = target
        ? findPairedField(relations, target, entity.name, relation, {
            exclude: field,
          })
        : undefined;
      /* v8 ignore stop */
      const pairedRelation = paired ? relations.get(paired) : undefined;
      const fields = paired ? [field, paired] : [field];
      const through = relation.through ?? pairedRelation?.through;

      if (
        relation.through &&
        pairedRelation?.through &&
        relation.through !== pairedRelation.through
      ) {
        skipRelation(
          state,
          fields,
          "through-unsupported",
          `Relation "${entity.name}.${field.name}" has conflicting through: entities`,
          field.loc
        );
        continue;
      }

      if (relation.kind !== "manyToMany" && !through) continue;

      // analyzeRelations only returns relations whose target entity exists.
      /* v8 ignore start */
      if (!target) {
        skipRelation(
          state,
          fields,
          "unsupported-relation",
          `Relation "${entity.name}.${field.name}" targets unknown entity "${relation.target}"`,
          field.loc
        );
        continue;
      }
      /* v8 ignore stop */

      if (entity.name === target.name) {
        skipRelation(
          state,
          fields,
          "unsupported-relation",
          `Self many-to-many relation "${entity.name}.${field.name}" cannot be migrated yet`,
          field.loc
        );
        continue;
      }

      const leftPk = findPrimaryKey(entity);
      const rightPk = findPrimaryKey(target);
      const implicitJoin = through === undefined;

      if (
        !leftPk ||
        !rightPk ||
        (implicitJoin && (leftPk !== "id" || rightPk !== "id"))
      ) {
        skipRelation(
          state,
          fields,
          "unsupported-relation",
          implicitJoin
            ? `Many-to-many relation "${entity.name}.${field.name}" needs "id" primary keys on both entities`
            : `Many-to-many relation "${entity.name}.${field.name}" needs single-column primary keys`,
          field.loc
        );
        continue;
      }

      if (
        relation.map &&
        pairedRelation?.map &&
        relation.map !== pairedRelation.map
      ) {
        skipRelation(
          state,
          fields,
          "unsupported-relation",
          `Many-to-many relation "${entity.name}.${field.name}" has conflicting map: names`,
          field.loc
        );
        continue;
      }

      if (through && (relation.map || pairedRelation?.map)) {
        skipRelation(
          state,
          fields,
          "unsupported-relation",
          `Relation "${entity.name}.${field.name}" cannot use both through: and map:`,
          field.loc
        );
        continue;
      }

      const map = through ? undefined : (relation.map ?? pairedRelation?.map);
      const options = [
        ...(map ? [`map: ${map}`] : []),
        ...(through ? [`through: ${through}`] : []),
      ];
      const ref: Ref = {
        operator: "<>",
        left: { table: entity.name, columns: [leftPk] },
        right: { table: target.name, columns: [rightPk] },
        loc: field.loc,
        docComment: relationDocComment(field, paired),
        comments: relationComments(field, paired),
        headerComment: field.trailingComment ?? paired?.trailingComment,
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

      const accepted = tryEmitRef(
        namespace,
        ref,
        new Set([field, ...(paired ? [paired] : [])]),
        entity.name,
        [leftPk]
      );
      if (!accepted) {
        skipRelation(
          state,
          [field, ...(paired ? [paired] : [])],
          "ambiguous-property",
          `Cannot migrate many-to-many relation "${entity.name}.${field.name}" without a property collision`,
          field.loc
        );
        continue;
      }

      entity.fields = entity.fields.filter((candidate) => candidate !== field);
      removed.add(field);
      state.claimed.add(field);

      if (paired) {
        target.fields = target.fields.filter(
          (candidate) => candidate !== paired
        );
        removed.add(paired);
        state.claimed.add(paired);
      }

      /* v8 ignore start -- the parser always materializes refs */
      const nextRefs = namespace.refs ?? [];
      /* v8 ignore stop */
      nextRefs.push(accepted);
      namespace.refs = nextRefs;
      state.migrated += 1;
    }
  }
}

function skipRelation(
  state: MigrationState,
  fields: Field[],
  reason: MigrationSkipReason,
  message: string,
  loc?: Location
): void {
  // Every field is processed once, and a skip reports every field it touches.
  /* v8 ignore start */
  if (fields.some((field) => state.reported.has(field))) return;
  /* v8 ignore stop */

  for (const field of fields) {
    state.claimed.add(field);
    state.reported.add(field);
  }

  state.skipped.push({ reason, message, loc });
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
      if (removed.has(field) || state.claimed.has(field)) continue;

      const relation = relations.get(field);
      if (!relation || relation.kind === "manyToMany" || field.isArray)
        continue;

      if (relation.through) {
        skipRelation(
          state,
          [field],
          "through-unsupported",
          `Cannot migrate relation "${entity.name}.${field.name}" with through:`,
          field.loc
        );
        continue;
      }

      const fkField = findBackingField(entity, field, relation);

      const fkAttr = fkField?.attributes.find(
        (attribute) => attribute.name.toLowerCase() === "fk"
      );

      if (!fkField || !fkAttr) {
        if (hasForwardBackingRelation(namespace, entity, relation, relations)) {
          continue;
        }

        if (
          migrateLogicalRelation(
            namespace,
            entity,
            field,
            relation,
            relations,
            state
          )
        ) {
          continue;
        }

        skipRelation(
          state,
          [field],
          "logical-only",
          `Relation "${entity.name}.${field.name}" has no backing foreign key`,
          field.loc
        );
        continue;
      }

      const reference = fkAttr.params.find((param) =>
        SINGLE_REFERENCE.test(param.trim())
      );
      const parsed = reference ? parseSingleReference(reference) : undefined;

      if (!parsed) {
        skipRelation(
          state,
          [field, fkField],
          "unsupported-relation",
          `Relation "${entity.name}.${field.name}" does not use a single-column foreign key`,
          field.loc
        );
        continue;
      }

      const target = namespace.entities.find(
        (candidate) => candidate.name === relation.target
      );
      const unique = isUniqueField(entity, fkField);
      // analyzeRelations guarantees a target, so the else branch is defensive.
      /* v8 ignore start */
      const paired = target
        ? findPairedField(relations, target, entity.name, relation, {
            allowScalar: unique,
          })
        : undefined;
      /* v8 ignore stop */

      const options = relationOptions(
        fkAttr.params.filter((param) => param !== reference),
        relation,
        field.name,
        paired?.name
      );
      const local = { table: entity.name, columns: [fkField.name] };
      const remote = {
        namespace: parsed.namespace,
        table: parsed.table,
        columns: [parsed.column],
      };
      const ref: Ref = {
        operator: unique && !paired?.isArray ? "-" : ">",
        left: unique && !paired?.isArray ? remote : local,
        right: unique && !paired?.isArray ? local : remote,
        loc: field.loc,
        docComment: relationDocComment(field, paired),
        comments: relationComments(field, paired),
        headerComment: field.trailingComment ?? paired?.trailingComment,
        attributes: [
          {
            name: "ref",
            params: options,
            paramKinds: options.map(() => "keyValue" as AttributeParamKind),
          },
        ],
      };

      const accepted = tryEmitRef(
        namespace,
        ref,
        new Set([field, ...(paired ? [paired] : [])]),
        entity.name,
        [fkField.name]
      );
      if (!accepted) {
        skipRelation(
          state,
          [field, fkField, ...(paired ? [paired] : [])],
          "ambiguous-property",
          `Cannot migrate relation "${entity.name}.${field.name}" without a property collision`,
          field.loc
        );
        continue;
      }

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

      /* v8 ignore start -- the parser always materializes refs */
      const nextRefs = namespace.refs ?? [];
      /* v8 ignore stop */
      nextRefs.push(accepted);
      namespace.refs = nextRefs;
      state.migrated += 1;
    }
  }
}

function hasForwardBackingRelation(
  namespace: Namespace,
  entity: Entity,
  relation: RelationInfo,
  relations: Map<Field, RelationInfo>
): boolean {
  const target = namespace.entities.find(
    (candidate) => candidate.name === relation.target
  );
  // analyzeRelations only returns relations whose target entity exists.
  /* v8 ignore start */
  if (!target) return false;
  /* v8 ignore stop */

  return target.fields.some((candidate) => {
    if (candidate.isArray) return false;

    const paired = relations.get(candidate);
    if (!paired || paired.target !== entity.name) return false;

    const fkField = findBackingField(target, candidate, paired);
    return Boolean(
      fkField?.attributes.some(
        (attribute) => attribute.name.toLowerCase() === "fk"
      )
    );
  });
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
  relation: RelationInfo,
  options: { exclude?: Field; allowScalar?: boolean } = {}
): Field | undefined {
  for (const candidate of target.fields) {
    if (candidate === options.exclude) continue;
    if (!options.allowScalar && !candidate.isArray) continue;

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

function relationDocComment(
  field: Field,
  paired: Field | undefined
): string | undefined {
  const docs = [field.docComment, paired?.docComment].filter(
    (doc): doc is string => Boolean(doc)
  );
  return docs.length > 0 ? docs.join("\n") : undefined;
}

function relationComments(
  field: Field,
  paired: Field | undefined
): Field["comments"] {
  const comments = [...(field.comments ?? []), ...(paired?.comments ?? [])];
  return comments.length > 0 ? comments : undefined;
}

function tryEmitRef(
  namespace: Namespace,
  ref: Ref,
  removedFields: Set<Field>,
  sourceTable: string,
  sourceColumns: string[]
): Ref | undefined {
  if (canEmitRef(namespace, ref, removedFields)) return ref;

  if (hasOption(ref, "inverse")) return undefined;

  const base =
    sourceColumns.length === 1
      ? sourceColumns[0]!.replace(/_id$/, "")
      : sourceColumns.join("_");
  const alternative = cloneRef(ref);
  addRefOption(alternative, `inverse: ${sourceTable}_${base}`);

  return canEmitRef(namespace, alternative, removedFields)
    ? alternative
    : undefined;
}

function canEmitRef(
  namespace: Namespace,
  ref: Ref,
  removedFields: Set<Field>
): boolean {
  if (collidesWithSourceField(namespace, ref, removedFields)) return false;

  // The parser always materializes refs for every namespace.
  /* v8 ignore start */
  const existingRefs = namespace.refs ?? [];
  /* v8 ignore stop */
  const preview: Namespace = {
    ...namespace,
    entities: namespace.entities.map((entity) => ({
      ...entity,
      fields: entity.fields.filter((field) => !removedFields.has(field)),
    })),
    refs: [...existingRefs, ref],
  };

  return !resolveRelationships([preview]).errors.some(
    /* v8 ignore start */
    (error) =>
      error.severity === "error" &&
      error.loc === ref.loc &&
      (error.code === "VALIDATE.RELATION_PROPERTY_COLLISION" ||
        error.code === "VALIDATE.RELATION_NAME_REQUIRED" ||
        error.code === "VALIDATE.INVALID_RELATION_PROPERTY_NAME")
    /* v8 ignore stop */
  );
}

function hasOption(ref: Ref, name: string): boolean {
  return (
    ref.attributes?.[0]?.params.some((param) =>
      new RegExp(`^${name}\\s*:`).test(param)
    ) ?? false
  );
}

function collidesWithSourceField(
  namespace: Namespace,
  ref: Ref,
  removedFields: Set<Field>
): boolean {
  if (ref.operator === "<>") return false;
  if (ref.operator === "~>" || ref.operator === "~<" || ref.operator === "~-") {
    return false;
  }

  const source = ref.operator === ">" ? ref.left : ref.right;
  const target = ref.operator === ">" ? ref.right : ref.left;
  const name = inferredForwardName(ref, source.columns, target.table);
  // inferredForwardName always falls back to singularize(target.table).
  /* v8 ignore start */
  if (!name) return false;
  /* v8 ignore stop */

  const entity = namespace.entities.find(
    (candidate) => candidate.name === source.table
  );
  // Generated refs always use an entity from this namespace as their source.
  /* v8 ignore start */
  if (!entity) return false;
  /* v8 ignore stop */

  return entity.fields.some(
    (field) => field.name === name && !removedFields.has(field)
  );
}

function inferredForwardName(
  ref: Ref,
  columns: string[],
  targetTable: string
): string | undefined {
  const attribute = ref.attributes?.[0];
  if (attribute) {
    const { options } = splitAttributeParams(attribute);
    if (options.as) return options.as;
  }

  if (columns.length === 1) {
    const column = columns[0]!;
    if (column.toLowerCase() !== "id") {
      const stripped = column.replace(/_id$/, "");
      if (stripped.length > 0) return stripped;
    }
  }

  return singularize(targetTable);
}

function singularize(name: string): string {
  if (/ies$/i.test(name)) return `${name.slice(0, -3)}y`;
  if (/(ses|xes|zes|ches|shes)$/i.test(name)) return name.slice(0, -2);
  if (/s$/i.test(name) && !/ss$/i.test(name)) return name.slice(0, -1);
  return name;
}

function cloneRef(ref: Ref): Ref {
  return {
    ...ref,
    left: { ...ref.left, columns: [...ref.left.columns] },
    right: { ...ref.right, columns: [...ref.right.columns] },
    attributes: ref.attributes?.map((attribute) => ({
      ...attribute,
      params: [...attribute.params],
      /* v8 ignore start */
      paramKinds: attribute.paramKinds ? [...attribute.paramKinds] : undefined,
      /* v8 ignore stop */
    })),
  };
}

function addRefOption(ref: Ref, option: string): void {
  const attribute = ref.attributes?.[0];

  if (attribute) {
    attribute.params.push(option);
    attribute.paramKinds = [
      /* v8 ignore start */
      ...(attribute.paramKinds ?? []),
      /* v8 ignore stop */
      "keyValue" as AttributeParamKind,
    ];
    return;
  }

  ref.attributes = [
    { name: "ref", params: [option], paramKinds: ["keyValue"] },
  ];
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
      if (state.claimed.has(field) || state.reported.has(field)) continue;

      if (namesByEntity.get(entity.name)?.has(field.name)) {
        if (hasComments(field)) {
          skipRelation(
            state,
            [field],
            "comment",
            `Cannot remove commented relation field "${entity.name}.${field.name}"`,
            field.loc
          );
          continue;
        }
        entity.fields = entity.fields.filter(
          (candidate) => candidate !== field
        );
        state.claimed.add(field);
        continue;
      }

      skipRelation(
        state,
        [field],
        "logical-only",
        `Relation "${entity.name}.${field.name}" has no backing foreign key`,
        field.loc
      );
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
      // The parser only keeps entity-level @fk attributes with a composite reference.
      /* v8 ignore start */
      if (!reference) continue;
      /* v8 ignore stop */

      const parsed = parseCompositeReference(reference)!;
      const localTuple = attribute.params.find(
        (param) => param.trim().startsWith("(") && param.trim().endsWith(")")
      );
      const localColumns =
        (localTuple ? parseColumnTuple(localTuple) : undefined) ??
        parsed.columns;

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
        loc: attribute.loc,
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

      const accepted = tryEmitRef(
        namespace,
        ref,
        new Set(),
        entity.name,
        localColumns
      );
      if (!accepted) {
        state.skipped.push({
          reason: "ambiguous-property",
          message: `Cannot migrate composite foreign key on "${entity.name}" without a property collision`,
          loc: attribute.loc,
        });
        continue;
      }

      // Parser-built entities always expose attribute arrays.
      /* v8 ignore start */
      entity.attributes = (entity.attributes ?? []).filter(
        (candidate) => candidate !== attribute
      );
      entity.bodyAttributes = (entity.bodyAttributes ?? []).filter(
        (candidate) => candidate !== attribute
      );
      /* v8 ignore stop */
      /* v8 ignore start -- the parser always materializes refs */
      const nextRefs = namespace.refs ?? [];
      /* v8 ignore stop */
      nextRefs.push(accepted);
      namespace.refs = nextRefs;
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
      if (!reference) {
        skipRelation(
          state,
          [field],
          "unresolved-target",
          `Cannot migrate foreign key on "${entity.name}.${field.name}": expected "> table.column"`,
          attribute.loc
        );
        continue;
      }

      const parsed = parseSingleReference(reference);
      // SINGLE_REFERENCE already guarantees an identifier-qualified reference.
      /* v8 ignore start */
      if (!parsed) {
        skipRelation(
          state,
          [field],
          "unresolved-target",
          `Cannot parse foreign key reference "${reference}" on "${entity.name}.${field.name}"`,
          attribute.loc
        );
        continue;
      }
      /* v8 ignore stop */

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
        loc: attribute.loc,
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

      const accepted = tryEmitRef(namespace, ref, new Set(), entity.name, [
        field.name,
      ]);
      if (!accepted) {
        skipRelation(
          state,
          [field],
          "ambiguous-property",
          `Cannot migrate foreign key on "${entity.name}.${field.name}" without a property collision`,
          attribute.loc
        );
        continue;
      }

      field.attributes = field.attributes.filter(
        (candidate) => candidate !== attribute
      );
      /* v8 ignore start -- the parser always materializes refs */
      const nextRefs = namespace.refs ?? [];
      /* v8 ignore stop */
      nextRefs.push(accepted);
      namespace.refs = nextRefs;
      state.migrated += 1;
    }
  }
}

function parseSingleReference(
  value: string
): { namespace?: string; table: string; column: string } | undefined {
  const parts = value.trim().replace(/^>\s*/, "").split(".");

  // Callers pass values already validated by SINGLE_REFERENCE.
  /* v8 ignore start */
  if (!parts.every((part) => IDENTIFIER.test(part))) return undefined;
  /* v8 ignore stop */
  if (parts.length === 2) {
    return { table: parts[0]!, column: parts[1]! };
  }
  // A reference has either two or three identifiers; anything else is unreachable.
  /* v8 ignore start */
  if (parts.length === 3) {
    return { namespace: parts[0]!, table: parts[1]!, column: parts[2]! };
  }
  return undefined;
  /* v8 ignore stop */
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
