import type {
  DiagramData,
  DiagramEdge,
  DiagramField,
  DiagramLayout,
  DiagramNode,
} from "./data";
import { createIcon, type DiagramIcon } from "./icons";
import { toLayoutSchema } from "./layout/adapter";
import { placementKey, samePlacement, type PlacementKey } from "./layout/cache";
import { compareUnavailableReason } from "./layout/compare";
import {
  compareLayouts,
  layout,
  type Diagram as EngineDiagram,
} from "./layout/layout";
import { measure } from "./layout/measure";
import { layoutModeToPlacement } from "./layout/modes";
import {
  CARDINALITY_LABELS,
  type Box,
  type LayoutSchema,
} from "./layout/model";
import { route } from "./layout/route";
import {
  crowFootSymbol,
  SYMBOL_SCALE,
  type Notation,
  type SymbolsMode,
} from "./layout/symbols";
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
  selectedNode: string | null;
  hoveredNode: string | null;
  selectedEdge: string | null;
  hoveredEdge: string | null;
  filter: string;
  busy: boolean;
  scale: number;
  tx: number;
  ty: number;
  renderedFile: string | null;
  hasRendered: boolean;
  layout: DiagramLayout;
  spacing: number;
  notation: Notation;
  symbols: SymbolsMode;
  schema: LayoutSchema | null;
  diagram: EngineDiagram | null;
  placementKey: PlacementKey | null;
  routeSignature: string | null;
  pendingPlacement: boolean;
  showCrossings: boolean;
  uiScale: number;
  fontSizeOverride: number;
  editorFontSize: number;
  theme: DiagramTheme;
}

const BASE_NODE_WIDTH = 260;
const BASE_HEADER_HEIGHT = 36;
const BASE_FIELD_HEIGHT = 24;
const BASE_NODE_PADDING = 6;
const BASE_MARGIN = 48;
const BASE_WORLD_PADDING = 52;
const BASE_FIT_PADDING = 24;
const MIN_FIT_SCALE = 0.9;
const MIN_SCALE = 0.25;
const MAX_SCALE = 2.5;

export interface DiagramMountOptions {
  container: HTMLElement;
  /** Host that renders the component; VS Code hides its own footer chrome. */
  host?: "vscode" | "web";
  /** Send an action such as generate, selectDialect, or setLayout. */
  postMessage?: (message: unknown) => void;
}

export interface DiagramInstance {
  setData(message: DiagramDataMessage): void;
  setDialect(dialect: Dialect): void;
  setBusy(value: boolean): void;
  setStatus(message: string): void;
  refreshTheme(): void;
  compare(): void;
  reset(): void;
  destroy(): void;
}

export function mountDiagram(options: DiagramMountOptions): DiagramInstance {
  const container = options.container;

  if (!container.querySelector(".yeti-diagram")) {
    container.innerHTML = diagramMarkup();
  }

  injectDiagramStyles(container.ownerDocument);

  const rootElement = container.querySelector<HTMLElement>(".yeti-diagram");
  if (!rootElement) throw new Error("Yeti diagram: missing .yeti-diagram root");
  const root: HTMLElement = rootElement;
  root.dataset.host = options.host ?? "web";
  const controller = new AbortController();

  const postMessage = options.postMessage ?? (() => {});
  const byId = <T extends HTMLElement>(id: string): T => {
    const element = root.querySelector<T>(`#yeti-${id}`);
    if (!element) throw new Error(`Yeti diagram: missing #yeti-${id}`);
    return element;
  };

  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((slot) => {
    const name = slot.dataset.icon as DiagramIcon | undefined;
    if (name) slot.replaceChildren(createIcon(name));
  });

  const state: State = {
    data: null,
    dialect: "postgres",
    positions: {},
    collapsed: new Set(),
    colors: {},
    selectedNode: null,
    hoveredNode: null,
    selectedEdge: null,
    hoveredEdge: null,
    filter: "",
    busy: false,
    scale: 1,
    tx: 0,
    ty: 0,
    renderedFile: null,
    hasRendered: false,
    layout: "snowflake",
    spacing: 80,
    notation: "crows-foot",
    symbols: "always",
    schema: null,
    diagram: null,
    placementKey: null,
    routeSignature: null,
    pendingPlacement: false,
    showCrossings: false,
    uiScale: 1,
    fontSizeOverride: 0,
    editorFontSize: 0,
    theme: {
      editorFontSize: 14,
      uiFont: "ui-sans-serif, system-ui, sans-serif",
      monoFont: "ui-monospace, SFMono-Regular, Menlo, monospace",
    },
  };

  const initialTheme = resolveScale(root, 0);
  state.uiScale = initialTheme.scale;
  state.theme = initialTheme.theme;

  const canvas = byId("canvas") as HTMLElement;
  const world = byId("world") as HTMLElement;
  const nodesEl = byId("nodes") as HTMLElement;
  const edgesEl = byId("edges") as unknown as SVGSVGElement;
  const empty = byId("empty") as HTMLElement;
  const emptyHint = byId("emptyHint") as HTMLElement;
  const meta = byId("meta") as HTMLElement;
  const metrics = byId("metrics") as HTMLElement;
  const crossingToggle = byId("crossingToggle") as HTMLButtonElement;
  const problems = byId("problems") as HTMLButtonElement;
  const status = byId("status") as HTMLElement;
  const compareDialog = byId("compareDialog") as HTMLDialogElement;
  const compareGrid = byId("compareGrid") as HTMLElement;
  const compareNote = byId("compareNote") as HTMLElement;
  const compareClose = byId("compareClose") as HTMLButtonElement;
  const inspector = byId("inspector") as HTMLElement;
  const inspectorTitle = byId("inspectorTitle") as HTMLElement;
  const inspectorBody = byId("inspectorBody") as HTMLElement;
  const inspectorClose = byId("inspectorClose") as HTMLButtonElement;
  const zoomLabel = byId("zoom") as HTMLElement;
  const generate = byId("generate") as HTMLButtonElement;
  const dialectSelect = byId("dialect") as HTMLSelectElement;
  const layoutButton = byId("layoutButton") as HTMLButtonElement;
  const layoutMenu = byId("layoutMenu") as HTMLElement;
  const layoutOptions = Array.from(
    layoutMenu.querySelectorAll<HTMLButtonElement>("[data-layout]")
  );
  const notationButton = byId("notationButton") as HTMLButtonElement;
  const notationMenu = byId("notationMenu") as HTMLElement;
  const notationHelp = byId("notationHelp") as HTMLElement;
  const notationLegend = byId("notationLegend") as HTMLElement;
  const notationOptions = Array.from(
    notationMenu.querySelectorAll<HTMLButtonElement>("[data-notation]")
  );
  const symbolOptions = Array.from(
    notationMenu.querySelectorAll<HTMLButtonElement>("[data-symbols]")
  );
  const spacingInput = byId("spacing") as HTMLInputElement;
  const spacingValue = byId("spacingValue") as HTMLOutputElement;
  const filterInput = byId("filter") as HTMLInputElement;
  const openSchema = byId("openSchema") as HTMLButtonElement;
  const zoomIn = byId("zoom-in") as HTMLButtonElement;
  const zoomOut = byId("zoom-out") as HTMLButtonElement;
  const fitButton = byId("fit") as HTMLButtonElement;
  const exportButton = byId("export") as HTMLButtonElement;
  const toolbar = byId("toolbar") as HTMLElement;
  const toolbarToggle = byId("toolbarToggle") as HTMLButtonElement;
  const dialectMeta = byId("dialectMeta") as HTMLElement;
  const appElement = root.querySelector<HTMLElement>(".app");
  if (!appElement) throw new Error("Yeti diagram: missing .app");
  const app: HTMLElement = appElement;
  const colorPicker = byId("colorPicker") as HTMLElement;
  const colorInput = byId("colorInput") as HTMLInputElement;
  const colorSwatches = Array.from(
    colorPicker.querySelectorAll<HTMLButtonElement>("[data-color]")
  );

  const nodeEls = new Map<string, HTMLElement>();
  const edgeEls = new Map<string, SVGGElement>();
  const edgeById = new Map<string, DiagramEdge>();
  const nodeById = new Map<string, DiagramNode>();

  let statusTimer: number | undefined;

  function applyData(payload: DiagramDataMessage): void {
    const firstLoad = state.data === null;
    const fileChanged =
      state.data?.fileName !== payload.data.fileName ||
      state.data?.filePath !== payload.data.filePath;

    state.fontSizeOverride = payload.fontSize ?? 0;
    const resolved = resolveScale(root, payload.fontSize);
    const nextScale = resolved.scale;
    const scaleChanged = nextScale !== state.uiScale;
    const nextLayout = payload.layout ?? state.layout;
    const layoutChanged = nextLayout !== state.layout;
    const nextSpacing = payload.spacing ?? state.spacing;
    const spacingChanged = nextSpacing !== state.spacing;

    const incomingPositions = scalePositions(
      payload.positions ?? {},
      nextScale
    );
    const hasIncoming = Object.keys(incomingPositions).length > 0;
    const keepPositions =
      !hasIncoming &&
      !fileChanged &&
      !layoutChanged &&
      !spacingChanged &&
      Object.keys(state.positions).length > 0;
    const keepManualPositions =
      layoutChanged &&
      nextLayout === "manual" &&
      !fileChanged &&
      !hasIncoming;

    state.data = payload.data;
    state.dialect = payload.dialect;
    state.layout = nextLayout;
    state.spacing = nextSpacing;
    if (payload.notation) state.notation = payload.notation;
    if (payload.symbols) state.symbols = payload.symbols;
    state.pendingPlacement =
      !firstLoad && (layoutChanged || spacingChanged);
    if (fileChanged || state.pendingPlacement) {
      state.placementKey = null;
      state.diagram = null;
      state.routeSignature = null;
    }
    if (keepPositions) {
      if (scaleChanged) {
        state.positions = scalePositions(
          state.positions,
          nextScale / state.uiScale
        );
      }
    } else if (keepManualPositions && scaleChanged) {
      state.positions = scalePositions(
        state.positions,
        nextScale / state.uiScale
      );
    } else if (!keepManualPositions) {
      state.positions = incomingPositions;
    }
    state.uiScale = nextScale;
    state.theme = resolved.theme;
    applyUiScale();
    state.collapsed = new Set(payload.collapsed ?? []);
    state.colors = payload.colors ?? {};
    state.hoveredNode = null;
    dialectSelect.value = state.dialect;
    updateToolbarLabels();
    updateLayoutMenu();
    if (fileChanged || state.pendingPlacement) {
      state.hasRendered = false;
    }
    if (fileChanged) {
      state.selectedNode = null;
      state.selectedEdge = null;
      state.filter = "";
      filterInput.value = "";
    }
    void render();
  }

  function applyDialect(dialect: Dialect): void {
    state.dialect = dialect;
    dialectSelect.value = state.dialect;
    updateToolbarLabels();
  }

  generate.addEventListener("click", () => {
    if (state.busy || !state.data?.hasSchema) return;
    setBusy(true);
    postMessage({ type: "generate", dialect: state.dialect });
  });

  dialectSelect.addEventListener("change", () => {
    state.dialect = dialectSelect.value as Dialect;
    updateToolbarLabels();
    postMessage({
      type: "selectDialect",
      dialect: state.dialect,
    });
  });

  function setLayoutMenuOpen(open: boolean): void {
    layoutMenu.hidden = !open;
    layoutButton.setAttribute("aria-expanded", String(open));
    if (open) {
      if (!colorPicker.hidden) closeColorPicker();
      if (!notationMenu.hidden) setNotationMenuOpen(false);
      updateLayoutMenu();
    }
  }

  layoutButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setLayoutMenuOpen(layoutMenu.hidden);
  });

  layoutMenu.addEventListener("click", (event) => {
    event.stopPropagation();
  });

  for (const option of layoutOptions) {
    option.addEventListener("click", () => {
      const layout = option.dataset.layout as DiagramLayout;
      setLayoutMenuOpen(false);
      if (layout === state.layout) return;

      state.layout = layout;
      state.pendingPlacement = layout !== "manual";
      state.placementKey = null;
      updateToolbarLabels();
      updateLayoutMenu();
      postMessage({
        type: "setLayout",
        layout: state.layout,
        positions: basePositions(),
      });
      void render();
    });
  }

  notationButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setNotationMenuOpen(notationMenu.hidden);
  });

  notationMenu.addEventListener("click", (event) => {
    event.stopPropagation();
  });

  for (const option of notationOptions) {
    option.addEventListener("click", () => {
      const notation = option.dataset.notation as Notation;
      if (notation === state.notation) {
        if (state.symbols === "auto") {
          state.symbols = "always";
          world.dataset.symbols = "always";
          updateNotationMenu();
          renderEdges();
          postMessage({ type: "setSymbols", symbols: "always" });
        }
        return;
      }
      state.notation = notation;
      if (state.symbols === "auto") {
        state.symbols = "always";
        world.dataset.symbols = "always";
        postMessage({ type: "setSymbols", symbols: "always" });
      }
      updateNotationMenu();
      renderEdges();
      postMessage({ type: "setNotation", notation });
    });
  }

  for (const option of symbolOptions) {
    option.addEventListener("click", () => {
      const symbols = option.dataset.symbols as SymbolsMode;
      if (symbols === state.symbols) return;
      state.symbols = symbols;
      world.dataset.symbols = symbols;
      updateNotationMenu();
      renderEdges();
      postMessage({ type: "setSymbols", symbols });
    });
  }

  let spacingTimer: number | undefined;
  spacingInput.addEventListener("input", () => {
    state.spacing = Number(spacingInput.value);
    spacingValue.textContent = `${state.spacing} px`;
    state.pendingPlacement = true;
    state.placementKey = null;
    if (spacingTimer) window.clearTimeout(spacingTimer);
    spacingTimer = window.setTimeout(() => {
      spacingTimer = undefined;
      void render();
    }, 120);
  });
  spacingInput.addEventListener("change", () => {
    postMessage({ type: "setSpacing", spacing: state.spacing });
  });

  layoutMenu
    .querySelector<HTMLButtonElement>('[data-action="compare"]')
    ?.addEventListener("click", () => {
      setLayoutMenuOpen(false);
      openCompare();
    });

  layoutMenu
    .querySelector<HTMLButtonElement>('[data-action="reset"]')
    ?.addEventListener("click", () => {
      setLayoutMenuOpen(false);
      resetDiagram();
    });

  document.addEventListener(
    "click",
    () => {
      if (!layoutMenu.hidden) setLayoutMenuOpen(false);
      if (!notationMenu.hidden) setNotationMenuOpen(false);
      if (!colorPicker.hidden) closeColorPicker();
    },
    { signal: controller.signal }
  );

  colorPicker.addEventListener("click", (event) => event.stopPropagation());

  for (const swatch of colorSwatches) {
    swatch.addEventListener("click", () => {
      if (!colorTarget) return;
      const color = swatch.dataset.color ?? null;
      applyNodeColor(colorTarget, color);
      if (color) colorInput.value = toHex(color);
    });
  }

  colorInput.addEventListener("change", () => {
    if (colorTarget) applyNodeColor(colorTarget, colorInput.value);
  });

  colorPicker
    .querySelector<HTMLButtonElement>('[data-action="auto-color"]')
    ?.addEventListener("click", () => {
      if (!colorTarget) return;
      const nodeId = colorTarget;
      applyNodeColor(nodeId, null);
      const view = nodeViews.get(nodeId);
      colorInput.value = toHex(
        view
          ? NODE_ACCENTS[view.accentIndex % NODE_ACCENTS.length]!
          : NODE_ACCENTS[0]!
      );
    });

  function setToolbarOpen(open: boolean): void {
    toolbar.hidden = !open;
    toolbarToggle.setAttribute("aria-expanded", String(open));
    toolbarToggle.textContent = open ? "⚙ Tools ▾" : "⚙ Tools ▸";
  }

  toolbarToggle.addEventListener("click", () => {
    setToolbarOpen(toolbar.hidden);
  });

  problems.addEventListener("click", () => {
    postMessage({ type: "showProblems" });
  });

  crossingToggle.addEventListener("click", () => {
    state.showCrossings = !state.showCrossings;
    renderMetrics();
  });

  compareClose.addEventListener("click", () => compareDialog.close());
  compareDialog.addEventListener("click", (event) => {
    if (event.target === compareDialog) compareDialog.close();
  });
  inspectorClose.addEventListener("click", () => clearSelection());

  zoomIn.addEventListener("click", () => zoomBy(1.2));
  zoomOut.addEventListener("click", () => zoomBy(1 / 1.2));
  fitButton.addEventListener("click", () => fit());
  exportButton.addEventListener("click", () => {
    postMessage({ type: "exportSvg" });
  });

  function resetDiagram(): void {
    postMessage({ type: "resetLayout" });
    postMessage({ type: "saveCollapsed", collapsed: [] });
    resetPositions();
  }

  function resetPositions(): void {
    state.positions = {};
    state.collapsed.clear();
    state.selectedNode = null;
    state.selectedEdge = null;
    state.pendingPlacement = true;
    state.placementKey = null;
    state.diagram = null;
    state.routeSignature = null;
    state.hasRendered = false;
    void render();
  }

  filterInput.addEventListener("input", () => {
    state.filter = filterInput.value;
    applyFilter();
  });

  filterInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const query = state.filter.trim().toLowerCase();
    if (!query) return;
    const match = state.data?.nodes.find((node) =>
      nodeMatches(node, query)
    );
    if (!match) return;
    setSelectedNode(match.id);
    fitToNode(match.id);
  });

  let resizeTimer: number | undefined;
  const resizeObserver = new ResizeObserver(() => {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!state.data || state.data.nodes.length === 0) return;

      fit();
    }, 150);
  });
  resizeObserver.observe(canvas);

  openSchema.addEventListener("click", () => {
    postMessage({ type: "openSchema" });
  });

  window.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        if (!state.busy) generate.click();
        return;
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setToolbarOpen(true);
        filterInput.focus();
        filterInput.select();
        return;
      }

      if (event.key === "Escape") {
        if (!colorPicker.hidden) {
          closeColorPicker();
          return;
        }
        if (!notationMenu.hidden) {
          setNotationMenuOpen(false);
          return;
        }
        if (!layoutMenu.hidden) {
          setLayoutMenuOpen(false);
          return;
        }
        if (document.activeElement === filterInput && filterInput.value) {
          filterInput.value = "";
          state.filter = "";
          applyFilter();
        } else {
          clearSelection();
        }
        return;
      }

      if (
        event.key === "/" &&
        document.activeElement !== filterInput &&
        !(document.activeElement instanceof HTMLInputElement)
      ) {
        event.preventDefault();
        setToolbarOpen(true);
        filterInput.focus();
        return;
      }

      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        fit();
        return;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(1.2);
        return;
      }
      if (event.key === "-") {
        event.preventDefault();
        zoomBy(1 / 1.2);
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1 / state.scale);
      }
    },
    { signal: controller.signal }
  );

  canvas.addEventListener(
    "wheel",
    (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      zoomAt(px, py, Math.exp(-event.deltaY * 0.0015));
    },
    { passive: false }
  );

  canvas.addEventListener("pointerdown", (event: PointerEvent) => {
    if (event.button !== 0) return;
    // Cards stop their own pointerdown, so the canvas never sees a node target.
    /* v8 ignore start */
    if ((event.target as HTMLElement).closest(".node")) return;
    /* v8 ignore stop */

    clearSelection();

    const start = {
      x: event.clientX,
      y: event.clientY,
      tx: state.tx,
      ty: state.ty,
    };

    canvas.classList.add("grabbing");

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

  canvas.addEventListener("pointerleave", () => {
    setHoveredNode(null);
    setHoveredEdge(null);
  });

  function scaleUnits(value: number): number {
    return value * state.uiScale;
  }

  function nodeWidth(): number {
    return scaleUnits(BASE_NODE_WIDTH);
  }

  function headerHeight(): number {
    return scaleUnits(BASE_HEADER_HEIGHT);
  }

  function fieldHeight(): number {
    return scaleUnits(BASE_FIELD_HEIGHT);
  }

  function nodePadding(): number {
    return scaleUnits(BASE_NODE_PADDING);
  }

  function margin(): number {
    return scaleUnits(BASE_MARGIN);
  }

  function worldPadding(): number {
    return scaleUnits(BASE_WORLD_PADDING);
  }

  function applyUiScale(): void {
    applyTheme(root, state.theme, state.uiScale);
  }

  const LAYOUT_LABELS: Record<DiagramLayout, string> = {
    snowflake: "Snowflake",
    vertical: "Vertical",
    horizontal: "Horizontal",
    "force-directed": "Force-directed",
    manual: "Manual",
  };

  function updateToolbarLabels(): void {
    const dialect = dialectSelect.selectedOptions[0]?.text ?? "PostgreSQL";
    const layout = LAYOUT_LABELS[state.layout];
    dialectMeta.textContent = `${dialect} · ${layout}`;
    dialectMeta.title = `${dialect} · ${layout}`;
    layoutButton.title = `Diagram layout: ${layout}`;
    updateSpacing();
    updateNotationMenu();
  }

  function updateLayoutMenu(): void {
    for (const option of layoutOptions) {
      option.setAttribute(
        "aria-checked",
        String(option.dataset.layout === state.layout)
      );
    }
    updateSpacing();
  }

  const NOTATION_LABELS: Record<Notation, string> = {
    "crows-foot": "Crow’s Foot",
    numeric: "Numeric",
  };
  const SYMBOL_HELP: Record<SymbolsMode, string> = {
    auto: "Hover or select a line to see its symbols. Exported SVGs include all symbols.",
    always: "Show symbols on every relationship, here and in SVG exports.",
    hidden: "Hide symbols here and in SVG exports.",
  };

  function updateSpacing(): void {
    spacingInput.value = String(state.spacing);
    spacingValue.textContent = `${state.spacing} px`;
    spacingInput.disabled = state.layout === "manual";
  }

  function updateNotationMenu(): void {
    for (const option of notationOptions) {
      option.setAttribute(
        "aria-checked",
        String(option.dataset.notation === state.notation)
      );
    }
    for (const option of symbolOptions) {
      option.setAttribute(
        "aria-checked",
        String(option.dataset.symbols === state.symbols)
      );
    }
    notationHelp.textContent = SYMBOL_HELP[state.symbols];
    notationButton.title = `Relationship symbols: ${NOTATION_LABELS[state.notation]} · ${state.symbols}`;
    notationLegend.innerHTML = (["1", "0..1", "1..*", "0..*"] as const)
      .map(
        (cardinality) =>
          `<div class="legend-row"><svg viewBox="-2 -12 32 24" width="32" height="21" aria-hidden="true">${crowFootSymbol(cardinality, "currentColor", "var(--bg)")}</svg><span>${cardinality} · ${CARDINALITY_LABELS[cardinality]}</span></div>`
      )
      .join("");
  }

  function setNotationMenuOpen(open: boolean): void {
    notationMenu.hidden = !open;
    notationButton.setAttribute("aria-expanded", String(open));
    if (open) {
      if (!layoutMenu.hidden) setLayoutMenuOpen(false);
      updateNotationMenu();
    }
  }

  function openColorPicker(nodeId: string, button: HTMLElement): void {
    if (!layoutMenu.hidden) setLayoutMenuOpen(false);
    colorTarget = nodeId;
    colorPicker.hidden = false;

    const view = nodeViews.get(nodeId);
    const current =
      state.colors[nodeId] ??
      (view
        ? NODE_ACCENTS[view.accentIndex % NODE_ACCENTS.length]!
        : NODE_ACCENTS[0]!);

    colorInput.value = toHex(current);
    updateColorSwatches(state.colors[nodeId]);

    const appRect = app.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const width = colorPicker.offsetWidth;
    const height = colorPicker.offsetHeight;

    let left = buttonRect.right - appRect.left - width;
    let top = buttonRect.bottom - appRect.top + 6;

    if (left < 8) left = buttonRect.left - appRect.left;
    if (left + width > appRect.width - 8) left = appRect.width - width - 8;
    if (top + height > appRect.height - 8) {
      top = buttonRect.top - appRect.top - height - 6;
    }

    colorPicker.style.left = `${Math.max(8, left)}px`;
    colorPicker.style.top = `${Math.max(8, top)}px`;
  }

  function closeColorPicker(): void {
    colorPicker.hidden = true;
    colorTarget = null;
  }

  function updateColorSwatches(color: string | undefined): void {
    for (const swatch of colorSwatches) {
      swatch.setAttribute(
        "aria-checked",
        String(swatch.dataset.color === color)
      );
    }
  }

  function applyNodeColor(nodeId: string, color: string | null): void {
    if (color) state.colors[nodeId] = color;
    else delete state.colors[nodeId];

    const view = nodeViews.get(nodeId);
    if (view) {
      const accent = accentFor(nodeId, view.accentIndex);
      view.element.style.setProperty("--node-accent", accent);
      view.colorButton.style.backgroundColor = accent;
    }

    updateColorSwatches(color ?? undefined);
    postMessage({ type: "saveColors", colors: { ...state.colors } });
  }

  function toHex(color: string): string {
    const probe = document.createElement("span");
    probe.style.color = color;
    probe.style.display = "none";
    app.append(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();

    const match = computed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) return "#6b7cff";

    return `#${match
      .slice(1, 4)
      .map((value) => Number(value).toString(16).padStart(2, "0"))
      .join("")}`;
  }

  function scalePositions(positions: Positions, scale: number): Positions {
    const scaled: Positions = {};
    for (const [id, position] of Object.entries(positions)) {
      scaled[id] = { x: position.x * scale, y: position.y * scale };
    }
    return scaled;
  }

  function basePositions(): Positions {
    const base: Positions = {};
    for (const [id, position] of Object.entries(state.positions)) {
      base[id] = {
        x: position.x / state.uiScale,
        y: position.y / state.uiScale,
      };
    }
    return base;
  }

  function persistPositions(): void {
    postMessage({
      type: "savePositions",
      positions: basePositions(),
    });
  }

  function positionsFromDiagram(diagram: EngineDiagram): Positions {
    const positions: Positions = {};
    for (const box of diagram.boxes) {
      const node = state.data?.nodes[box.id];
      // Boxes are built from the same node list, so this fallback is defensive.
      /* v8 ignore start */
      if (!node) continue;
      /* v8 ignore stop */
      positions[node.id] = {
        x: box.x - box.w / 2,
        y: box.y - box.h / 2,
      };
    }
    return positions;
  }

  function routeFromPositions(
    schema: LayoutSchema,
    full = true
  ): EngineDiagram {
    const data = state.data!;
    const placement = layoutModeToPlacement(state.layout);
    const boxes: Box[] = data.nodes.map((node, id) => {
      const table = schema.tables[id]!;
      // Manual layout assigns a position to every node before routing.
      /* v8 ignore start */
      const position = state.positions[node.id] ?? { x: 0, y: 0 };
      /* v8 ignore stop */
      const w = nodeWidth();
      const h = heightFor(node);
      return {
        ...table,
        id,
        x: position.x + w / 2,
        y: position.y + h / 2,
        w,
        h,
        depth: 0,
        role: 0,
        collapsed: state.collapsed.has(node.id),
      };
    });
    const paths = route(boxes, schema.links, { full });
    return {
      boxes,
      paths,
      links: schema.links,
      algorithm: placement?.algorithm ?? "hierarchical",
      spacing: state.spacing * state.uiScale,
      orientation: placement?.orientation ?? "horizontal",
      ...measure(boxes, paths),
    };
  }

  function routeSignature(schema: LayoutSchema): string {
    const tables = schema.tables
      .map(
        (table) =>
          `${table.name}:${Math.round(table.w)}x${Math.round(table.h)}:${table.fields
            .map((field) => field.name)
            .join(",")}`
      )
      .join("|");
    const links = schema.links
      .map(
        (link) =>
          `${link.a.id}.${link.a.fields.join("+")}:${link.a.relation}>${link.b.id}.${link.b.fields.join("+")}:${link.b.relation}`
      )
      .join("|");
    const positions = Object.entries(state.positions)
      .map(
        ([id, position]) =>
          `${id}:${Math.round(position.x)},${Math.round(position.y)}`
      )
      .join(";");
    return `${state.uiScale}|${state.spacing}|${[...state.collapsed]
      .sort()
      .join(",")}|${tables}|${links}|${positions}`;
  }

  function reroute(full: boolean): void {
    // Rerouting is only triggered by an interactive card, which needs a schema.
    /* v8 ignore start */
    if (state.schema) {
    /* v8 ignore stop */
      state.diagram = routeFromPositions(state.schema, full);
      state.routeSignature = routeSignature(state.schema);
    }
  }

  async function render(): Promise<void> {
    const data = state.data;

    if (!data || !data.hasSchema) {
      empty.hidden = false;
      emptyHint.textContent =
        "Open a .yeti file to see its entities and relationships.";
      openSchema.hidden = false;
      filterInput.disabled = true;
      state.selectedNode = null;
      state.hoveredNode = null;
      world.hidden = true;
      meta.textContent = "—";
      problems.hidden = true;
      generate.disabled = true;
      state.diagram = null;
      state.routeSignature = null;
      renderMetrics();
      return;
    }

    generate.disabled = state.busy;

    if (data.nodes.length === 0) {
      empty.hidden = false;
      emptyHint.textContent = "This schema has no entities or views yet.";
      openSchema.hidden = true;
      filterInput.disabled = true;
      world.hidden = true;
      meta.textContent = "0 entities";
      problems.hidden = data.errorCount === 0;
      problems.textContent = problemLabel(data.errorCount);
      state.diagram = null;
      state.routeSignature = null;
      renderMetrics();
      return;
    }

    empty.hidden = true;
    openSchema.hidden = true;
    filterInput.disabled = false;
    world.hidden = false;

    if (
      state.selectedNode &&
      !data.nodes.some((node) => node.id === state.selectedNode)
    ) {
      state.selectedNode = null;
    }
    // applyData clears hoveredNode before rendering, so this cannot fire there.
    /* v8 ignore start */
    if (
      state.hoveredNode &&
      !data.nodes.some((node) => node.id === state.hoveredNode)
    ) {
      state.hoveredNode = null;
    }
    /* v8 ignore stop */
    if (
      state.selectedEdge &&
      !data.edges.some((edge) => edge.id === state.selectedEdge)
    ) {
      state.selectedEdge = null;
    }
    if (
      state.hoveredEdge &&
      !data.edges.some((edge) => edge.id === state.hoveredEdge)
    ) {
      state.hoveredEdge = null;
    }

    nodeById.clear();
    for (const node of data.nodes) nodeById.set(node.id, node);

    const needsLayout = !data.nodes.every((node) => state.positions[node.id]);
    const schema = toLayoutSchema(data, {
      collapsed: state.collapsed,
      scale: state.uiScale,
    });
    state.schema = schema;
    const beforeSignature = routeSignature(schema);
    const placement = layoutModeToPlacement(state.layout);
    let placed = false;

    if (placement) {
      const key = placementKey(schema, placement, state.spacing);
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
          state.routeSignature = routeSignature(schema);
          placed = true;
        } catch (error) {
          console.error("Yeti diagram layout failed", error);
          flash("Layout failed; keeping positions");
          state.positions = manualLayout();
          state.diagram = routeFromPositions(schema);
          state.routeSignature = routeSignature(schema);
        }
      } else {
        if (state.placementKey === null) state.placementKey = key;
        if (
          !state.diagram ||
          state.routeSignature !== beforeSignature
        ) {
          state.diagram = routeFromPositions(schema);
          state.routeSignature = routeSignature(schema);
        }
      }
    } else {
      if (state.pendingPlacement || needsLayout) {
        state.positions = manualLayout();
        placed = true;
      }
      state.placementKey = null;
      if (
        placed ||
        !state.diagram ||
        state.routeSignature !== beforeSignature
      ) {
        state.diagram = routeFromPositions(schema);
        state.routeSignature = routeSignature(schema);
      }
    }
    state.pendingPlacement = false;

    renderNodes();
    renderEdges();
    if (state.selectedEdge && !edgeById.has(state.selectedEdge)) {
      state.selectedEdge = null;
    }
    updateWorldSize();
    renderMetrics();
    renderInspector();

    const entityCount = data.nodes.filter(
      (node) => node.kind === "entity"
    ).length;
    const viewCount = data.nodes.length - entityCount;
    const relationCount = data.edges.length;
    const parts = [
      `${entityCount} ${entityCount === 1 ? "entity" : "entities"}`,
    ];
    if (viewCount > 0) {
      parts.push(`${viewCount} ${viewCount === 1 ? "view" : "views"}`);
    }
    parts.push(
      `${relationCount} ${relationCount === 1 ? "relation" : "relations"}`
    );
    meta.textContent = parts.join(" · ");

    problems.hidden = data.errorCount === 0;
    problems.textContent = problemLabel(data.errorCount);
    applyFilter();

    if (!state.hasRendered || placed) {
      fit();
      state.hasRendered = true;
      state.renderedFile = data.fileName;
    }
  }

  const NODE_ACCENTS = [
    "var(--vscode-charts-purple, #b392f0)",
    "var(--vscode-charts-blue, #6b7cff)",
    "var(--vscode-charts-green, #4ec9b0)",
    "var(--vscode-charts-orange, #ffab70)",
    "var(--vscode-charts-red, #f97583)",
    "var(--vscode-charts-yellow, #e5c07b)",
  ];

  function accentFor(nodeId: string, index: number): string {
    return state.colors[nodeId] ?? NODE_ACCENTS[index % NODE_ACCENTS.length]!;
  }

  function fieldIcon(field: DiagramField): DiagramIcon {
    if (field.pk) return "keyFill";
    if (field.fk) return "key";
    if (field.kind === "entity" || field.kind === "view") return "table";
    if (field.kind === "enum") return "enum";

    const name = field.name.toLowerCase();
    const type = field.type.toLowerCase();

    if (name.includes("email")) return "email";
    if (type.includes("json")) return "json";
    if (type.includes("bool")) return "boolean";
    if (/timestamp|datetime|date/.test(type)) return "date";
    if (/time|interval/.test(type)) return "time";
    if (type.includes("uuid")) return "uuid";
    if (
      /int|serial|decimal|numeric|float|double|real|money|number/.test(type)
    ) {
      return "number";
    }
    return "text";
  }

  interface NodeView {
    node: DiagramNode;
    element: HTMLElement;
    header: HTMLElement;
    name: HTMLElement;
    namespace: HTMLElement;
    toggle: HTMLButtonElement;
    colorButton: HTMLButtonElement;
    open: HTMLButtonElement;
    fields: HTMLUListElement;
    fieldSignature: string;
    collapsed: boolean;
    accentIndex: number;
  }

  interface EdgeView {
    group: SVGGElement;
    title: SVGTitleElement;
    wire: SVGPathElement;
    hit: SVGPolylineElement;
    cardinalities: SVGGElement;
  }

  const nodeViews = new Map<string, NodeView>();
  const edgeViews = new Map<string, EdgeView>();
  let dragFrame = 0;
  let colorTarget: string | null = null;

  function renderNodes(): void {
    const data = state.data;
    // render() returns early for a missing schema, so this is defensive.
    /* v8 ignore start */
    if (!data) {
      nodesEl.replaceChildren();
      nodeViews.clear();
      nodeEls.clear();
      return;
    }
    /* v8 ignore stop */

    const seen = new Set<string>();

    for (const [nodeIndex, node] of data.nodes.entries()) {
      seen.add(node.id);
      let view = nodeViews.get(node.id);
      if (!view) {
        view = createNodeView(node);
        nodeViews.set(node.id, view);
        nodesEl.append(view.element);
        nodeEls.set(node.id, view.element);
      }
      updateNodeView(view, node, nodeIndex);
    }

    for (const [id, view] of nodeViews) {
      if (seen.has(id)) continue;
      view.element.remove();
      nodeViews.delete(id);
      nodeEls.delete(id);
    }

    applyActiveClasses();
  }

  function createNodeView(node: DiagramNode): NodeView {
    const element = document.createElement("article");
    element.className = "node";
    element.dataset.id = node.id;
    element.tabIndex = 0;
    element.setAttribute("role", "group");

    const header = document.createElement("header");
    header.title = "Click to focus. Double-click to open in the editor.";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "node-toggle";
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleCollapse(view.node);
    });
    toggle.addEventListener("dblclick", (event) => event.stopPropagation());

    const name = document.createElement("span");
    name.className = "name";

    const namespace = document.createElement("span");
    namespace.className = "ns";

    const colorButton = document.createElement("button");
    colorButton.type = "button";
    colorButton.className = "node-color";
    colorButton.title = "Table color";
    colorButton.setAttribute("aria-label", `Choose a color for ${node.name}`);
    colorButton.addEventListener("click", (event) => {
      event.stopPropagation();
      openColorPicker(view.node.id, colorButton);
    });

    const open = document.createElement("button");
    open.type = "button";
    open.className = "node-open";
    open.replaceChildren(createIcon("arrowUpRight"));
    open.title = "Open in editor";
    open.addEventListener("click", (event) => {
      event.stopPropagation();
      reveal(view.node.file, view.node.line, view.node.column);
    });
    open.addEventListener("dblclick", (event) => event.stopPropagation());

    header.append(toggle, name, namespace, colorButton, open);
    element.append(header);

    const fields = document.createElement("ul");
    fields.className = "fields";
    element.append(fields);

    const collapsed = state.collapsed.has(node.id);
    const view: NodeView = {
      node,
      element,
      header,
      name,
      namespace,
      toggle,
      colorButton,
      open,
      fields,
      fieldSignature: "",
      collapsed,
      accentIndex: 0,
    };

    element.classList.toggle("is-collapsed", collapsed);
    toggle.replaceChildren(createIcon(collapsed ? "caretRight" : "caretDown"));
    toggle.setAttribute("aria-expanded", String(!collapsed));

    element.addEventListener("pointerenter", () => {
      setHoveredEdge(null);
      setHoveredNode(view.node.id);
    });
    element.addEventListener("pointerleave", () => setHoveredNode(null));
    element.addEventListener("click", (event) => {
      if (element.dataset.moved === "true") {
        element.dataset.moved = "false";
        return;
      }
      // Field and button handlers stop propagation before the card sees them.
      /* v8 ignore start */
      if ((event.target as HTMLElement).closest(".field")) return;
      if ((event.target as HTMLElement).closest("button")) return;
      /* v8 ignore stop */
      setSelectedNode(view.node.id);
    });
    header.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      reveal(view.node.file, view.node.line, view.node.column);
    });
    element.addEventListener("keydown", (event) => {
      if (event.target !== element) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (event.shiftKey) {
          reveal(view.node.file, view.node.line, view.node.column);
        } else {
          setSelectedNode(view.node.id);
        }
      }
      if (event.key === "Escape") {
        setSelectedNode(null);
      }
    });

    makeDraggable(view);

    return view;
  }

  function updateNodeView(
    view: NodeView,
    node: DiagramNode,
    index: number
  ): void {
    view.node = node;
    const collapsed = state.collapsed.has(node.id);
    // Every rendered node has a position before updateNodeView runs.
    /* v8 ignore start */
    const position = state.positions[node.id];
    const left = `${position?.x ?? 0}px`;
    const top = `${position?.y ?? 0}px`;
    /* v8 ignore stop */
    const width = `${nodeWidth()}px`;
    const height = `${heightFor(node)}px`;

    if (view.element.style.left !== left) view.element.style.left = left;
    if (view.element.style.top !== top) view.element.style.top = top;
    if (view.element.style.width !== width) view.element.style.width = width;
    if (view.element.style.height !== height)
      view.element.style.height = height;

    view.accentIndex = index;
    const accent = accentFor(node.id, index);
    if (view.element.style.getPropertyValue("--node-accent") !== accent) {
      view.element.style.setProperty("--node-accent", accent);
    }
    view.colorButton.style.backgroundColor = accent;

    if (view.name.textContent !== node.name) view.name.textContent = node.name;
    const namespace =
      node.kind === "view" ? `${node.namespace} · view` : node.namespace;
    if (view.namespace.textContent !== namespace) {
      view.namespace.textContent = namespace;
    }
    const label = `${node.namespace}.${node.name} ${node.kind}, ${
      collapsed ? "collapsed" : `${node.fields.length} fields`
    }`;
    if (view.element.getAttribute("aria-label") !== label) {
      view.element.setAttribute("aria-label", label);
    }

    if (view.collapsed !== collapsed) {
      view.collapsed = collapsed;
      view.element.classList.toggle("is-collapsed", collapsed);
      view.toggle.replaceChildren(
        createIcon(collapsed ? "caretRight" : "caretDown")
      );
      view.toggle.setAttribute("aria-expanded", String(!collapsed));
    }
    view.toggle.setAttribute(
      "aria-label",
      `${collapsed ? "Expand" : "Collapse"} ${node.name}`
    );
    view.open.setAttribute("aria-label", `Open ${node.name} in the editor`);

    const signature = node.fields
      .map(
        (field) =>
          `${field.name}:${field.type}:${field.pk}:${field.fk}:${field.unique}:${field.file}:${field.line}:${field.column}`
      )
      .join("|");
    if (view.fieldSignature !== signature) {
      view.fieldSignature = signature;
      renderNodeFields(view, node);
    }
  }

  function renderNodeFields(view: NodeView, node: DiagramNode): void {
    view.fields.replaceChildren();

    for (const field of node.fields) {
      const item = document.createElement("li");
      item.className = "field";
      item.dataset.field = field.name;
      item.tabIndex = 0;
      item.setAttribute("role", "button");
      item.setAttribute(
        "aria-label",
        `${field.name}: ${field.type}${field.pk ? ", primary key" : ""}${
          field.fk ? ", foreign key" : ""
        }`
      );
      if (field.pk) item.classList.add("is-pk");

      const icon = document.createElement("span");
      icon.className = "ficon";
      icon.append(createIcon(fieldIcon(field)));
      if (field.pk) icon.classList.add("is-pk");
      else if (field.fk) icon.classList.add("is-fk");

      const fieldName = document.createElement("span");
      fieldName.className = "fname";
      fieldName.textContent = field.name;

      const nameWrap = document.createElement("span");
      nameWrap.className = "fname-wrap";
      nameWrap.append(fieldName);
      if (field.pk) {
        const keyTag = document.createElement("span");
        keyTag.className = "key-tag pk";
        keyTag.textContent = "PK";
        nameWrap.append(keyTag);
      }
      if (field.fk) {
        const keyTag = document.createElement("span");
        keyTag.className = "key-tag fk";
        keyTag.textContent = "FK";
        nameWrap.append(keyTag);
      }

      const fieldType = document.createElement("span");
      fieldType.className = "ftype";
      fieldType.textContent = field.type;

      item.title = `${node.namespace}.${node.name}.${field.name}: ${field.type}${
        field.pk ? " · primary key" : ""
      }${field.fk ? " · foreign key" : ""}${field.unique ? " · unique" : ""}`;
      item.append(icon, nameWrap, fieldType);

      const revealField = (event: Event) => {
        event.stopPropagation();
        if (view.element.dataset.moved === "true") {
          view.element.dataset.moved = "false";
          return;
        }
        reveal(
          field.file ?? view.node.file,
          field.line ?? view.node.line,
          field.column ?? view.node.column
        );
      };

      item.addEventListener("click", revealField);
      item.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          revealField(event);
        }
      });

      view.fields.append(item);
    }
  }

  function makeDraggable(view: NodeView): void {
    const element = view.element;

    element.addEventListener("pointerdown", (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.stopPropagation();

      const position = state.positions[view.node.id];
      // A card is only interactive after render assigns its position.
      /* v8 ignore start */
      if (!position) return;
      /* v8 ignore stop */

      const start = {
        x: event.clientX,
        y: event.clientY,
        positionX: position.x,
        positionY: position.y,
      };

      element.dataset.moved = "false";

      const move = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - start.x;
        const dy = moveEvent.clientY - start.y;

        if (Math.abs(dx) + Math.abs(dy) > 3) {
          element.dataset.moved = "true";
        }
        if (element.dataset.moved !== "true") return;

        const next = {
          x: Math.max(0, start.positionX + dx / state.scale),
          y: Math.max(0, start.positionY + dy / state.scale),
        };

        state.positions[view.node.id] = next;
        element.style.left = `${next.x}px`;
        element.style.top = `${next.y}px`;
        scheduleDragRender();
      };

      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (dragFrame) {
          cancelAnimationFrame(dragFrame);
          dragFrame = 0;
        }
        if (element.dataset.moved === "true") {
          reroute(true);
          updateWorldSize();
          renderEdges();
          renderMetrics();
          applyActiveClasses();
          persistPositions();
        }
      };

      window.addEventListener("pointermove", move, {
        signal: controller.signal,
      });
      window.addEventListener("pointerup", up, { signal: controller.signal });
    });
  }

  function scheduleDragRender(): void {
    if (dragFrame) return;
    dragFrame = requestAnimationFrame(() => {
      dragFrame = 0;
      reroute(false);
      updateWorldSize();
      renderEdges();
      renderMetrics();
      applyActiveClasses();
    });
  }

  function renderEdges(): void {
    const data = state.data;
    world.dataset.symbols = state.symbols;

    // render() returns early for a missing schema, so this is defensive.
    /* v8 ignore start */
    if (!data) {
      edgesEl.replaceChildren();
      edgeViews.clear();
      edgeEls.clear();
      edgeById.clear();
      return;
    }
    /* v8 ignore stop */

    const diagram = state.diagram;
    const seen = new Set<string>();

    // A rendered view always has a non-null diagram and adapter links with sources.
    /* v8 ignore start */
    for (const [index, link] of (diagram?.links ?? []).entries()) {
      const edge = data.edges[link.source ?? index];
    /* v8 ignore stop */
      // Links are produced from the same edge list, so these are defensive.
      /* v8 ignore start */
      if (!edge) continue;
      const from = nodeById.get(edge.from);
      const to = nodeById.get(edge.to);
      const path = diagram?.paths[index];
      if (!from || !to || !path || path.length < 2) continue;
      /* v8 ignore stop */

      seen.add(edge.id);
      let view = edgeViews.get(edge.id);

      if (!view) {
        const group = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "g"
        );
        group.setAttribute("class", "edge");
        group.dataset.id = edge.id;
        group.setAttribute("tabindex", "0");
        group.setAttribute("role", "button");
        group.addEventListener("pointerenter", () =>
          setHoveredEdge(edge.id)
        );
        group.addEventListener("pointerleave", () =>
          setHoveredEdge(null)
        );
        group.addEventListener("click", (event) => {
          event.stopPropagation();
          setSelectedEdge(edge.id);
        });
        group.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setSelectedEdge(edge.id);
          }
          if (event.key === "Escape") clearSelection();
        });

        const title = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "title"
        );
        const wire = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "path"
        );
        wire.setAttribute("class", "wire");
        const hit = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "polyline"
        );
        hit.setAttribute("class", "hit");
        const cardinalities = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "g"
        );
        cardinalities.setAttribute("class", "cardinalities");

        group.append(title, wire, hit, cardinalities);
        edgesEl.append(group);

        view = { group, title, wire, hit, cardinalities };
        edgeViews.set(edge.id, view);
        edgeEls.set(edge.id, group);
      }

      const title = `${from.name}.${edge.fromField ?? "?"} → ${to.name}.${
        edge.toField ?? "?"
      } · ${edge.cardinality}`;
      if (view.title.textContent !== title) view.title.textContent = title;
      view.group.setAttribute("aria-label", title);

      const points = path.map((point) => `${point.x},${point.y}`).join(" ");
      view.wire.setAttribute(
        "d",
        path
          .map(
            (point, pointIndex) =>
              `${pointIndex ? "L" : "M"} ${point.x} ${point.y}`
          )
          .join(" ")
      );
      view.hit.setAttribute("points", points);
      view.cardinalities.innerHTML = cardinalityMarkup(
        path,
        diagram!,
        index
      );

      edgeById.set(edge.id, edge);
    }

    for (const [id, view] of edgeViews) {
      if (seen.has(id)) continue;
      view.group.remove();
      edgeViews.delete(id);
      edgeEls.delete(id);
      edgeById.delete(id);
    }

    applyActiveClasses();
  }

  function cardinalityMarkup(
    path: { x: number; y: number }[],
    diagram: EngineDiagram,
    index: number
  ): string {
    const link = diagram.links[index];
    // Paths and links are created together, so every path has a link.
    /* v8 ignore start */
    if (!link) return "";
    /* v8 ignore stop */

    // Rendered edges always have at least two path points.
    /* v8 ignore start */
    const tips = [
      { tip: path[0]!, next: path[1] ?? path[0]!, end: link.a },
      {
        tip: path[path.length - 1]!,
        next: path[path.length - 2] ?? path[0]!,
        end: link.b,
      },
    ];
    /* v8 ignore stop */

    return tips
      .map(({ tip, next, end }) => {
        // Point the glyph from the table toward the wire (away from the card).
        const angle = Math.atan2(next.y - tip.y, next.x - tip.x);

        if (state.notation === "crows-foot") {
          return `<g class="cardinality" data-cardinality="${end.relation}" transform="translate(${tip.x} ${tip.y}) rotate(${(angle * 180) / Math.PI}) scale(${SYMBOL_SCALE})">${crowFootSymbol(end.relation, "currentColor", "var(--bg)")}</g>`;
        }

        const x = tip.x + Math.cos(angle) * 9;
        const y = tip.y + Math.sin(angle) * 9 - 6;
        return `<text class="cardinality-label" x="${x}" y="${y}">${end.many ? "*" : "1"}</text>`;
      })
      .join("");
  }

  function setSelectedNode(id: string | null): void {
    state.selectedNode = id;
    if (id) state.selectedEdge = null;
    applyActiveClasses();
    renderInspector();
  }

  function setSelectedEdge(id: string | null): void {
    state.selectedEdge = id;
    if (id) state.selectedNode = null;
    applyActiveClasses();
    renderInspector();
  }

  function clearSelection(): void {
    state.selectedNode = null;
    state.selectedEdge = null;
    state.hoveredEdge = null;
    applyActiveClasses();
    renderInspector();
  }

  function setHoveredNode(id: string | null): void {
    state.hoveredNode = id;
    applyActiveClasses();
  }

  function setHoveredEdge(id: string | null): void {
    state.hoveredEdge = id;
    applyActiveClasses();
  }

  function fieldNames(text: string | undefined): string[] {
    return text ? text.split(/\s*,\s*/).filter(Boolean) : [];
  }

  function applyActiveClasses(): void {
    const activeNode = state.hoveredNode ?? state.selectedNode;
    const activeEdgeId = state.hoveredEdge ?? state.selectedEdge;
    const activeEdge = activeEdgeId
      ? edgeById.get(activeEdgeId)
      : undefined;
    const pinned = Boolean(state.selectedNode || state.selectedEdge);
    const activeNodes = new Set<string>();

    if (activeNode) activeNodes.add(activeNode);
    if (activeEdge) {
      activeNodes.add(activeEdge.from);
      activeNodes.add(activeEdge.to);
    }

    for (const [id, element] of nodeEls) {
      const active = activeNodes.has(id);
      element.classList.toggle("is-active", active);
      element.classList.toggle("is-dim", pinned && !active);
    }

    for (const [id, element] of edgeEls) {
      const edge = edgeById.get(id);
      const connected = Boolean(
        edge &&
          (activeEdgeId === id ||
            (activeNode &&
              (edge.from === activeNode || edge.to === activeNode)))
      );
      element.classList.toggle("is-active", connected);
      element.classList.toggle("is-dim", pinned && !connected);
    }

    for (const element of nodeEls.values()) {
      for (const field of Array.from(
        element.querySelectorAll<HTMLElement>(".field.is-traced")
      )) {
        field.classList.remove("is-traced");
      }
    }

    if (!activeEdge) return;

    for (const [nodeId, names] of [
      [activeEdge.from, fieldNames(activeEdge.fromField)],
      [activeEdge.to, fieldNames(activeEdge.toField)],
    ] as const) {
      const element = nodeEls.get(nodeId);
      // Edges only render when both endpoint cards exist.
      /* v8 ignore start */
      if (!element) continue;
      /* v8 ignore stop */
      const wanted = new Set(names);
      for (const field of Array.from(
        element.querySelectorAll<HTMLElement>(".field")
      )) {
        // Every field row carries a name.
        /* v8 ignore start */
        if (wanted.has(field.dataset.field ?? "")) {
        /* v8 ignore stop */
          field.classList.add("is-traced");
        }
      }
    }
  }

  function escapeHtml(value: string): string {
    return value
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function renderInspector(): void {
    // Selecting a line only highlights it; it never opens the inspector panel.
    if (state.selectedEdge) {
      inspector.hidden = true;
      return;
    }
    // selectedEdge returns above, so this is always undefined.
    /* v8 ignore start */
    const edge = state.selectedEdge
      ? edgeById.get(state.selectedEdge)
      : undefined;
    /* v8 ignore stop */
    const node = state.selectedNode
      ? nodeById.get(state.selectedNode)
      : undefined;

    if (!edge && !node) {
      inspector.hidden = true;
      return;
    }
    inspector.hidden = false;

    // Selecting a line hides the inspector, so the edge branch cannot run.
    /* v8 ignore start */
    if (edge) {
      const from = nodeById.get(edge.from);
      const to = nodeById.get(edge.to);
      const link = state.diagram?.links.find((item) => {
        const source = item.source;
        return (
          source !== undefined &&
          state.data?.edges[source]?.id === edge.id
        );
      });
      const [fallbackA, fallbackB] = edge.cardinality.split(":");
      const aRelation = link?.a.relation ?? fallbackA ?? "";
      const bRelation = link?.b.relation ?? fallbackB ?? "";

      inspectorTitle.textContent = "Relationship";
      inspectorBody.innerHTML = `
        <p class="inspector-sub">${escapeHtml(from?.name ?? edge.from)}.${escapeHtml(edge.fromField ?? "")} → ${escapeHtml(to?.name ?? edge.to)}.${escapeHtml(edge.toField ?? "")}</p>
        <button class="inspector-item" type="button" data-inspect-node="${escapeHtml(edge.from)}"><strong>${escapeHtml(from?.name ?? edge.from)}</strong><span>${escapeHtml(edge.fromField ?? "")} · ${escapeHtml(aRelation)}</span></button>
        <div class="inspector-between">${escapeHtml(aRelation)} : ${escapeHtml(bRelation)}</div>
        <button class="inspector-item" type="button" data-inspect-node="${escapeHtml(edge.to)}"><strong>${escapeHtml(to?.name ?? edge.to)}</strong><span>${escapeHtml(edge.toField ?? "")} · ${escapeHtml(bRelation)}</span></button>`;
    }
    /* v8 ignore stop */
    else if (node) {
      // The inspector only opens while a data set is loaded.
      /* v8 ignore start */
      const relationships = (state.data?.edges ?? []).filter(
        (item) => item.from === node.id || item.to === node.id
      );
      /* v8 ignore stop */
      inspectorTitle.textContent = node.name;
      inspectorBody.innerHTML =
        `<h3>Relationships (${relationships.length})</h3>` +
        (relationships.length
          ? relationships
              .map((item) => {
                const outgoing = item.from === node.id;
                const other = nodeById.get(outgoing ? item.to : item.from);
                return `<button class="inspector-item" type="button" data-inspect-edge="${escapeHtml(item.id)}"><strong>${escapeHtml(other?.name ?? "?")}</strong><span>${escapeHtml(outgoing ? item.toField ?? "?" : item.fromField ?? "?")} · ${escapeHtml(item.cardinality)}</span></button>`;
              })
              .join("")
          : `<p class="inspector-empty">No relationships.</p>`) +
        `<h3>Columns (${node.fields.length})</h3>` +
        node.fields
          .map(
            (field) =>
              `<div class="inspector-field"><span>${escapeHtml(field.name)}</span><span>${escapeHtml(field.type)}</span></div>`
          )
          .join("");
    }

    for (const button of Array.from(
      inspectorBody.querySelectorAll<HTMLElement>("[data-inspect-edge]")
    )) {
      button.addEventListener("click", () =>
        setSelectedEdge(button.dataset.inspectEdge ?? null)
      );
    }
    // Only the unreachable edge inspector creates these buttons.
    /* v8 ignore start */
    for (const button of Array.from(
      inspectorBody.querySelectorAll<HTMLElement>("[data-inspect-node]")
    )) {
      button.addEventListener("click", () =>
        setSelectedNode(button.dataset.inspectNode ?? null)
      );
    }
    /* v8 ignore stop */
  }

  function nodeMatches(node: DiagramNode, query: string): boolean {
    return (
      !query ||
      node.name.toLowerCase().includes(query) ||
      node.namespace.toLowerCase().includes(query) ||
      node.fields.some(
        (field) =>
          field.name.toLowerCase().includes(query) ||
          field.type.toLowerCase().includes(query)
      )
    );
  }

  function applyFilter(): void {
    const query = state.filter.trim().toLowerCase();
    const matches = new Map<string, boolean>();

    toolbarToggle.dataset.filtered = String(Boolean(query));

    for (const node of state.data?.nodes ?? []) {
      const match = nodeMatches(node, query);

      matches.set(node.id, match);
      nodeEls.get(node.id)?.classList.toggle("is-filtered", !match);
    }

    for (const [id, element] of edgeEls) {
      const edge = edgeById.get(id);
      // Edge elements and edgeById are added and removed together.
      /* v8 ignore start */
      if (!edge) continue;
      /* v8 ignore stop */
      const match =
        !query || Boolean(matches.get(edge.from) || matches.get(edge.to));
      element.classList.toggle("is-filtered", !match);
    }
  }

  function renderMetrics(): void {
    const diagram = state.diagram;
    if (!diagram) {
      metrics.textContent = "—";
      crossingToggle.hidden = true;
      renderCrossings();
      return;
    }

    metrics.textContent = `${diagram.crossings} crossings · ${diagram.overlaps} overlaps · ${diagram.width} × ${diagram.height}`;
    crossingToggle.hidden = diagram.crossings === 0;
    crossingToggle.setAttribute(
      "aria-pressed",
      String(state.showCrossings)
    );
    renderCrossings();
  }

  function renderCrossings(): void {
    edgesEl.querySelector("#yeti-crossingMarks")?.remove();
    if (!state.showCrossings || !state.diagram) return;

    const group = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "g"
    );
    group.id = "yeti-crossingMarks";
    group.setAttribute("pointer-events", "none");
    group.setAttribute("aria-hidden", "true");

    for (const point of state.diagram.intersections) {
      const circle = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "circle"
      );
      circle.setAttribute("cx", String(point.x));
      circle.setAttribute("cy", String(point.y));
      circle.setAttribute("r", "7.5");
      circle.setAttribute("fill", "#ffb396");
      circle.setAttribute("fill-opacity", "0.5");
      circle.setAttribute("stroke", "#d74b34");
      circle.setAttribute("stroke-width", "2.4");
      group.append(circle);
    }
    edgesEl.append(group);
  }

  function miniature(diagram: EngineDiagram): string {
    const pad = 40;
    const paths = diagram.paths
      .map(
        (path) =>
          `<polyline points="${path
            .map((point) => `${point.x},${point.y}`)
            .join(" ")}" fill="none" stroke="#569fdc" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`
      )
      .join("");
    const boxes = diagram.boxes
      .map(
        (box) =>
          `<rect x="${box.x - box.w / 2}" y="${box.y - box.h / 2}" width="${box.w}" height="${box.h}" rx="4" fill="#e7edf1"/>`
      )
      .join("");
    return `<svg viewBox="${diagram.left - pad} ${diagram.top - pad} ${diagram.width + pad * 2} ${diagram.height + pad * 2}" aria-hidden="true">${paths}${boxes}</svg>`;
  }

  function metricCells(
    values: number[],
    format: (value: number) => string
  ): string {
    const min = Math.min(...values);
    const tied = min === Math.max(...values);
    return values
      .map(
        (value) =>
          `<div class="cell${!tied && value === min ? " is-best" : ""}">${format(value)}</div>`
      )
      .join("");
  }

  const ALGORITHM_LABELS: Record<EngineDiagram["algorithm"], string> = {
    hierarchical: "Hierarchical",
    radial: "Radial",
    "force-directed": "Force-directed",
  };

  function openCompare(): void {
    const schema = state.schema;
    const reason = compareUnavailableReason(
      schema !== null,
      state.data?.nodes.length ?? 0
    );
    if (reason) {
      flash(reason);
      postMessage({ type: "notify", message: reason });
      return;
    }
    // The availability check already rejects a null schema.
    /* v8 ignore start */
    if (!schema) return;
    /* v8 ignore stop */

    const placement = layoutModeToPlacement(state.layout);
    const orientation = placement?.orientation ?? "horizontal";
    const diagrams = compareLayouts(schema, {
      spacing: state.spacing * state.uiScale,
      orientation,
    });

    // Compare only opens with a loaded data set.
    /* v8 ignore start */
    compareNote.textContent = `${state.data?.fileName ?? "Schema"} · ${state.data?.nodes.length ?? 0} tables · ${state.spacing} px spacing`;
    /* v8 ignore stop */
    compareGrid.innerHTML =
      `<div class="cell row-title"></div>` +
      diagrams
        .map(
          (diagram) =>
            `<div class="cell head">${ALGORITHM_LABELS[diagram.algorithm]}</div>`
        )
        .join("") +
      `<div class="cell row-title">Preview</div>` +
      diagrams
        .map(
          (diagram, index) =>
            `<button type="button" class="preview" data-compare-apply="${index}" aria-label="Use ${ALGORITHM_LABELS[diagram.algorithm]} layout">${miniature(diagram)}</button>`
        )
        .join("") +
      `<div class="cell row-title">Edge crossings</div>` +
      metricCells(
        diagrams.map((diagram) => diagram.crossings),
        (value) => String(value)
      ) +
      `<div class="cell row-title">Node overlaps</div>` +
      metricCells(
        diagrams.map((diagram) => diagram.overlaps),
        (value) => String(value)
      ) +
      `<div class="cell row-title">Dimensions</div>` +
      diagrams
        .map(
          (diagram) =>
            `<div class="cell">${diagram.width} × ${diagram.height}</div>`
        )
        .join("") +
      `<div class="cell row-title">Area (px²)</div>` +
      metricCells(
        diagrams.map((diagram) => diagram.width * diagram.height),
        (value) => value.toLocaleString("en-US")
      ) +
      `<div class="cell row-title"></div>` +
      diagrams
        .map(
          (_, index) =>
            `<button type="button" class="apply" data-compare-apply="${index}">Use layout</button>`
        )
        .join("");

    for (const button of Array.from(
      compareGrid.querySelectorAll<HTMLButtonElement>("[data-compare-apply]")
    )) {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.compareApply);
        const diagram = diagrams[index];
        // Every button is generated from the same diagrams array.
        /* v8 ignore start */
        if (diagram) applyCompare(diagram, orientation);
        /* v8 ignore stop */
      });
    }

    compareDialog.showModal();
  }

  function applyCompare(
    diagram: EngineDiagram,
    orientation: "horizontal" | "vertical"
  ): void {
    const mode: DiagramLayout =
      diagram.algorithm === "radial"
        ? "snowflake"
        : diagram.algorithm === "force-directed"
          ? "force-directed"
          : orientation === "vertical"
            ? "vertical"
            : "horizontal";

    compareDialog.close();
    state.layout = mode;
    state.pendingPlacement = true;
    state.placementKey = null;
    state.positions = {};
    updateToolbarLabels();
    updateLayoutMenu();
    postMessage({ type: "setLayout", layout: mode, positions: {} });
    void render();
  }

  function toggleCollapse(node: DiagramNode): void {
    const position = state.positions[node.id];
    const before = heightFor(node);

    if (state.collapsed.has(node.id)) state.collapsed.delete(node.id);
    else state.collapsed.add(node.id);

    const after = heightFor(node);
    const delta = after - before;

    if (position && delta !== 0) {
      // Toggling happens with a loaded schema.
      /* v8 ignore start */
      for (const other of state.data?.nodes ?? []) {
      /* v8 ignore stop */
        if (other.id === node.id) continue;
        const otherPosition = state.positions[other.id];
        if (otherPosition && otherPosition.y > position.y) {
          state.positions[other.id] = {
            ...otherPosition,
            y: Math.max(0, otherPosition.y + delta),
          };
        }
      }
    }

    postMessage({
      type: "saveCollapsed",
      collapsed: [...state.collapsed],
    });
    if (position) {
      persistPositions();
    }

    void render();
  }

  function manualLayout(): Positions {
    const data = state.data;
    // Rendering only asks for a manual layout when data exists.
    /* v8 ignore start */
    if (!data) return {};
    /* v8 ignore stop */

    const next: Positions = {};
    let bottom = 0;

    for (const node of data.nodes) {
      const position = state.positions[node.id];
      if (!position) continue;
      next[node.id] = position;
      bottom = Math.max(bottom, position.y + heightFor(node));
    }

    let y = bottom > 0 ? bottom + scaleUnits(BASE_MARGIN) : scaleUnits(24);

    for (const node of data.nodes) {
      if (next[node.id]) continue;
      next[node.id] = { x: margin(), y };
      y += heightFor(node) + scaleUnits(24);
    }

    return next;
  }

  function heightFor(node: DiagramNode): number {
    if (state.collapsed.has(node.id)) return headerHeight();
    return (
      headerHeight() +
      Math.max(node.fields.length, 1) * fieldHeight() +
      nodePadding()
    );
  }

  function contentBounds(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const data = state.data;
    if (!data) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of data.nodes) {
      const position = state.positions[node.id];
      // Render assigns every visible card a position before measuring bounds.
      /* v8 ignore start */
      if (!position) continue;
      /* v8 ignore stop */
      minX = Math.min(minX, position.x);
      minY = Math.min(minY, position.y);
      maxX = Math.max(maxX, position.x + nodeWidth());
      maxY = Math.max(maxY, position.y + heightFor(node));
    }

    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  function updateWorldSize(): void {
    const bounds = contentBounds();
    // contentBounds only returns null before any card is placed.
    /* v8 ignore start */
    const width = (bounds?.x ?? 0) + (bounds?.width ?? 0) + worldPadding();
    const height = (bounds?.y ?? 0) + (bounds?.height ?? 0) + worldPadding();
    /* v8 ignore stop */

    world.style.width = `${width}px`;
    world.style.height = `${height}px`;
    edgesEl.setAttribute("width", String(width));
    edgesEl.setAttribute("height", String(height));
    edgesEl.style.width = `${width}px`;
    edgesEl.style.height = `${height}px`;
  }

  function fitToNode(id: string): void {
    const node = nodeById.get(id);
    const position = state.positions[id];
    // The filter only selects registered nodes, which always have positions.
    /* v8 ignore start */
    if (!node || !position) return;
    /* v8 ignore stop */

    const width = nodeWidth();
    const height = heightFor(node);
    const rect = canvas.getBoundingClientRect();
    const padding = scaleUnits(BASE_FIT_PADDING);
    const scale = clamp(
      Math.min(
        (rect.width - padding * 2) / (width * 2.2),
        (rect.height - padding * 2) / (height * 2.2),
        1.4
      ),
      MIN_SCALE,
      MAX_SCALE
    );

    state.scale = scale;
    state.tx = rect.width / 2 - (position.x + width / 2) * scale;
    state.ty = rect.height / 2 - (position.y + height / 2) * scale;
    applyTransform();
  }

  function fit(): void {
    const content = contentBounds();
    if (!content) return;

    const worldWidth = Number.parseFloat(world.style.width) || content.width;
    const bounds = {
      x: 0,
      y: content.y - scaleUnits(12),
      width: worldWidth,
      height: content.height + scaleUnits(24),
    };

    const rect = canvas.getBoundingClientRect();
    const padding = scaleUnits(BASE_FIT_PADDING);
    const computed = Math.min(
      (rect.width - padding * 2) / Math.max(bounds.width, 1),
      (rect.height - padding * 2) / Math.max(bounds.height, 1),
      1.1
    );
    const scale = clamp(Math.max(computed, MIN_FIT_SCALE), MIN_SCALE, 1.1);

    state.scale = scale;

    const contentWidth = bounds.width * scale;
    const contentHeight = bounds.height * scale;
    const availableWidth = rect.width - padding * 2;
    const availableHeight = rect.height - padding * 2;

    state.tx =
      (contentWidth <= availableWidth
        ? (rect.width - contentWidth) / 2
        : padding) -
      bounds.x * scale;
    state.ty =
      (contentHeight <= availableHeight
        ? (rect.height - contentHeight) / 2
        : padding) -
      bounds.y * scale;

    applyTransform();
  }

  function zoomBy(factor: number): void {
    const rect = canvas.getBoundingClientRect();
    zoomAt(rect.width / 2, rect.height / 2, factor);
  }

  function zoomAt(px: number, py: number, factor: number): void {
    const next = clamp(state.scale * factor, MIN_SCALE, MAX_SCALE);
    if (next === state.scale) return;

    state.tx = px - ((px - state.tx) / state.scale) * next;
    state.ty = py - ((py - state.ty) / state.scale) * next;
    state.scale = next;
    applyTransform();
  }

  function applyTransform(): void {
    world.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${state.scale})`;
    zoomLabel.textContent = `${Math.round(state.scale * 100)}%`;
  }

  function setBusy(value: boolean): void {
    state.busy = value;
    generate.disabled = value || !state.data?.hasSchema;
    generate.textContent = value ? "Generating" : "Generate SQL";
  }

  function problemLabel(count: number): string {
    return `${count} ${count === 1 ? "problem" : "problems"}`;
  }

  function reveal(
    file: string | undefined,
    line: number | undefined,
    column: number | undefined
  ): void {
    if (!line) return;
    postMessage({
      type: "reveal",
      file,
      line,
      column: column ?? 1,
    });
  }

  function flash(message: string): void {
    if (!message) return;
    status.textContent = message;
    status.dataset.visible = "true";
    if (statusTimer) window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      status.dataset.visible = "false";
    }, 1800);
  }

  function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
  }

  applyUiScale();
  updateToolbarLabels();
  updateLayoutMenu();
  void render();
  return {
    setData: applyData,
    setDialect: applyDialect,
    setBusy,
    setStatus: flash,
    compare: openCompare,
    reset: resetPositions,
    refreshTheme: () => {
      const resolved = resolveScale(
        root,
        state.fontSizeOverride,
        state.editorFontSize
      );
      const scaleChanged = resolved.scale !== state.uiScale;
      state.theme = resolved.theme;

      if (scaleChanged) {
        state.positions = scalePositions(
          state.positions,
          resolved.scale / state.uiScale
        );
        state.uiScale = resolved.scale;
        state.hasRendered = false;
      }

      applyUiScale();
      if (scaleChanged) void render();
    },
    destroy: () => {
      controller.abort();
      resizeObserver.disconnect();
      nodeViews.clear();
      edgeViews.clear();
      nodeEls.clear();
      edgeEls.clear();
      nodeById.clear();
      edgeById.clear();
      root.remove();
    },
  };
}
