import type { DiagramData, DiagramEdge, DiagramNode } from "../data";
import type {
  Cardinality,
  LayoutField,
  LayoutLink,
  LayoutSchema,
  LayoutTable,
} from "./model";

export const CARD = { width: 260, header: 36, field: 24, padding: 6 } as const;

export interface CardSize {
  width: number;
  height: number;
}

export interface AdapterOptions {
  collapsed: ReadonlySet<string>;
  scale: number;
}

export function measureCard(
  node: DiagramNode,
  { collapsed, scale }: AdapterOptions
): CardSize {
  const height = collapsed.has(node.id)
    ? CARD.header
    : CARD.header +
      Math.max(node.fields.length, 1) * CARD.field +
      CARD.padding;

  return { width: CARD.width * scale, height: height * scale };
}

function splitFields(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\s*,\s*/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function fieldByName(
  node: DiagramNode,
  name: string | undefined
): DiagramNode["fields"][number] | undefined {
  // Callers pass names from splitFields, which removes empty entries.
  /* v8 ignore start */
  if (!name) return undefined;
  /* v8 ignore stop */
  return node.fields.find((field) => field.name === name);
}

function isNullable(node: DiagramNode, text: string | undefined): boolean {
  const names = splitFields(text);
  if (!names.length) return false;
  return names.some((name) => fieldByName(node, name)?.required === false);
}

export function mapCardinality(
  edge: DiagramEdge,
  from: DiagramNode,
  to: DiagramNode
): { a: Cardinality; b: Cardinality } {
  switch (edge.cardinality) {
    case "N:1":
      return {
        a: "0..*",
        b: isNullable(from, edge.fromField) ? "0..1" : "1",
      };
    case "1:N":
      return {
        a: isNullable(to, edge.toField) ? "0..1" : "1",
        b: "0..*",
      };
    case "1:1":
      return {
        a: isNullable(from, edge.fromField) ? "0..1" : "1",
        b: isNullable(to, edge.toField) ? "0..1" : "1",
      };
    case "N:N":
      return { a: "0..*", b: "0..*" };
  }
}

/**
 * Resolve the column names an edge attaches to. A declared field that no
 * longer exists makes the link unrenderable; an omitted target field (an
 * entity-typed relation) falls back to the target primary key, then its first
 * column.
 */
function resolveFields(node: DiagramNode, text: string | undefined): string[] {
  const names = splitFields(text);
  if (names.length) {
    return names.filter((name) =>
      node.fields.some((field) => field.name === name)
    );
  }
  if (text !== undefined) return [];

  const primary = node.fields
    .filter((field) => field.pk)
    .map((field) => field.name);
  if (primary.length) return primary;
  return node.fields.length ? [node.fields[0]!.name] : [];
}

function toLayoutField(field: DiagramNode["fields"][number]): LayoutField {
  return {
    name: field.name,
    type: field.type,
    pk: field.pk,
    fk: field.fk,
    required: field.required,
    unique: field.unique,
  };
}

/** Turn the Yeti diagram data into the engine's measured schema. */
export function toLayoutSchema(
  data: DiagramData,
  options: AdapterOptions
): LayoutSchema {
  const ids = new Map(data.nodes.map((node, index) => [node.id, index]));

  const tables: LayoutTable[] = data.nodes.map((node) => {
    const size = measureCard(node, options);
    return {
      name: node.name,
      namespace: node.namespace,
      fields: node.fields.map(toLayoutField),
      w: size.width,
      h: size.height,
      collapsed: options.collapsed.has(node.id),
      scale: options.scale,
    };
  });

  const links: LayoutLink[] = [];
  for (const [source, edge] of data.edges.entries()) {
    const a = ids.get(edge.from);
    const b = ids.get(edge.to);
    if (a === undefined || b === undefined) continue;

    const from = data.nodes[a]!;
    const to = data.nodes[b]!;
    const aFields = resolveFields(from, edge.fromField);
    const bFields = resolveFields(to, edge.toField);
    if (!aFields.length || !bFields.length) continue;

    const relation = mapCardinality(edge, from, to);
    links.push({
      source,
      a: {
        id: a,
        fields: aFields,
        many: relation.a.endsWith("*"),
        relation: relation.a,
      },
      b: {
        id: b,
        fields: bFields,
        many: relation.b.endsWith("*"),
        relation: relation.b,
      },
    });
  }

  return { tables, links };
}
