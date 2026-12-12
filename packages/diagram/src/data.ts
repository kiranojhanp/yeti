import {
  analyzeRelations,
  getCompositeForeignKeys,
  getEntityAttributes,
  splitAttributeParams,
  type Entity,
  type Field,
  type Namespace,
  type RefOperator,
} from "@yeti-org/parse";

export type DiagramNodeKind = "entity" | "view";

export type DiagramFieldKind = "scalar" | "enum" | "entity" | "view";

export interface DiagramField {
  name: string;
  type: string;
  kind: DiagramFieldKind;
  pk: boolean;
  fk: boolean;
  required: boolean;
  unique: boolean;
  file?: string;
  line?: number;
  column?: number;
}

export interface DiagramNode {
  id: string;
  kind: DiagramNodeKind;
  namespace: string;
  name: string;
  fields: DiagramField[];
  file?: string;
  line?: number;
  column?: number;
}

export type DiagramCardinality = "1:1" | "1:N" | "N:1" | "N:N";

export type DiagramLayout =
  | "snowflake"
  | "vertical"
  | "horizontal"
  | "force-directed"
  | "manual";

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  fromField?: string;
  toField?: string;
  cardinality: DiagramCardinality;
}

export interface DiagramData {
  hasSchema: boolean;
  fileName: string | null;
  filePath: string | null;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  errorCount: number;
}

export interface BuildDiagramOptions {
  hasSchema: boolean;
  fileName: string | null;
  filePath: string | null;
  errorCount: number;
}

const PRIMARY_KEY = new Set(["pk", "primarykey"]);
const UNIQUE = new Set(["unique"]);
const FOREIGN_KEY = new Set(["fk"]);

/**
 * Turn a parsed (and partial-expanded) project into a compact graph. Entities
 * and views become nodes; field FKs, entity-typed relations, composite FKs,
 * and top-level refs become edges.
 */
export function buildDiagramData(
  ast: Namespace[],
  options: BuildDiagramOptions
): DiagramData {
  const nodes: DiagramNode[] = [];
  const entityIdsByShortName = new Map<string, string[]>();
  const qualifiedEntityIds = new Map<string, string>();
  const entityByNode = new Map<string, Entity>();
  const entityNames = new Set<string>();
  const viewNames = new Set<string>();
  const enumNames = new Set<string>();

  for (const namespace of ast) {
    for (const entity of namespace.entities) {
      entityNames.add(entity.name.toLowerCase());
      entityNames.add(`${namespace.name}.${entity.name}`.toLowerCase());
    }
    for (const view of namespace.views ?? []) {
      viewNames.add(view.name.toLowerCase());
      viewNames.add(`${namespace.name}.${view.name}`.toLowerCase());
    }
    for (const enumDef of namespace.enums) {
      enumNames.add(enumDef.name.toLowerCase());
      enumNames.add(`${namespace.name}.${enumDef.name}`.toLowerCase());
    }
  }

  const fieldContext = { entityNames, viewNames, enumNames };

  for (const namespace of ast) {
    for (const entity of namespace.entities) {
      const id = `entity:${namespace.name}.${entity.name}`;
      const shortName = entity.name.toLowerCase();
      const existing = entityIdsByShortName.get(shortName);
      if (existing) existing.push(id);
      else entityIdsByShortName.set(shortName, [id]);
      qualifiedEntityIds.set(
        `${namespace.name}.${entity.name}`.toLowerCase(),
        id
      );
      entityByNode.set(id, entity);

      const entityPrimaryKeys = primaryKeyFields(entity);

      nodes.push({
        id,
        kind: "entity",
        namespace: namespace.name,
        name: entity.name,
        fields: entity.fields.map((field) =>
          toDiagramField(field, fieldContext, entityPrimaryKeys, entity.loc)
        ),
        file: entity.loc?.file,
        line: entity.loc?.startLine,
        column: entity.loc?.startColumn,
      });
    }

    for (const view of namespace.views ?? []) {
      nodes.push({
        id: `view:${namespace.name}.${view.name}`,
        kind: "view",
        namespace: namespace.name,
        name: view.name,
        fields: view.fields.map((field) =>
          toDiagramField(field, fieldContext, new Set())
        ),
        file: view.loc?.file,
        line: view.loc?.startLine,
        column: view.loc?.startColumn,
      });
    }
  }

  const edgeMap = new Map<string, DiagramEdge>();
  const relationPairs = new Set<string>();

  const addEdge = (edge: DiagramEdge) => {
    const key = `${edge.from}|${edge.fromField ?? ""}|${edge.to}|${edge.toField ?? ""}`;
    if (!edgeMap.has(key)) edgeMap.set(key, edge);
  };

  const resolveEntity = (
    table: string,
    namespace?: string,
    currentNamespace?: string
  ): string | undefined => {
    const key = table.toLowerCase();
    if (namespace) {
      return qualifiedEntityIds.get(`${namespace.toLowerCase()}.${key}`);
    }
    if (currentNamespace) {
      const local = qualifiedEntityIds.get(
        `${currentNamespace.toLowerCase()}.${key}`
      );
      if (local) return local;
    }
    const matches = entityIdsByShortName.get(key);
    return matches?.length === 1 ? matches[0] : undefined;
  };

  const resolveEndpoint = (
    namespace: string,
    endpoint: { namespace?: string; table: string }
  ): string | undefined =>
    resolveEntity(endpoint.table, endpoint.namespace, namespace);

  // Field-level foreign keys: @fk(> users.id)
  for (const namespace of ast) {
    for (const entity of namespace.entities) {
      const from = qualifiedEntityIds.get(
        `${namespace.name}.${entity.name}`.toLowerCase()
      );
      if (!from) continue;

      for (const field of entity.fields) {
        const fk = field.attributes.find(
          (attribute) => attribute.name.toLowerCase() === "fk"
        );
        if (!fk) continue;

        const target = parseFkTarget(fk.params);
        if (!target) continue;

        const to = resolveEntity(
          target.table,
          target.namespace,
          namespace.name
        );
        if (!to || to === from) continue;

        addEdge({
          id: `fk:${from}.${field.name}->${to}.${target.column}`,
          from,
          to,
          fromField: field.name,
          toField: target.column,
          cardinality: cardinalityForOperator(target.operator),
        });
      }

      // Composite FKs declared on the entity.
      for (const composite of getCompositeForeignKeys(entity)) {
        const to = resolveEntity(
          composite.targetTable,
          composite.targetNamespace,
          namespace.name
        );
        if (!to || to === from) continue;

        addEdge({
          id: `fk:${from}.${composite.localColumns.join(",")}->${to}.${composite.targetColumns.join(",")}`,
          from,
          to,
          fromField: composite.localColumns.join(", "),
          toField: composite.targetColumns.join(", "),
          cardinality: "N:1",
        });
      }
    }

    // Entity-typed fields, including inferred many-to-many pairs.
    const relations = analyzeRelations(namespace);
    for (const entity of namespace.entities) {
      const from = qualifiedEntityIds.get(
        `${namespace.name}.${entity.name}`.toLowerCase()
      );
      if (!from) continue;

      for (const field of entity.fields) {
        const relation = relations.get(field);
        if (!relation) continue;

        const to = resolveEntity(relation.target, undefined, namespace.name);
        if (!to || to === from) continue;

        const pair = `relation:${[from, to].sort().join("|")}`;
        if (relationPairs.has(pair)) continue;

        relationPairs.add(pair);
        addEdge({
          id: pair,
          from,
          to,
          fromField: field.name,
          cardinality: cardinalityForRelation(
            field,
            relation.kind,
            relation.operator
          ),
        });
      }
    }

    // Top-level refs.
    for (const ref of namespace.refs ?? []) {
      if (!ref.left?.table || !ref.right?.table) continue;

      const leftColumns = Array.isArray(ref.left.columns)
        ? ref.left.columns.filter((column) => typeof column === "string")
        : [];
      const rightColumns = Array.isArray(ref.right.columns)
        ? ref.right.columns.filter((column) => typeof column === "string")
        : [];

      const from = resolveEndpoint(namespace.name, ref.left);
      const to = resolveEndpoint(namespace.name, ref.right);
      if (!from || !to || from === to) continue;

      addEdge({
        id: `ref:${from}.${leftColumns.join(",")}->${to}.${rightColumns.join(",")}`,
        from,
        to,
        fromField: leftColumns.join(", "),
        toField: rightColumns.join(", "),
        cardinality: cardinalityForOperator(ref.operator),
      });
    }
  }

  return {
    hasSchema: options.hasSchema,
    fileName: options.fileName,
    filePath: options.filePath,
    nodes: nodes.sort(compareNodes),
    edges: [...edgeMap.values()].sort(compareEdges),
    errorCount: options.errorCount,
  };
}

function toDiagramField(
  field: Field,
  context: {
    entityNames: Set<string>;
    viewNames: Set<string>;
    enumNames: Set<string>;
  },
  primaryKeys: Set<string>,
  fallback?: { file?: string; startLine: number; startColumn: number }
): DiagramField {
  const loc = field.loc ?? fallback;
  const attributes = new Set(
    field.attributes.map((attribute) =>
      attribute.name.toLowerCase().replace(/_/g, "")
    )
  );

  return {
    name: field.name,
    type: fieldType(field),
    kind: fieldKind(field, context),
    pk:
      primaryKeys.has(field.name) ||
      [...PRIMARY_KEY].some((name) => attributes.has(name)),
    fk: [...FOREIGN_KEY].some((name) => attributes.has(name)),
    required: field.nullability !== "nullable",
    unique: [...UNIQUE].some((name) => attributes.has(name)),
    file: loc?.file,
    line: loc?.startLine,
    column: loc?.startColumn,
  };
}

function primaryKeyFields(entity: Entity): Set<string> {
  const fields = new Set<string>();

  for (const attr of getEntityAttributes(entity)) {
    if (attr.name.toLowerCase().replace(/_/g, "") !== "primarykey") continue;
    const { positional } = splitAttributeParams(attr);

    for (const param of positional) {
      const tuple = param.match(/^\(([^)]+)\)$/);
      const names = tuple ? tuple[1]!.split(",") : param.split(",");
      for (const name of names) {
        const trimmed = name.trim();
        if (trimmed) fields.add(trimmed);
      }
    }
  }

  return fields;
}

function fieldKind(
  field: Field,
  context: {
    entityNames: Set<string>;
    viewNames: Set<string>;
    enumNames: Set<string>;
  }
): DiagramFieldKind {
  const type = field.type.toLowerCase();
  const short = type.split(".").pop() ?? type;

  if (context.viewNames.has(type) || context.viewNames.has(short)) {
    return "view";
  }
  if (context.entityNames.has(type) || context.entityNames.has(short)) {
    return "entity";
  }
  if (context.enumNames.has(type) || context.enumNames.has(short)) {
    return "enum";
  }
  return "scalar";
}

function fieldType(field: Field): string {
  const args = field.typeArgs?.length ? `(${field.typeArgs.join(", ")})` : "";
  return `${field.type}${args}${field.isArray ? "[]" : ""}`;
}

function parseFkTarget(
  params: string[]
):
  | { namespace?: string; table: string; column: string; operator: RefOperator }
  | undefined {
  for (const param of params) {
    const match = param
      .trim()
      .match(/^(<>|>|<|-)?\s*([A-Za-z_][\w.]*)\.([A-Za-z_]\w*)\s*$/);
    if (!match) continue;

    const operator = (match[1] ?? ">") as RefOperator;
    const parts = match[2]!.split(".");
    const table = parts.pop()!;
    const namespace = parts.pop();

    return { table, namespace, column: match[3]!, operator };
  }

  return undefined;
}

function cardinalityForOperator(operator: RefOperator): DiagramCardinality {
  switch (operator) {
    case "<>":
      return "N:N";
    case "<":
      return "1:N";
    case "-":
      return "1:1";
    default:
      return "N:1";
  }
}

function cardinalityForRelation(
  field: Field,
  kind: "relation" | "manyToMany",
  operator?: "<" | ">" | "<>"
): DiagramCardinality {
  if (kind === "manyToMany") return "N:N";
  if (operator === "<") return "1:N";
  if (operator === ">") return "N:1";
  if (operator === "<>") return "N:N";
  return field.isArray ? "1:N" : "N:1";
}

function compareNodes(a: DiagramNode, b: DiagramNode): number {
  return (
    a.namespace.localeCompare(b.namespace) ||
    a.kind.localeCompare(b.kind) ||
    a.name.localeCompare(b.name)
  );
}

function compareEdges(a: DiagramEdge, b: DiagramEdge): number {
  return a.from.localeCompare(b.from) || a.to.localeCompare(b.to);
}
