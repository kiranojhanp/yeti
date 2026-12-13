import type { Entity, Field, Namespace } from "@yeti-org/parse";
import { analyzeRelations, getCompositeForeignKeys } from "@yeti-org/parse";
import {
  diagnostic,
  normalizeReferentialAction,
  parseReference,
  type Diagnostic,
  type RelationIndexByNamespace,
} from "../utils";

type TargetResolution =
  | { ok: true; namespace: Namespace; entity: Entity }
  | {
      ok: false;
      reason: "namespace" | "table" | "ambiguous";
      namespace?: string;
      candidates?: string[];
    };

function resolveEntityTarget(
  namespaces: Map<string, Namespace>,
  entityIndex: Map<string, Map<string, Entity>>,
  currentNamespace: string,
  requestedNamespace: string | undefined,
  table: string
): TargetResolution {
  if (requestedNamespace !== undefined) {
    const namespace = namespaces.get(requestedNamespace);
    if (!namespace) return { ok: false, reason: "namespace" };

    const entity = entityIndex.get(namespace.name)?.get(table);
    return entity
      ? { ok: true, namespace, entity }
      : { ok: false, reason: "table", namespace: namespace.name };
  }

  const current = namespaces.get(currentNamespace);
  /* v8 ignore next -- currentNamespace comes from the AST, so the lookup always succeeds @preserve */
  const local = current ? entityIndex.get(current.name)?.get(table) : undefined;
  if (current && local) return { ok: true, namespace: current, entity: local };

  // `use * from` merges imported namespaces. An unqualified reference can still
  // point at an imported entity when the name is unique across the project.
  const matches = [...namespaces.values()].filter((namespace) =>
    entityIndex.get(namespace.name)?.has(table)
  );

  if (matches.length === 1) {
    const namespace = matches[0]!;
    const entity = entityIndex.get(namespace.name)?.get(table)!;
    return { ok: true, namespace, entity };
  }

  if (matches.length > 1) {
    return {
      ok: false,
      reason: "ambiguous",
      candidates: matches.map((namespace) => namespace.name),
    };
  }

  return { ok: false, reason: "table", namespace: currentNamespace };
}

export function validateReferences(
  ast: Namespace[],
  relationIndex?: RelationIndexByNamespace
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const namespaces = new Map(ast.map((ns) => [ns.name, ns]));
  const entityIndex = new Map<string, Map<string, Entity>>();
  const fieldIndex = new Map<string, Map<string, Map<string, Field>>>();

  for (const ns of ast) {
    const entities = new Map<string, Entity>();
    const fields = new Map<string, Map<string, Field>>();
    for (const entity of ns.entities) {
      if (entities.has(entity.name)) continue;
      entities.set(entity.name, entity);
      fields.set(entity.name, new Map(entity.fields.map((f) => [f.name, f])));
    }
    entityIndex.set(ns.name, entities);
    fieldIndex.set(ns.name, fields);
  }

  for (const ns of ast) {
    /* v8 ignore next -- validate() always supplies the relation index @preserve */
    const relations = relationIndex?.get(ns) ?? analyzeRelations(ns);

    for (const entity of ns.entities) {
      for (const field of entity.fields) {
        for (const attr of field.attributes) {
          if (attr.name.toLowerCase() !== "fk") continue;

          const reference = attr.params?.find((param) =>
            param.trim().startsWith(">")
          );
          if (!reference) continue;

          const parsed = parseReference(reference);
          if (!parsed) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.INVALID_FK_REFERENCE",
                `Invalid foreign key reference "${reference}"`,
                "error",
                attr.loc
              )
            );
            continue;
          }

          const resolved = resolveEntityTarget(
            namespaces,
            entityIndex,
            ns.name,
            parsed.namespace,
            parsed.table
          );

          if (!resolved.ok) {
            if (resolved.reason === "namespace") {
              diagnostics.push(
                diagnostic(
                  "VALIDATE.UNKNOWN_FK_NAMESPACE",
                  `Foreign key references unknown namespace "${parsed.namespace}"`,
                  "error",
                  attr.loc
                )
              );
            } else if (resolved.reason === "ambiguous") {
              diagnostics.push(
                diagnostic(
                  "VALIDATE.UNKNOWN_FK_TARGET",
                  `Foreign key references ambiguous table "${parsed.table}"; qualify it with one of: ${resolved.candidates
                    ?.map((candidate) => `${candidate}.${parsed.table}`)
                    .join(", ")}`,
                  "error",
                  attr.loc
                )
              );
            } else {
              diagnostics.push(
                diagnostic(
                  "VALIDATE.UNKNOWN_FK_TARGET",
                  `Foreign key references unknown table "${parsed.table}" in namespace "${resolved.namespace}"`,
                  "error",
                  attr.loc
                )
              );
            }
            continue;
          }

          const targetNamespace = resolved.namespace;
          const targetEntity = resolved.entity;

          if (
            !fieldIndex
              .get(targetNamespace.name)
              ?.get(targetEntity.name)
              ?.has(parsed.column)
          ) {
            diagnostics.push(
              diagnostic(
                "VALIDATE.UNKNOWN_FK_COLUMN",
                `Foreign key references unknown column "${parsed.column}" on "${targetEntity.name}"`,
                "error",
                attr.loc
              )
            );
          }

          validateActions(attr, diagnostics);
        }
      }

      validateCompositeReferences(
        ns,
        entity,
        namespaces,
        entityIndex,
        fieldIndex,
        relations,
        diagnostics
      );
    }
  }

  return diagnostics;
}

function validateActions(
  attr: { params?: string[]; loc?: Field["loc"] },
  diagnostics: Diagnostic[]
): void {
  for (const key of ["ondelete", "onupdate"]) {
    const option = attr.params?.find((param) =>
      param.toLowerCase().startsWith(`${key}:`)
    );
    if (!option) continue;

    const value = option.slice(option.indexOf(":") + 1).trim();
    if (!normalizeReferentialAction(value)) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.INVALID_REFERENTIAL_ACTION",
          `Invalid ${key} value "${value}"`,
          "error",
          attr.loc
        )
      );
    }
  }
}

function validateCompositeReferences(
  ns: Namespace,
  entity: Entity,
  namespaces: Map<string, Namespace>,
  entityIndex: Map<string, Map<string, Entity>>,
  fieldIndex: Map<string, Map<string, Map<string, Field>>>,
  relations: Map<Field, unknown>,
  diagnostics: Diagnostic[]
): void {
  const localFields = fieldIndex.get(ns.name)?.get(entity.name);

  for (const fk of getCompositeForeignKeys(entity)) {
    const resolved = resolveEntityTarget(
      namespaces,
      entityIndex,
      ns.name,
      fk.targetNamespace,
      fk.targetTable
    );

    if (!resolved.ok) {
      if (resolved.reason === "namespace") {
        diagnostics.push(
          diagnostic(
            "VALIDATE.UNKNOWN_FK_NAMESPACE",
            `Composite foreign key references unknown namespace "${fk.targetNamespace}"`,
            "error",
            fk.loc
          )
        );
      } else if (resolved.reason === "ambiguous") {
        diagnostics.push(
          diagnostic(
            "VALIDATE.UNKNOWN_FK_TARGET",
            `Composite foreign key references ambiguous table "${fk.targetTable}"; qualify it with one of: ${resolved.candidates
              ?.map((candidate) => `${candidate}.${fk.targetTable}`)
              .join(", ")}`,
            "error",
            fk.loc
          )
        );
      } else {
        diagnostics.push(
          diagnostic(
            "VALIDATE.UNKNOWN_FK_TARGET",
            `Composite foreign key references unknown table "${fk.targetTable}" in namespace "${resolved.namespace}"`,
            "error",
            fk.loc
          )
        );
      }
      continue;
    }

    const targetNamespace = resolved.namespace;
    const targetEntity = resolved.entity;

    const targetFields = fieldIndex
      .get(targetNamespace.name)
      ?.get(targetEntity.name);

    if (fk.localColumns.length !== fk.targetColumns.length) {
      diagnostics.push(
        diagnostic(
          "VALIDATE.FK_COLUMN_COUNT_MISMATCH",
          `Composite foreign key on "${entity.name}" has ${fk.localColumns.length} local columns but ${fk.targetColumns.length} target columns`,
          "error",
          fk.loc
        )
      );
    }

    for (const column of fk.localColumns) {
      const field = localFields?.get(column);
      if (!field || relations.has(field)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.UNKNOWN_FK_SOURCE_COLUMN",
            `Composite foreign key references unknown local column "${column}" on "${entity.name}"`,
            "error",
            fk.loc
          )
        );
      }
    }

    for (const column of fk.targetColumns) {
      if (!targetFields?.has(column)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.UNKNOWN_FK_COLUMN",
            `Composite foreign key references unknown column "${column}" on "${targetEntity.name}"`,
            "error",
            fk.loc
          )
        );
      }
    }

    for (let index = 0; index < fk.localColumns.length; index += 1) {
      const local = localFields?.get(fk.localColumns[index]!);
      const target = targetFields?.get(fk.targetColumns[index]!);

      if (local && target && normalizedType(local) !== normalizedType(target)) {
        diagnostics.push(
          diagnostic(
            "VALIDATE.FK_TYPE_MISMATCH",
            `Composite foreign key column "${entity.name}.${local.name}" (${local.type}) does not match "${targetEntity.name}.${target.name}" (${target.type})`,
            "warning",
            fk.loc
          )
        );
      }
    }

    const params = [
      ...(fk.onDelete ? [`onDelete: ${fk.onDelete}`] : []),
      ...(fk.onUpdate ? [`onUpdate: ${fk.onUpdate}`] : []),
    ];
    validateActions({ params, loc: fk.loc }, diagnostics);
  }
}

function normalizedType(field: Field): string {
  const type = field.type.toLowerCase();
  if (type === "serial") return "integer";
  if (type === "bigserial") return "bigint";
  if (type === "smallserial") return "smallint";
  return type;
}
