import { basename, dirname, join } from "node:path";
import * as vscode from "vscode";
import type { DiagramLayout } from "@yeti-org/diagram";
import {
  layout,
  layoutModeToPlacement,
  measure,
  renderSvg,
  route,
  toLayoutSchema,
  forest,
  type Box,
  type Diagram,
  type Notation,
  type SymbolsMode,
} from "@yeti-org/diagram/layout";
import { loadDiagramData } from "./diagram/data-source";
import {
  collapsedKey,
  colorsKey,
  isNotation,
  isSymbolsMode,
  positionsKey,
  resolveStoredColor,
} from "./diagram/state";

function normalizeLayout(value: string | undefined): DiagramLayout {
  switch (value) {
    case "top-down":
      return "vertical";
    case "left-right":
      return "horizontal";
    case "elk-layered":
      return "snowflake";
    case "vertical":
    case "horizontal":
    case "force-directed":
    case "snowflake":
    case "manual":
      return value;
    default:
      return "snowflake";
  }
}

function readSpacing(): number {
  const value = vscode.workspace
    .getConfiguration("yeti")
    .get<number>("diagram.spacing", 80);
  return Number.isFinite(value) ? Math.min(200, Math.max(24, value)) : 80;
}

function readNotation(): Notation {
  const value = vscode.workspace
    .getConfiguration("yeti")
    .get<string>("diagram.notation", "crows-foot");
  return isNotation(value) ? value : "crows-foot";
}

function readSymbols(): SymbolsMode {
  const value = vscode.workspace
    .getConfiguration("yeti")
    .get<string>("diagram.symbols", "auto");
  return isSymbolsMode(value) ? value : "auto";
}

function boxesFromPositions(
  schema: ReturnType<typeof toLayoutSchema>,
  data: ReturnType<typeof loadDiagramData>,
  positions: Record<string, { x: number; y: number }>,
  collapsed: ReadonlySet<string>
): Box[] {
  const boxes = data.nodes.map((node, id) => {
    const table = schema.tables[id]!;
    const position = positions[node.id] ?? { x: 0, y: 0 };
    return {
      ...table,
      id,
      x: position.x + table.w / 2,
      y: position.y + table.h / 2,
      w: table.w,
      h: table.h,
      depth: -1,
      role: 0,
      collapsed: collapsed.has(node.id),
    };
  });
  forest(schema, boxes);
  return boxes;
}

/** Render the current schema to a standalone SVG and ask where to save it. */
export async function exportDiagram(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument
): Promise<boolean> {
  if (document.languageId !== "yeti") {
    void vscode.window.showErrorMessage(
      "Yeti: Open a Yeti schema or diagram first."
    );
    return false;
  }

  const data = loadDiagramData(document);
  if (!data.hasSchema || data.nodes.length === 0) {
    void vscode.window.showErrorMessage(
      "Yeti: This schema has no entities to export."
    );
    return false;
  }

  const uri = document.uri.toString();
  const positions =
    context.workspaceState.get<Record<string, { x: number; y: number }>>(
      positionsKey(uri)
    ) ?? {};
  const collapsed = new Set(
    context.workspaceState.get<string[]>(collapsedKey(uri)) ?? []
  );
  const colors =
    context.workspaceState.get<Record<string, string>>(colorsKey(uri)) ??
    {};

  const schema = toLayoutSchema(data, { collapsed, scale: 1 });
  for (let index = 0; index < schema.tables.length; index++) {
    const node = data.nodes[index]!;
    const color = resolveStoredColor(colors[node.id]);
    if (color) schema.tables[index]!.header = color;
  }

  const mode = normalizeLayout(
    vscode.workspace
      .getConfiguration("yeti")
      .get<string>("diagram.layout", "snowflake")
  );
  const placement = layoutModeToPlacement(mode);
  const spacing = readSpacing();
  const complete = data.nodes.every((node) => positions[node.id]);

  let diagram: Diagram;
  if (complete) {
    const boxes = boxesFromPositions(schema, data, positions, collapsed);
    const paths = route(boxes, schema.links, { full: true });
    diagram = {
      boxes,
      paths,
      links: schema.links,
      algorithm: placement?.algorithm ?? "hierarchical",
      spacing,
      orientation: placement?.orientation ?? "horizontal",
      ...measure(boxes, paths),
    };
  } else {
    diagram = layout(schema, {
      ...(placement ?? {
        algorithm: "hierarchical" as const,
        orientation: "horizontal" as const,
      }),
      spacing,
      routing: "full",
    });
  }

  const svg = renderSvg(diagram, {
    notation: readNotation(),
    symbols: readSymbols(),
  });

  const base = basename(document.fileName).replace(/\.yeti$/i, "") || "schema";
  const defaultUri =
    document.uri.scheme === "file"
      ? vscode.Uri.file(join(dirname(document.uri.fsPath), `${base}-${mode}.svg`))
      : undefined;
  const target = await vscode.window.showSaveDialog({
    filters: { "SVG image": ["svg"] },
    saveLabel: "Export SVG",
    defaultUri,
  });
  if (!target) return false;

  await vscode.workspace.fs.writeFile(
    target,
    new TextEncoder().encode(svg)
  );
  void vscode.window.showInformationMessage("Yeti: Exported SVG.");
  return true;
}
