import dagre from "@dagrejs/dagre";
import type {
  DiagramData,
  DiagramEdge,
  DiagramLayout,
  DiagramNode,
} from "./data";

type Dialect = "postgres" | "mysql" | "sqlite" | "mssql";

interface Position {
  x: number;
  y: number;
}

type Positions = Record<string, Position>;

interface DataMessage {
  type: "data";
  data: DiagramData;
  dialect: Dialect;
  positions: Positions;
  collapsed: string[];
  layout: DiagramLayout;
  uiScale: number;
}

interface State {
  data: DiagramData | null;
  dialect: Dialect;
  positions: Positions;
  collapsed: Set<string>;
  selectedNode: string | null;
  hoveredNode: string | null;
  filter: string;
  busy: boolean;
  scale: number;
  tx: number;
  ty: number;
  renderedFile: string | null;
  hasRendered: boolean;
  columns: number;
  layout: DiagramLayout;
  uiScale: number;
}

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const vscode = acquireVsCodeApi();

const BASE_NODE_WIDTH = 272;
const BASE_HEADER_HEIGHT = 36;
const BASE_FIELD_HEIGHT = 24;
const BASE_NODE_PADDING = 10;
const BASE_MARGIN = 48;
const BASE_GUTTER_LEFT = 14;
const BASE_GUTTER_GAP = 36;
const BASE_WORLD_PADDING = 52;
const BASE_FIT_PADDING = 24;
const MIN_FIT_SCALE = 0.9;
const MIN_SCALE = 0.25;
const MAX_SCALE = 2.5;

const state: State = {
  data: null,
  dialect: "postgres",
  positions: {},
  collapsed: new Set(),
  selectedNode: null,
  hoveredNode: null,
  filter: "",
  busy: false,
  scale: 1,
  tx: 0,
  ty: 0,
  renderedFile: null,
  hasRendered: false,
  columns: 1,
  layout: "elk-layered",
  uiScale: 1,
};

const canvas = document.getElementById("canvas") as HTMLElement;
const world = document.getElementById("world") as HTMLElement;
const nodesEl = document.getElementById("nodes") as HTMLElement;
const edgesEl = document.getElementById("edges") as unknown as SVGSVGElement;
const empty = document.getElementById("empty") as HTMLElement;
const emptyHint = document.getElementById("emptyHint") as HTMLElement;
const meta = document.getElementById("meta") as HTMLElement;
const problems = document.getElementById("problems") as HTMLButtonElement;
const status = document.getElementById("status") as HTMLElement;
const zoomLabel = document.getElementById("zoom") as HTMLElement;
const generate = document.getElementById("generate") as HTMLButtonElement;
const dialectSelect = document.getElementById("dialect") as HTMLSelectElement;
const layoutButton = document.getElementById(
  "layoutButton"
) as HTMLButtonElement;
const layoutMenu = document.getElementById("layoutMenu") as HTMLElement;
const layoutOptions = Array.from(
  layoutMenu.querySelectorAll<HTMLButtonElement>("[data-layout]")
);
const filterInput = document.getElementById("filter") as HTMLInputElement;
const openSchema = document.getElementById("openSchema") as HTMLButtonElement;
const zoomIn = document.getElementById("zoom-in") as HTMLButtonElement;
const zoomOut = document.getElementById("zoom-out") as HTMLButtonElement;
const fitButton = document.getElementById("fit") as HTMLButtonElement;
const toolbar = document.getElementById("toolbar") as HTMLElement;
const toolbarToggle = document.getElementById(
  "toolbarToggle"
) as HTMLButtonElement;
const dialectMeta = document.getElementById("dialectMeta") as HTMLElement;

const nodeEls = new Map<string, HTMLElement>();
const edgeEls = new Map<string, SVGGElement>();
const edgeById = new Map<string, DiagramEdge>();
const nodeById = new Map<string, DiagramNode>();

let statusTimer: number | undefined;

window.addEventListener("message", (event: MessageEvent) => {
  const message = event.data as { type?: string } & Record<string, unknown>;
  if (!message || typeof message.type !== "string") return;

  switch (message.type) {
    case "data": {
      const payload = message as unknown as DataMessage;
      const fileChanged =
        state.data?.fileName !== payload.data.fileName ||
        state.data?.filePath !== payload.data.filePath;

      const nextScale =
        typeof payload.uiScale === "number" ? payload.uiScale : state.uiScale;
      const scaleChanged = nextScale !== state.uiScale;
      const nextLayout = payload.layout ?? state.layout;
      const layoutChanged = nextLayout !== state.layout;

      const incomingPositions = scalePositions(
        payload.positions ?? {},
        nextScale
      );
      const keepManualPositions =
        layoutChanged &&
        nextLayout === "manual" &&
        !fileChanged &&
        Object.keys(incomingPositions).length === 0;

      state.data = payload.data;
      state.dialect = payload.dialect;
      state.layout = nextLayout;
      if (keepManualPositions && scaleChanged) {
        state.positions = scalePositions(
          state.positions,
          nextScale / state.uiScale
        );
      } else if (!keepManualPositions) {
        state.positions = incomingPositions;
      }
      state.uiScale = nextScale;
      applyUiScale();
      state.collapsed = new Set(payload.collapsed ?? []);
      state.hoveredNode = null;
      dialectSelect.value = state.dialect;
      updateToolbarLabels();
      updateLayoutMenu();
      if (fileChanged || scaleChanged || layoutChanged) {
        state.hasRendered = false;
      }
      if (fileChanged) {
        state.selectedNode = null;
        state.filter = "";
        filterInput.value = "";
      }
      void render();
      break;
    }

    case "dialect":
      state.dialect = message.dialect as Dialect;
      dialectSelect.value = state.dialect;
      updateToolbarLabels();
      break;

    case "busy":
      setBusy(Boolean(message.value));
      break;

    case "status":
      flash(String(message.message ?? ""));
      break;
  }
});

generate.addEventListener("click", () => {
  if (state.busy || !state.data?.hasSchema) return;
  setBusy(true);
  vscode.postMessage({ type: "generate", dialect: state.dialect });
});

dialectSelect.addEventListener("change", () => {
  state.dialect = dialectSelect.value as Dialect;
  updateToolbarLabels();
  vscode.postMessage({
    type: "selectDialect",
    dialect: state.dialect,
  });
});

function setLayoutMenuOpen(open: boolean): void {
  layoutMenu.hidden = !open;
  layoutButton.setAttribute("aria-expanded", String(open));
  if (open) updateLayoutMenu();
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
    updateToolbarLabels();
    updateLayoutMenu();
    vscode.postMessage({
      type: "setLayout",
      layout: state.layout,
      positions: basePositions(),
    });
  });
}

layoutMenu
  .querySelector<HTMLButtonElement>('[data-action="reset"]')
  ?.addEventListener("click", () => {
    setLayoutMenuOpen(false);
    resetDiagram();
  });

document.addEventListener("click", () => {
  if (!layoutMenu.hidden) setLayoutMenuOpen(false);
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
  vscode.postMessage({ type: "showProblems" });
});

zoomIn.addEventListener("click", () => zoomBy(1.2));
zoomOut.addEventListener("click", () => zoomBy(1 / 1.2));
fitButton.addEventListener("click", () => fit());

function resetDiagram(): void {
  state.positions = {};
  state.collapsed.clear();
  state.selectedNode = null;
  vscode.postMessage({ type: "resetLayout" });
  vscode.postMessage({ type: "saveCollapsed", collapsed: [] });
  void render();
}

filterInput.addEventListener("input", () => {
  state.filter = filterInput.value;
  applyFilter();
});

let resizeTimer: number | undefined;
const resizeObserver = new ResizeObserver(() => {
  if (resizeTimer) window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (!state.data || state.data.nodes.length === 0) return;

    if (state.layout !== "top-down") {
      fit();
      return;
    }

    const columns = preferredColumns();
    if (columns !== state.columns) {
      state.positions = {};
      void render();
      return;
    }

    fit();
  }, 150);
});
resizeObserver.observe(canvas);

openSchema.addEventListener("click", () => {
  vscode.postMessage({ type: "openSchema" });
});

window.addEventListener("keydown", (event: KeyboardEvent) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    if (!state.busy) generate.click();
    return;
  }

  if (event.key === "Escape") {
    if (!layoutMenu.hidden) {
      setLayoutMenuOpen(false);
      return;
    }
    if (document.activeElement === filterInput && filterInput.value) {
      filterInput.value = "";
      state.filter = "";
      applyFilter();
    } else {
      state.selectedNode = null;
      applyActiveClasses();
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
  }
});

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
  if ((event.target as HTMLElement).closest(".node")) return;

  state.selectedNode = null;
  applyActiveClasses();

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

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
});

canvas.addEventListener("pointerleave", () => setHoveredNode(null));

function scaleUnits(value: number): number {
  return value * state.uiScale;
}

function preferredColumns(): number {
  const twoColumnWidth =
    nodeWidth() * 2 + scaleUnits(24) + scaleUnits(BASE_FIT_PADDING) * 2;
  return canvas.clientWidth >= Math.max(620, twoColumnWidth) ? 2 : 1;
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

function gutterRight(): number {
  return margin() + nodeWidth() + scaleUnits(BASE_GUTTER_GAP);
}

function worldPadding(): number {
  return scaleUnits(BASE_WORLD_PADDING);
}

function applyUiScale(): void {
  document.documentElement.style.setProperty(
    "--ui-scale",
    String(state.uiScale)
  );
}

const LAYOUT_LABELS: Record<DiagramLayout, string> = {
  "elk-layered": "ELK layered",
  "top-down": "Top down",
  "left-right": "Left to right",
  manual: "Manual",
};

function updateToolbarLabels(): void {
  const dialect = dialectSelect.selectedOptions[0]?.text ?? "PostgreSQL";
  const layout = LAYOUT_LABELS[state.layout];
  dialectMeta.textContent = `${dialect} · ${layout}`;
  dialectMeta.title = `${dialect} · ${layout}`;
  layoutButton.title = `Diagram layout: ${layout}`;
}

function updateLayoutMenu(): void {
  for (const option of layoutOptions) {
    option.setAttribute(
      "aria-checked",
      String(option.dataset.layout === state.layout)
    );
  }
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
  vscode.postMessage({
    type: "savePositions",
    positions: basePositions(),
  });
}

let renderToken = 0;

async function render(): Promise<void> {
  const token = ++renderToken;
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
  if (
    state.hoveredNode &&
    !data.nodes.some((node) => node.id === state.hoveredNode)
  ) {
    state.hoveredNode = null;
  }

  nodeById.clear();
  for (const node of data.nodes) nodeById.set(node.id, node);

  const needsLayout = !data.nodes.every((node) => state.positions[node.id]);
  if (needsLayout) {
    const layout = await layoutNodes();
    if (token !== renderToken) return;
    state.positions = layout.positions;
    state.columns = layout.columns;
  }

  renderNodes();
  renderEdges();
  updateWorldSize();

  const entityCount = data.nodes.filter(
    (node) => node.kind === "entity"
  ).length;
  const viewCount = data.nodes.length - entityCount;
  const relationCount = data.edges.length;
  const parts = [`${entityCount} ${entityCount === 1 ? "entity" : "entities"}`];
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

  if (!state.hasRendered || needsLayout) {
    fit();
    state.hasRendered = true;
    state.renderedFile = data.fileName;
  }
}

function renderNodes(): void {
  nodesEl.replaceChildren();
  nodeEls.clear();

  const data = state.data;
  if (!data) return;

  for (const node of data.nodes) {
    const collapsed = state.collapsed.has(node.id);
    const element = document.createElement("article");
    element.className = "node";
    if (collapsed) element.classList.add("is-collapsed");
    element.dataset.id = node.id;
    element.tabIndex = 0;
    element.setAttribute("role", "group");
    element.setAttribute(
      "aria-label",
      `${node.namespace}.${node.name} ${node.kind}, ${
        collapsed ? "collapsed" : `${node.fields.length} fields`
      }`
    );
    element.style.left = `${state.positions[node.id]?.x ?? 0}px`;
    element.style.top = `${state.positions[node.id]?.y ?? 0}px`;
    element.style.width = `${nodeWidth()}px`;
    element.style.height = `${heightFor(node)}px`;

    const header = document.createElement("header");
    header.title = "Click to focus. Double-click to open in the editor.";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "node-toggle";
    toggle.textContent = collapsed ? "▸" : "▾";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.setAttribute(
      "aria-label",
      `${collapsed ? "Expand" : "Collapse"} ${node.name}`
    );
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleCollapse(node);
    });
    toggle.addEventListener("dblclick", (event) => event.stopPropagation());

    const name = document.createElement("span");
    name.className = "name";
    name.textContent = node.name;

    const namespace = document.createElement("span");
    namespace.className = "ns";
    namespace.textContent =
      node.kind === "view" ? `${node.namespace} · view` : node.namespace;

    const open = document.createElement("button");
    open.type = "button";
    open.className = "node-open";
    open.textContent = "↗";
    open.title = "Open in editor";
    open.setAttribute("aria-label", `Open ${node.name} in the editor`);
    open.addEventListener("click", (event) => {
      event.stopPropagation();
      reveal(node.file, node.line, node.column);
    });
    open.addEventListener("dblclick", (event) => event.stopPropagation());

    header.append(toggle, name, namespace, open);
    element.append(header);

    const fields = document.createElement("ul");
    fields.className = "fields";

    for (const field of node.fields) {
      const item = document.createElement("li");
      item.className = "field";
      item.tabIndex = 0;
      item.setAttribute("role", "button");
      item.setAttribute(
        "aria-label",
        `${field.name}: ${field.type}${
          field.pk ? ", primary key" : ""
        }${field.fk ? ", foreign key" : ""}`
      );
      if (field.pk) item.classList.add("is-pk");

      const badges = document.createElement("span");
      badges.className = "badges";
      if (field.pk) {
        const badge = document.createElement("span");
        badge.className = "badge-pk";
        badge.textContent = "PK";
        badges.append(badge);
      }
      if (field.fk) {
        const badge = document.createElement("span");
        badge.className = "badge-fk";
        badge.textContent = "FK";
        badges.append(badge);
      }
      if (field.unique) {
        const badge = document.createElement("span");
        badge.textContent = "UQ";
        badges.append(badge);
      }

      const fieldName = document.createElement("span");
      fieldName.className = "fname";
      fieldName.textContent = field.name;

      const fieldType = document.createElement("span");
      fieldType.className = "ftype";
      fieldType.textContent = field.type;

      item.title = `${node.namespace}.${node.name}.${field.name}: ${field.type}`;
      item.append(badges, fieldName, fieldType);

      const revealField = (event: Event) => {
        event.stopPropagation();
        if (element.dataset.moved === "true") {
          element.dataset.moved = "false";
          return;
        }
        reveal(
          field.file ?? node.file,
          field.line ?? node.line,
          field.column ?? node.column
        );
      };

      item.addEventListener("click", revealField);
      item.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          revealField(event);
        }
      });

      fields.append(item);
    }

    element.append(fields);

    element.addEventListener("pointerenter", () => setHoveredNode(node.id));
    element.addEventListener("pointerleave", () => setHoveredNode(null));
    element.addEventListener("click", (event) => {
      if (element.dataset.moved === "true") {
        element.dataset.moved = "false";
        return;
      }
      if ((event.target as HTMLElement).closest(".field")) return;
      if ((event.target as HTMLElement).closest("button")) return;
      setSelectedNode(node.id);
    });
    header.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      reveal(node.file, node.line, node.column);
    });
    element.addEventListener("keydown", (event) => {
      if (event.target !== element) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (event.shiftKey) {
          reveal(node.file, node.line, node.column);
        } else {
          setSelectedNode(node.id);
        }
      }
      if (event.key === "Escape") {
        setSelectedNode(null);
      }
    });

    makeDraggable(node, element);

    nodesEl.append(element);
    nodeEls.set(node.id, element);
  }

  applyActiveClasses();
}

function makeDraggable(node: DiagramNode, element: HTMLElement): void {
  element.addEventListener("pointerdown", (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();

    const position = state.positions[node.id];
    if (!position) return;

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

      state.positions[node.id] = next;
      element.style.left = `${next.x}px`;
      element.style.top = `${next.y}px`;
      updateWorldSize();
      renderEdges();
      applyActiveClasses();
    };

    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (element.dataset.moved === "true") {
        persistPositions();
      }
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
}

function renderEdges(): void {
  const data = state.data;
  if (!data) return;

  edgesEl.replaceChildren();
  edgeEls.clear();
  edgeById.clear();

  let laneIndex = 0;

  for (const edge of data.edges) {
    const from = nodeById.get(edge.from);
    const to = nodeById.get(edge.to);
    if (!from || !to) continue;

    const fromPosition = state.positions[from.id];
    const toPosition = state.positions[to.id];
    if (!fromPosition || !toPosition) continue;

    const fromRect = {
      x: fromPosition.x,
      y: fromPosition.y,
      width: nodeWidth(),
      height: heightFor(from),
    };
    const toRect = {
      x: toPosition.x,
      y: toPosition.y,
      width: nodeWidth(),
      height: heightFor(to),
    };

    const side = laneIndex % 2 === 0 ? "left" : "right";
    const lane = Math.min(Math.floor(laneIndex / 2), 2);
    const gutter =
      side === "left"
        ? scaleUnits(BASE_GUTTER_LEFT) + lane * scaleUnits(10)
        : gutterRight() - lane * scaleUnits(10);
    laneIndex += 1;

    const geometry =
      state.layout === "top-down" && state.columns === 1
        ? orthogonalGeometry(fromRect, toRect, from, to, edge, side, gutter)
        : edgeGeometry(fromRect, toRect);

    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.setAttribute("class", "edge");
    group.dataset.id = edge.id;

    const title = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "title"
    );
    title.textContent = `${from.name}.${edge.fromField ?? "?"} → ${to.name}.${
      edge.toField ?? "?"
    } · ${edge.cardinality}`;
    group.append(title);

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", geometry.path);
    group.append(path);

    const arrow = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "polygon"
    );
    arrow.setAttribute("class", "arrow");
    arrow.setAttribute("points", geometry.arrow);
    group.append(arrow);

    const label = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "text"
    );
    label.setAttribute("class", "label");
    label.setAttribute("x", String(geometry.midpoint.x));
    label.setAttribute("y", String(geometry.midpoint.y));
    label.textContent = edge.cardinality;
    group.append(label);

    edgesEl.append(group);
    edgeEls.set(edge.id, group);
    edgeById.set(edge.id, edge);
  }

  applyActiveClasses();
}

function edgeGeometry(
  from: { x: number; y: number; width: number; height: number },
  to: { x: number; y: number; width: number; height: number }
): { path: string; arrow: string; midpoint: Position } {
  const fromCenter = {
    x: from.x + from.width / 2,
    y: from.y + from.height / 2,
  };
  const toCenter = {
    x: to.x + to.width / 2,
    y: to.y + to.height / 2,
  };

  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  const vertical = Math.abs(dy) >= Math.abs(dx);

  let start: Position;
  let end: Position;
  let c1: Position;
  let c2: Position;

  const offset = 32;

  if (vertical) {
    const direction = dy >= 0 ? 1 : -1;
    start = {
      x: fromCenter.x,
      y: direction > 0 ? from.y + from.height : from.y,
    };
    end = {
      x: toCenter.x,
      y: direction > 0 ? to.y : to.y + to.height,
    };
    c1 = { x: start.x, y: start.y + offset * direction };
    c2 = { x: end.x, y: end.y - offset * direction };
  } else {
    const direction = dx >= 0 ? 1 : -1;
    start = {
      x: direction > 0 ? from.x + from.width : from.x,
      y: fromCenter.y,
    };
    end = {
      x: direction > 0 ? to.x : to.x + to.width,
      y: toCenter.y,
    };
    c1 = { x: start.x + offset * direction, y: start.y };
    c2 = { x: end.x - offset * direction, y: end.y };
  }

  const midpoint = {
    x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8,
    y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8,
  };

  const angle = Math.atan2(end.y - c2.y, end.x - c2.x);
  const size = 6;
  const p2 = {
    x: end.x - size * Math.cos(angle - 0.45),
    y: end.y - size * Math.sin(angle - 0.45),
  };
  const p3 = {
    x: end.x - size * Math.cos(angle + 0.45),
    y: end.y - size * Math.sin(angle + 0.45),
  };

  return {
    path: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`,
    arrow: `${end.x},${end.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`,
    midpoint,
  };
}

function orthogonalGeometry(
  fromRect: { x: number; y: number; width: number; height: number },
  toRect: { x: number; y: number; width: number; height: number },
  from: DiagramNode,
  to: DiagramNode,
  edge: DiagramEdge,
  lane: "left" | "right",
  gutter: number
): { path: string; arrow: string; midpoint: Position } {
  const start = {
    x: lane === "left" ? fromRect.x : fromRect.x + fromRect.width,
    y: fieldRow(from, edge.fromField),
  };
  const end = {
    x: lane === "left" ? toRect.x : toRect.x + toRect.width,
    y: fieldRow(to, edge.toField),
  };

  const path = [
    `M ${start.x} ${start.y}`,
    `L ${gutter} ${start.y}`,
    `L ${gutter} ${end.y}`,
    `L ${end.x} ${end.y}`,
  ].join(" ");

  const arrow =
    lane === "left"
      ? `${end.x},${end.y} ${end.x - 7},${end.y - 4} ${end.x - 7},${end.y + 4}`
      : `${end.x},${end.y} ${end.x + 7},${end.y - 4} ${end.x + 7},${end.y + 4}`;

  const midpoint = {
    x: gutter + (lane === "left" ? 7 : -7),
    y: (start.y + end.y) / 2,
  };

  return { path, arrow, midpoint };
}

function fieldRow(node: DiagramNode, fieldName: string | undefined): number {
  const position = state.positions[node.id];
  if (!position) return 0;
  if (!fieldName || state.collapsed.has(node.id)) {
    return position.y + heightFor(node) / 2;
  }

  const index = node.fields.findIndex((field) => field.name === fieldName);
  if (index < 0) return position.y + heightFor(node) / 2;

  return (
    position.y + headerHeight() + 3 + index * fieldHeight() + fieldHeight() / 2
  );
}

function setSelectedNode(id: string | null): void {
  state.selectedNode = id;
  applyActiveClasses();
}

function setHoveredNode(id: string | null): void {
  state.hoveredNode = id;
  applyActiveClasses();
}

function applyActiveClasses(): void {
  const active = state.hoveredNode ?? state.selectedNode;

  for (const [id, element] of nodeEls) {
    element.classList.toggle("is-active", active === id);
    element.classList.toggle("is-dim", Boolean(active && active !== id));
  }

  for (const [id, element] of edgeEls) {
    const edge = edgeById.get(id);
    const connected = Boolean(
      active && edge && (edge.from === active || edge.to === active)
    );
    element.classList.toggle("is-active", connected);
    element.classList.toggle("is-dim", Boolean(active && !connected));
  }
}

function applyFilter(): void {
  const query = state.filter.trim().toLowerCase();
  const matches = new Map<string, boolean>();

  toolbarToggle.dataset.filtered = String(Boolean(query));

  for (const node of state.data?.nodes ?? []) {
    const match =
      !query ||
      node.name.toLowerCase().includes(query) ||
      node.namespace.toLowerCase().includes(query) ||
      node.fields.some(
        (field) =>
          field.name.toLowerCase().includes(query) ||
          field.type.toLowerCase().includes(query)
      );

    matches.set(node.id, match);
    nodeEls.get(node.id)?.classList.toggle("is-filtered", !match);
  }

  for (const [id, element] of edgeEls) {
    const edge = edgeById.get(id);
    if (!edge) continue;
    const match =
      !query || Boolean(matches.get(edge.from) || matches.get(edge.to));
    element.classList.toggle("is-filtered", !match);
  }
}

function toggleCollapse(node: DiagramNode): void {
  const position = state.positions[node.id];
  const before = heightFor(node);

  if (state.collapsed.has(node.id)) state.collapsed.delete(node.id);
  else state.collapsed.add(node.id);

  const after = heightFor(node);
  const delta = after - before;

  if (position && delta !== 0) {
    for (const other of state.data?.nodes ?? []) {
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

  vscode.postMessage({
    type: "saveCollapsed",
    collapsed: [...state.collapsed],
  });
  if (position) {
    persistPositions();
  }

  void render();
}

interface LayoutResult {
  positions: Positions;
  columns: number;
}

async function layoutNodes(): Promise<LayoutResult> {
  if (state.layout === "manual") {
    return manualLayout();
  }

  if (state.layout === "elk-layered") {
    try {
      return await elkLayoutNodes();
    } catch (error) {
      console.error("ELK layout failed, falling back to top-down", error);
      flash("ELK layout failed; using top-down");
    }
  }

  return layeredLayout(state.layout === "left-right");
}

function manualLayout(): LayoutResult {
  const data = state.data;
  if (!data) return { positions: {}, columns: 1 };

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

  return { positions: next, columns: 1 };
}

function layeredLayout(leftToRight: boolean): LayoutResult {
  const data = state.data;
  if (!data) return { positions: {}, columns: 1 };

  const graph = new dagre.graphlib.Graph();
  graph.setGraph({
    rankdir: leftToRight ? "LR" : "TB",
    nodesep: 28,
    ranksep: 54,
    marginx: 24,
    marginy: 24,
  });
  graph.setDefaultEdgeLabel(() => ({}));

  const ids = new Set(data.nodes.map((node) => node.id));
  for (const node of data.nodes) {
    graph.setNode(node.id, {
      width: nodeWidth(),
      height: heightFor(node),
    });
  }
  for (const edge of data.edges) {
    if (ids.has(edge.from) && ids.has(edge.to)) {
      graph.setEdge(edge.from, edge.to, {});
    }
  }

  dagre.layout(graph);

  // Dagre gives us dependency ranks. A sidebar is narrow, so turn each rank
  // into readable rows (top-down) or columns (left-to-right).
  const ranks = new Map<number, DiagramNode[]>();
  const views: DiagramNode[] = [];

  for (const node of data.nodes) {
    if (node.kind === "view") {
      views.push(node);
      continue;
    }

    const placed = graph.node(node.id) as { x: number; y: number } | undefined;
    const rank = Math.round(((leftToRight ? placed?.x : placed?.y) ?? 0) / 10);
    const group = ranks.get(rank);
    if (group) group.push(node);
    else ranks.set(rank, [node]);
  }

  const columns = leftToRight ? 1 : preferredColumns();

  const groups = [...ranks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, group]) => group.sort((a, b) => a.name.localeCompare(b.name)));

  views.sort((a, b) => a.name.localeCompare(b.name));
  if (views.length > 0) groups.push(views);

  const next: Positions = {};

  if (leftToRight) {
    let x = margin();
    for (const group of groups) {
      let y = scaleUnits(24);
      for (const node of group) {
        next[node.id] = { x, y };
        y += heightFor(node) + scaleUnits(24);
      }
      x += nodeWidth() + scaleUnits(48);
    }
  } else {
    let y = scaleUnits(24);
    for (const group of groups) {
      for (let index = 0; index < group.length; index += columns) {
        const row = group.slice(index, index + columns);
        const rowHeight = Math.max(...row.map(heightFor));

        row.forEach((node, column) => {
          next[node.id] = {
            x:
              columns === 1
                ? margin()
                : scaleUnits(24) + column * (nodeWidth() + scaleUnits(24)),
            y,
          };
        });

        y += rowHeight + scaleUnits(40);
      }
    }
  }

  return { positions: next, columns };
}

async function elkLayoutNodes(): Promise<LayoutResult> {
  const data = state.data;
  if (!data) return { positions: {}, columns: 2 };

  const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
  const elk = new ELK();
  const ids = new Set(data.nodes.map((node) => node.id));

  const graph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "48",
      "elk.spacing.edgeNode": "24",
      "elk.spacing.edgeEdge": "16",
      "elk.layered.spacing.nodeNodeBetweenLayers": "72",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.padding": "[top=0,left=0,bottom=0,right=0]",
    },
    children: data.nodes.map((node) => ({
      id: node.id,
      width: nodeWidth(),
      height: heightFor(node),
    })),
    edges: data.edges
      .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
      .map((edge, index) => ({
        id: `edge-${index}`,
        sources: [edge.from],
        targets: [edge.to],
      })),
  };

  const result = await elk.layout(graph);
  const next: Positions = {};

  for (const child of result.children ?? []) {
    next[child.id] = {
      x: (child.x ?? 0) + scaleUnits(24),
      y: (child.y ?? 0) + scaleUnits(24),
    };
  }

  return { positions: next, columns: 2 };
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
    if (!position) continue;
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
  const width = (bounds?.x ?? 0) + (bounds?.width ?? 0) + worldPadding();
  const height = (bounds?.y ?? 0) + (bounds?.height ?? 0) + worldPadding();

  world.style.width = `${width}px`;
  world.style.height = `${height}px`;
  edgesEl.setAttribute("width", String(width));
  edgesEl.setAttribute("height", String(height));
  edgesEl.style.width = `${width}px`;
  edgesEl.style.height = `${height}px`;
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
  vscode.postMessage({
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
vscode.postMessage({ type: "ready" });
