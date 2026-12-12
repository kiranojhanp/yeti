import type { DiagramData, DiagramLayout, DiagramNode } from "./data";
import { toLayoutSchema } from "./layout/adapter";
import { placementKey, samePlacement, type PlacementKey } from "./layout/cache";
import {
  layout,
  type Diagram as EngineDiagram,
} from "./layout/layout";
import { measure } from "./layout/measure";
import { layoutModeToPlacement } from "./layout/modes";
import type { Box, LayoutSchema } from "./layout/model";
import { forest } from "./layout/radial";
import { route } from "./layout/route";
import { renderContent } from "./layout/svg";
import type { Notation, SymbolsMode } from "./layout/symbols";
import { diagramMarkup } from "./markup";
import { injectDiagramStyles } from "./styles";
import { applyTheme, resolveScale, type DiagramTheme } from "./theme";

export type Dialect = "postgres" | "mysql" | "sqlite" | "mssql";

interface Position {
  x: number;
  y: number;
}

type Positions = Record<string, Position>;

export interface DiagramDataMessage {
  type: "data";
  data: DiagramData;
  dialect: Dialect;
  positions: Positions;
  collapsed: string[];
  colors?: Record<string, string>;
  layout: DiagramLayout;
  /** Target gap between cards in px. Defaults to 80. */
  spacing?: number;
  notation?: Notation;
  symbols?: SymbolsMode;
  /** Fixed field font size in px. Omit or set to 0 to infer from the host. */
  fontSize?: number;
  /** Host editor font size, used when CSS variables are unavailable. */
  editorFontSize?: number;
}

interface State {
  data: DiagramData | null;
  dialect: Dialect;
  positions: Positions;
  collapsed: Set<string>;
  colors: Record<string, string>;
  layout: DiagramLayout;
  spacing: number;
  notation: Notation;
  symbols: SymbolsMode;
  schema: LayoutSchema | null;
  diagram: EngineDiagram | null;
  placementKey: PlacementKey | null;
  pendingPlacement: boolean;
  uiScale: number;
  fontSizeOverride: number;
  editorFontSize: number;
  theme: DiagramTheme;
  scale: number;
  tx: number;
  ty: number;
  hasRendered: boolean;
}

const MIN_SCALE = 0.05;
const MAX_SCALE = 4;
const FIT_PADDING = 24;

export interface DiagramMountOptions {
  container: HTMLElement;
  /** Send an action such as generate, selectDialect, or setLayout. */
  postMessage?: (message: unknown) => void;
}

export interface DiagramInstance {
  setData(message: DiagramDataMessage): void;
  setDialect(dialect: Dialect): void;
  setBusy(value: boolean): void;
  setStatus(message: string): void;
  refreshTheme(): void;
  destroy(): void;
}

export function mountDiagram(options: DiagramMountOptions): DiagramInstance {
  const container = options.container;

  if (!container.querySelector(".yeti-diagram")) {
    container.innerHTML = diagramMarkup();
  }

  injectDiagramStyles(container.ownerDocument);

  const rootElement = container.querySelector<HTMLElement>(".yeti-diagram");
  if (!rootElement) {
    throw new Error("Yeti diagram: missing .yeti-diagram root");
  }
  const root: HTMLElement = rootElement;
  const canvasElement = root.querySelector<SVGSVGElement>("#yeti-canvas");
  const worldElement = root.querySelector<SVGGElement>("#yeti-world");
  if (!canvasElement || !worldElement) {
    throw new Error("Yeti diagram: missing canvas");
  }
  const canvas: SVGSVGElement = canvasElement;
  const world: SVGGElement = worldElement;

  const controller = new AbortController();
  const postMessage = options.postMessage ?? (() => {});
  const initial = resolveScale(root, 0);

  const state: State = {
    data: null,
    dialect: "postgres",
    positions: {},
    collapsed: new Set(),
    colors: {},
    layout: "snowflake",
    spacing: 80,
    notation: "crows-foot",
    symbols: "auto",
    schema: null,
    diagram: null,
    placementKey: null,
    pendingPlacement: false,
    uiScale: initial.scale,
    fontSizeOverride: 0,
    editorFontSize: 0,
    theme: initial.theme,
    scale: 1,
    tx: 0,
    ty: 0,
    hasRendered: false,
  };
  applyTheme(root, state.theme, state.uiScale);

  function scalePositions(
    positions: Positions,
    factor: number
  ): Positions {
    const scaled: Positions = {};
    for (const [id, position] of Object.entries(positions)) {
      scaled[id] = {
        x: position.x * factor,
        y: position.y * factor,
      };
    }
    return scaled;
  }

  function positionsFromDiagram(diagram: EngineDiagram): Positions {
    const positions: Positions = {};
    for (const box of diagram.boxes) {
      const node = state.data?.nodes[box.id];
      if (!node) continue;
      positions[node.id] = {
        x: box.x - box.w / 2,
        y: box.y - box.h / 2,
      };
    }
    return positions;
  }

  function boxesFromPositions(schema: LayoutSchema): Box[] {
    const data = state.data!;
    const boxes: Box[] = data.nodes.map((node, id) => {
      const table = schema.tables[id]!;
      const position = state.positions[node.id] ?? { x: 0, y: 0 };
      return {
        ...table,
        id,
        x: position.x + table.w / 2,
        y: position.y + table.h / 2,
        depth: -1,
        role: 0,
        collapsed: state.collapsed.has(node.id),
      };
    });
    forest(schema, boxes);
    return boxes;
  }

  function routeFromPositions(schema: LayoutSchema): EngineDiagram {
    const placement =
      layoutModeToPlacement(state.layout) ?? {
        algorithm: "hierarchical" as const,
        orientation: "horizontal" as const,
      };
    const boxes = boxesFromPositions(schema);
    const paths = route(boxes, schema.links, { full: true });
    return {
      boxes,
      paths,
      links: schema.links,
      algorithm: placement.algorithm,
      spacing: state.spacing * state.uiScale,
      orientation: placement.orientation,
      ...measure(boxes, paths),
    };
  }

  function applyData(payload: DiagramDataMessage): void {
    const firstLoad = state.data === null;
    const fileChanged =
      state.data?.fileName !== payload.data.fileName ||
      state.data?.filePath !== payload.data.filePath;

    state.fontSizeOverride = payload.fontSize ?? 0;
    state.editorFontSize = payload.editorFontSize ?? 0;
    const resolved = resolveScale(
      root,
      payload.fontSize,
      state.editorFontSize
    );
    const nextScale = resolved.scale;
    const scaleChanged = nextScale !== state.uiScale;

    const nextLayout = payload.layout ?? state.layout;
    const layoutChanged = nextLayout !== state.layout;
    const nextSpacing = payload.spacing ?? state.spacing;
    const spacingChanged = nextSpacing !== state.spacing;

    // The viewer owns automatic placement. Persisted positions from the old
    // draggable-card UI are intentionally ignored; only a font-scale change
    // rescales the in-memory layout.
    if (fileChanged) {
      state.positions = {};
    } else if (scaleChanged && Object.keys(state.positions).length) {
      state.positions = scalePositions(
        state.positions,
        nextScale / state.uiScale
      );
    }

    state.data = payload.data;
    state.dialect = payload.dialect;
    state.layout = nextLayout;
    state.spacing = nextSpacing;
    state.notation = payload.notation ?? state.notation;
    state.symbols = payload.symbols ?? state.symbols;
    state.collapsed = new Set(payload.collapsed ?? []);
    state.colors = payload.colors ?? {};
    state.uiScale = nextScale;
    state.theme = resolved.theme;
    applyTheme(root, state.theme, state.uiScale);

    state.pendingPlacement =
      !firstLoad && (layoutChanged || spacingChanged);
    if (fileChanged || state.pendingPlacement) {
      state.placementKey = null;
      state.diagram = null;
    }
    if (fileChanged || state.pendingPlacement) {
      state.hasRendered = false;
    }

    render();
  }

  function render(): void {
    const data = state.data;
    if (!data || !data.hasSchema || data.nodes.length === 0) {
      world.replaceChildren();
      state.diagram = null;
      state.schema = null;
      return;
    }

    const schema = toLayoutSchema(data, {
      collapsed: state.collapsed,
      scale: state.uiScale,
    });
    for (let index = 0; index < schema.tables.length; index++) {
      const color = state.colors[data.nodes[index]!.id];
      if (color) schema.tables[index]!.header = color;
    }
    state.schema = schema;

    const placement = layoutModeToPlacement(state.layout) ?? {
      algorithm: "hierarchical" as const,
      orientation: "horizontal" as const,
    };
    const key = placementKey(schema, placement, state.spacing);
    const needsLayout = !data.nodes.every(
      (node) => state.positions[node.id]
    );
    const shouldPlace =
      state.pendingPlacement ||
      needsLayout ||
      (state.placementKey !== null &&
        !samePlacement(state.placementKey, key));

    if (shouldPlace) {
      try {
        const diagram = layout(schema, {
          ...placement,
          spacing: state.spacing * state.uiScale,
          routing: "full",
        });
        state.positions = positionsFromDiagram(diagram);
        state.diagram = diagram;
        state.placementKey = key;
      } catch (error) {
        console.error("Yeti diagram layout failed", error);
        state.positions = {};
        state.diagram = routeFromPositions(schema);
      }
    } else {
      if (!state.placementKey) state.placementKey = key;
      state.diagram = routeFromPositions(schema);
    }
    state.pendingPlacement = false;

    if (!state.diagram) return;
    world.dataset.symbols = state.symbols;
    world.innerHTML = renderContent(state.diagram, {
      notation: state.notation,
      symbols: state.symbols,
      interactive: true,
    });

    if (!state.hasRendered || shouldPlace) {
      fit();
      state.hasRendered = true;
    }
  }

  function applyTransform(): void {
    world.setAttribute(
      "transform",
      `translate(${state.tx} ${state.ty}) scale(${state.scale})`
    );
  }

  function fit(): void {
    const diagram = state.diagram;
    if (!diagram) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, diagram.width);
    const height = Math.max(1, diagram.height);
    const scale = Math.min(
      (rect.width - FIT_PADDING * 2) / width,
      (rect.height - FIT_PADDING * 2) / height,
      1.2
    );
    state.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
    state.tx =
      rect.width / 2 -
      (diagram.left + diagram.width / 2) * state.scale;
    state.ty =
      rect.height / 2 -
      (diagram.top + diagram.height / 2) * state.scale;
    applyTransform();
  }

  function zoomAt(x: number, y: number, factor: number): void {
    const next = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, state.scale * factor)
    );
    if (next === state.scale) return;
    state.tx = x - ((x - state.tx) / state.scale) * next;
    state.ty = y - ((y - state.ty) / state.scale) * next;
    state.scale = next;
    applyTransform();
  }

  function activateEdge(element: Element | null): void {
    for (const edge of Array.from(
      world.querySelectorAll<SVGGElement>("[data-edge]")
    )) {
      edge.classList.toggle("is-active", edge === element);
    }
  }

  canvas.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const nodeElement = target?.closest("[data-node]");
    if (!nodeElement) return;
    const index = Number(nodeElement.getAttribute("data-node"));
    const node: DiagramNode | undefined = state.data?.nodes[index];
    if (!node) return;
    postMessage({
      type: "reveal",
      file: node.file,
      line: node.line,
      column: node.column ?? 1,
    });
  });

  canvas.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target as Element | null;
      const nodeElement = target?.closest("[data-node]");
      if (!nodeElement) return;
      event.preventDefault();
      const index = Number(nodeElement.getAttribute("data-node"));
      const node = state.data?.nodes[index];
      if (!node) return;
      postMessage({
        type: "reveal",
        file: node.file,
        line: node.line,
        column: node.column ?? 1,
      });
    },
    { signal: controller.signal }
  );

  canvas.addEventListener("pointerover", (event) => {
    const target = event.target as Element | null;
    const edge = target?.closest("[data-edge]") ?? null;
    if (edge) activateEdge(edge);
  });

  canvas.addEventListener("pointerout", (event) => {
    const target = event.target as Element | null;
    const edge = target?.closest("[data-edge]");
    if (!edge) return;
    const related = event.relatedTarget;
    if (related instanceof Node && edge.contains(related)) return;
    activateEdge(null);
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAt(
        event.clientX - rect.left,
        event.clientY - rect.top,
        Math.exp(-event.deltaY * 0.0015)
      );
    },
    { passive: false, signal: controller.signal }
  );

  let resizeTimer: number | undefined;
  const resizeObserver = new ResizeObserver(() => {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resizeTimer = undefined;
      if (state.diagram) fit();
    }, 120);
  });
  resizeObserver.observe(canvas);

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest("[data-node]") || target?.closest("[data-edge]")) {
      return;
    }

    const start = {
      x: event.clientX,
      y: event.clientY,
      tx: state.tx,
      ty: state.ty,
    };
    canvas.classList.add("grabbing");
    canvas.setPointerCapture(event.pointerId);

    const move = (moveEvent: PointerEvent) => {
      state.tx = start.tx + (moveEvent.clientX - start.x);
      state.ty = start.ty + (moveEvent.clientY - start.y);
      applyTransform();
    };
    const up = () => {
      canvas.classList.remove("grabbing");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };

    window.addEventListener("pointermove", move, {
      signal: controller.signal,
    });
    window.addEventListener("pointerup", up, { signal: controller.signal });
  });

  return {
    setData: applyData,
    setDialect: (dialect) => {
      state.dialect = dialect;
    },
    setBusy: () => {},
    setStatus: () => {},
    refreshTheme: () => {
      const resolved = resolveScale(
        root,
        state.fontSizeOverride,
        state.editorFontSize
      );
      if (resolved.scale !== state.uiScale) {
        state.positions = scalePositions(
          state.positions,
          resolved.scale / state.uiScale
        );
        state.uiScale = resolved.scale;
        state.theme = resolved.theme;
        state.pendingPlacement = true;
        state.hasRendered = false;
        applyTheme(root, state.theme, state.uiScale);
        render();
      }
    },
    destroy: () => {
      controller.abort();
      resizeObserver.disconnect();
      root.remove();
    },
  };
}
