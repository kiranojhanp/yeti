// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountDiagram } from "../view";
import type { DiagramData } from "../data";

let frames: FrameRequestCallback[];
let resizeCallback: (() => void) | undefined;
let container: HTMLDivElement;
let messages: unknown[];
let mounted: ReturnType<typeof mountDiagram>[];

beforeEach(() => {
  document.body.innerHTML = "";
  mounted = [];
  frames = [];
  messages = [];
  resizeCallback = undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizeCallback = callback;
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(() => {
  for (const diagram of mounted) diagram.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount() {
  const diagram = mountDiagram({
    container,
    postMessage: (message) => {
      messages.push(message);
    },
  });
  mounted.push(diagram);
  return diagram;
}

function root() {
  return container.querySelector(".yeti-diagram") as HTMLElement;
}
function byId<T extends HTMLElement = HTMLElement>(id: string) {
  return root().querySelector<T>(`#yeti-${id}`)!;
}
function node(id: string) {
  return root().querySelector<HTMLElement>(`.node[data-id="${id}"]`)!;
}
function edge(id: string) {
  return root().querySelector<SVGGElement>(`.edge[data-id="${id}"]`)!;
}
function click(element: Element, init: MouseEventInit = {}) {
  element.dispatchEvent(
    new window.MouseEvent("click", { bubbles: true, cancelable: true, ...init })
  );
}
function pointer(target: Element | Window, type: string, init: MouseEventInit = {}) {
  target.dispatchEvent(
    new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init })
  );
}
function key(target: Element | Window, value: string, init: KeyboardEventInit = {}) {
  const event = new window.KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key: value,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}
function flushFrames() {
  const queue = frames;
  frames = [];
  for (const callback of queue) callback(0);
}
async function tick(ms = 0) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function field(name: string, type: string, overrides: Record<string, unknown> = {}) {
  return {
    name,
    type,
    kind: "scalar" as const,
    pk: false,
    fk: false,
    unique: false,
    required: true,
    ...overrides,
  };
}

function entity(
  id: string,
  name: string,
  fields = [field("id", "serial", { pk: true })],
  overrides: Record<string, unknown> = {}
) {
  return {
    id,
    kind: "entity" as const,
    namespace: "app",
    name,
    file: "/tmp/schema.yeti",
    line: 1,
    column: 1,
    fields,
    ...overrides,
  };
}

function view(id: string, name: string) {
  return {
    id,
    kind: "view" as const,
    namespace: "app",
    name,
    fields: [field("id", "integer")],
  };
}

function dataWith(
  nodes: DiagramData["nodes"],
  edges: DiagramData["edges"] = []
): DiagramData {
  return {
    hasSchema: true,
    fileName: "schema.yeti",
    filePath: "/tmp/schema.yeti",
    errorCount: 0,
    nodes,
    edges,
  };
}

function positionsFor(data: DiagramData) {
  return Object.fromEntries(
    data.nodes.map((item, index) => [
      item.id,
      {
        x: 60 + (index % 3) * 420,
        y: 60 + Math.floor(index / 3) * 300,
      },
    ])
  );
}

function baseData(): DiagramData {
  const users = entity("entity:app.users", "users", [
    field("id", "serial", { pk: true }),
    field("name", "text"),
    field("email", "text", { unique: true }),
  ]);
  const posts = entity("entity:app.posts", "posts", [
    field("id", "serial", { pk: true }),
    field("author_id", "integer", { fk: true }),
    field("title", "text"),
  ]);
  const comments = entity("entity:app.comments", "comments", [
    field("id", "serial", { pk: true }),
    field("post_id", "integer", { fk: true }),
  ]);
  const tags = entity("entity:app.tags", "tags", [
    field("id", "serial", { pk: true }),
  ]);
  const audit = entity("entity:app.audit", "audit", [
    field("id", "serial", { pk: true }),
  ]);
  const summary = view("view:app.summary", "summary");

  return dataWith(
    [users, posts, comments, tags, audit, summary],
    [
      {
        id: "rel:posts.author",
        from: posts.id,
        to: users.id,
        fromField: "author_id",
        toField: "id",
        cardinality: "N:1",
      },
      {
        id: "rel:comments.post",
        from: comments.id,
        to: posts.id,
        fromField: "post_id",
        toField: "id",
        cardinality: "1:N",
      },
      {
        id: "rel:users.tags",
        from: users.id,
        to: tags.id,
        fromField: "name, email",
        toField: "id",
        cardinality: "N:N",
      },
      {
        id: "rel:summary",
        from: summary.id,
        to: comments.id,
        fromField: "id",
        toField: "post_id",
        cardinality: "1:1",
      },
    ]
  );
}

async function setData(
  diagram: ReturnType<typeof mount>,
  data: DiagramData,
  options: Record<string, unknown> = {}
) {
  diagram.setData({
    type: "data",
    data,
    dialect: "postgres",
    positions: positionsFor(data),
    collapsed: [],
    layout: "manual",
    ...options,
  });
  await tick();
}

describe("notation and symbol controls", () => {
  it("opens menus, switches notation and symbol modes", async () => {
    const diagram = mount();
    await setData(diagram, baseData(), {
      notation: "numeric",
      symbols: "hidden",
    });

    expect(byId("world").dataset.symbols).toBe("hidden");
    expect(
      root().querySelector('[data-notation="numeric"]')!.getAttribute("aria-checked")
    ).toBe("true");
    expect(root().querySelectorAll("#yeti-notationLegend .legend-row")).toHaveLength(4);

    click(byId("notationButton"));
    expect(byId("notationMenu").hidden).toBe(false);
    expect(byId("notationButton").getAttribute("aria-expanded")).toBe("true");
    click(byId("notationMenu"));
    expect(byId("notationMenu").hidden).toBe(false);
    click(document.body);
    expect(byId("notationMenu").hidden).toBe(true);

    click(byId("notationButton"));
    click(byId("layoutButton"));
    expect(byId("notationMenu").hidden).toBe(true);
    expect(byId("layoutMenu").hidden).toBe(false);

    click(byId("notationButton"));
    expect(byId("layoutMenu").hidden).toBe(true);
    expect(byId("notationMenu").hidden).toBe(false);
    click(document.body);

    await setData(diagram, baseData(), {
      notation: "crows-foot",
      symbols: "auto",
    });
    click(root().querySelector<HTMLElement>('[data-notation="numeric"]')!);
    expect(messages).toContainEqual({ type: "setSymbols", symbols: "always" });
    expect(messages).toContainEqual({ type: "setNotation", notation: "numeric" });
    expect(byId("world").dataset.symbols).toBe("always");
    expect(root().querySelectorAll(".cardinality-label").length).toBeGreaterThan(0);

    const notationMessages = messages.filter(
      (message) => (message as { type: string }).type === "setNotation"
    ).length;
    await setData(diagram, baseData(), {
      notation: "numeric",
      symbols: "auto",
    });
    click(root().querySelector<HTMLElement>('[data-notation="numeric"]')!);
    expect(
      messages.filter((message) => (message as { type: string }).type === "setNotation")
    ).toHaveLength(notationMessages);
    expect(messages).toContainEqual({ type: "setSymbols", symbols: "always" });

    click(root().querySelector<HTMLElement>('#yeti-notationMenu [data-symbols="hidden"]')!);
    expect(byId("world").dataset.symbols).toBe("hidden");
    expect(byId("notationHelp").textContent).toContain("Hide symbols");
    const hiddenMessages = messages.length;
    click(root().querySelector<HTMLElement>('#yeti-notationMenu [data-symbols="hidden"]')!);
    expect(messages).toHaveLength(hiddenMessages);

    click(root().querySelector<HTMLElement>('#yeti-notationMenu [data-symbols="always"]')!);
    expect(byId("world").dataset.symbols).toBe("always");
    click(root().querySelector<HTMLElement>('#yeti-notationMenu [data-symbols="auto"]')!);
    expect(byId("world").dataset.symbols).toBe("auto");
    expect(byId("notationHelp").textContent).toContain("Hover or select");

    click(root().querySelector<HTMLElement>('[data-notation="crows-foot"]')!);
    expect(messages).toContainEqual({ type: "setNotation", notation: "crows-foot" });
    expect(
      root().querySelectorAll(".cardinality[data-cardinality]").length
    ).toBeGreaterThan(0);
  });

  it("ignores selecting the symbol mode that is already active", async () => {
    const diagram = mount();
    await setData(diagram, baseData(), { symbols: "always" });
    const always = root().querySelector<HTMLElement>(
      '#yeti-notationMenu [data-symbols="always"]'
    )!;

    click(always);

    expect(messages).toEqual([]);
    expect(byId("world").dataset.symbols).toBe("always");

    await setData(diagram, baseData(), {
      notation: "numeric",
      symbols: "always",
    });
    click(
      root().querySelector<HTMLElement>(
        '#yeti-notationMenu [data-notation="numeric"]'
      )!
    );
    expect(messages).toEqual([]);

    await setData(diagram, baseData(), {
      notation: "crows-foot",
      symbols: "hidden",
    });
    click(
      root().querySelector<HTMLElement>(
        '#yeti-notationMenu [data-notation="numeric"]'
      )!
    );
    expect(messages).toContainEqual({ type: "setNotation", notation: "numeric" });
    expect(
      messages.some((message) => (message as { type: string }).type === "setSymbols")
    ).toBe(false);
  });

  it("previews spacing and persists it on change", async () => {
    const diagram = mount();
    await setData(diagram, baseData(), { layout: "horizontal" });
    const spacing = byId<HTMLInputElement>("spacing");
    const value = byId<HTMLOutputElement>("spacingValue");

    vi.useFakeTimers();
    spacing.value = "120";
    spacing.dispatchEvent(new Event("input", { bubbles: true }));
    spacing.value = "130";
    spacing.dispatchEvent(new Event("input", { bubbles: true }));
    expect(value.textContent).toBe("130 px");
    spacing.dispatchEvent(new Event("change", { bubbles: true }));
    expect(messages).toContainEqual({ type: "setSpacing", spacing: 130 });
    vi.advanceTimersByTime(120);
    vi.useRealTimers();
    await tick();

    await setData(diagram, baseData(), { layout: "manual" });
    expect(spacing.disabled).toBe(true);
  });
});

describe("layout comparison", () => {
  it("renders the compare grid and applies each algorithm", async () => {
    const diagram = mount();
    await setData(diagram, baseData());
    const dialog = byId<HTMLDialogElement>("compareDialog");

    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="compare"]')!);
    expect(dialog.open).toBe(true);
    const grid = byId("compareGrid");
    expect(grid.textContent).toContain("Hierarchical");
    expect(grid.textContent).toContain("Radial");
    expect(grid.textContent).toContain("Force-directed");
    expect(grid.querySelectorAll(".preview svg")).toHaveLength(3);
    expect(grid.querySelectorAll("[data-compare-apply]")).toHaveLength(6);
    expect(grid.querySelectorAll(".cell.is-best").length).toBeGreaterThan(0);

    click(byId("compareClose"));
    expect(dialog.open).toBe(false);

    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="compare"]')!);
    click(grid.querySelector<HTMLElement>('[data-compare-apply="1"]')!);
    expect(messages).toContainEqual({
      type: "setLayout",
      layout: "snowflake",
      positions: {},
    });
    expect(dialog.open).toBe(false);

    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="compare"]')!);
    click(grid.querySelector<HTMLElement>('[data-compare-apply="2"]')!);
    expect(messages).toContainEqual({
      type: "setLayout",
      layout: "force-directed",
      positions: {},
    });

    await setData(diagram, baseData(), { layout: "vertical" });
    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="compare"]')!);
    click(grid.querySelector<HTMLElement>('[data-compare-apply="0"]')!);
    expect(messages).toContainEqual({
      type: "setLayout",
      layout: "vertical",
      positions: {},
    });

    await setData(diagram, baseData(), { layout: "manual" });
    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="compare"]')!);
    expect(dialog.open).toBe(true);
    click(grid.querySelector<HTMLElement>('[data-compare-apply="0"]')!);
    expect(messages).toContainEqual({
      type: "setLayout",
      layout: "horizontal",
      positions: {},
    });
    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="compare"]')!);
    expect(dialog.open).toBe(true);
    dialog.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(dialog.open).toBe(false);
  });

  it("explains why compare is unavailable", async () => {
    const empty = mount();
    empty.compare();
    expect(byId("status").textContent).toBe(
      "Open a Yeti schema before comparing layouts."
    );
    expect(messages).toContainEqual({
      type: "notify",
      message: "Open a Yeti schema before comparing layouts.",
    });

    const diagram = mount();
    const many = dataWith(
      Array.from({ length: 251 }, (_, index) =>
        entity(`entity:app.t${index}`, `t${index}`)
      )
    );
    await setData(diagram, many);
    diagram.compare();
    expect(byId("status").textContent).toBe("Compare is limited to 250 tables.");
    expect(messages).toContainEqual({
      type: "notify",
      message: "Compare is limited to 250 tables.",
    });

    const noNodes = mount();
    await setData(noNodes, dataWith([], []));
    noNodes.compare();
    expect(byId("compareDialog").open).toBe(false);
  });
});

describe("selection, inspector and edge interactions", () => {
  it("shows node details and follows inspector relationship buttons", async () => {
    const diagram = mount();
    const data = baseData();
    await setData(diagram, data);

    click(node("entity:app.users"));
    const inspector = byId("inspector");
    expect(inspector.hidden).toBe(false);
    expect(byId("inspectorTitle").textContent).toBe("users");
    expect(byId("inspectorBody").textContent).toContain("Columns (3)");
    expect(byId("inspectorBody").textContent).toContain("Relationship");

    const relationship = byId("inspectorBody").querySelector<HTMLElement>(
      "[data-inspect-edge]"
    )!;
    click(relationship);
    expect(inspector.hidden).toBe(true);

    click(node("entity:app.users"));
    click(byId("inspectorClose"));
    expect(inspector.hidden).toBe(true);

    click(node("entity:app.audit"));
    expect(byId("inspectorTitle").textContent).toBe("audit");
    expect(byId("inspectorBody").textContent).toContain("No relationships.");
  });

  it("highlights, selects and dismisses edges", async () => {
    const diagram = mount();
    await setData(diagram, baseData());
    const wire = edge("rel:posts.author");

    pointer(wire, "pointerenter");
    expect(wire.classList.contains("is-active")).toBe(true);
    pointer(wire, "pointerleave");
    expect(wire.classList.contains("is-active")).toBe(false);

    click(wire);
    expect(wire.classList.contains("is-active")).toBe(true);
    expect(byId("inspector").hidden).toBe(true);

    key(wire, "Enter");
    expect(wire.classList.contains("is-active")).toBe(true);
    key(wire, "Escape");
    expect(wire.classList.contains("is-active")).toBe(false);

    pointer(wire, "pointerenter");
    key(wire, "x");
    expect(wire.classList.contains("is-active")).toBe(true);
    pointer(wire, "pointerleave");
  });

  it("traces every field named by a composite relationship", async () => {
    const diagram = mount();
    await setData(diagram, baseData());
    const wire = edge("rel:users.tags");

    click(wire);
    const users = node("entity:app.users");
    expect(
      users.querySelector('.field[data-field="name"]')!.classList.contains("is-traced")
    ).toBe(true);
    expect(
      users.querySelector('.field[data-field="email"]')!.classList.contains("is-traced")
    ).toBe(true);

    click(users);
    expect(
      users.querySelector('.field[data-field="name"]')!.classList.contains("is-traced")
    ).toBe(false);
  });

  it("clears a selected and a hovered edge that disappears", async () => {
    const diagram = mount();
    const data = baseData();
    await setData(diagram, data);
    click(edge("rel:posts.author"));
    pointer(edge("rel:comments.post"), "pointerenter");

    await setData(diagram, dataWith(data.nodes, [data.edges[3]!]));

    expect(root().querySelectorAll(".edge")).toHaveLength(1);
    expect(byId("inspector").hidden).toBe(true);
    expect(root().querySelector('.edge[data-id="rel:posts.author"]')).toBeNull();
    expect(root().querySelector('.edge[data-id="rel:comments.post"]')).toBeNull();
  });

  it("clears an inspector selection for an edge that cannot be rendered", async () => {
    const diagram = mount();
    const data = baseData();
    const broken: DiagramData["edges"][number] = {
      id: "rel:broken",
      from: "entity:app.posts",
      to: "entity:app.missing",
      fromField: "id",
      toField: "id",
      cardinality: "N:1",
    };
    const implicitOut: DiagramData["edges"][number] = {
      id: "rel:implicit-out",
      from: "entity:app.posts",
      to: "entity:app.tags",
      cardinality: "N:1",
    };
    const implicitIn: DiagramData["edges"][number] = {
      id: "rel:implicit-in",
      from: "entity:app.tags",
      to: "entity:app.posts",
      cardinality: "1:N",
    };
    await setData(
      diagram,
      dataWith(data.nodes, [...data.edges, broken, implicitOut, implicitIn])
    );

    click(node("entity:app.posts"));
    expect(byId("inspectorBody").textContent).toContain("?");
    const relationship = byId("inspectorBody").querySelector<HTMLElement>(
      '[data-inspect-edge="rel:broken"]'
    )!;
    expect(relationship.textContent).toContain("?");
    click(relationship);
    expect(byId("inspector").hidden).toBe(true);

    click(node("entity:app.posts").querySelector<HTMLElement>(".node-toggle")!);
    await tick();
    expect(byId("inspector").hidden).toBe(true);
    expect(root().querySelector('.edge[data-id="rel:broken"]')).toBeNull();

    click(node("entity:app.posts"));
    const valid = byId("inspectorBody").querySelector<HTMLElement>(
      "[data-inspect-edge]"
    )!;
    valid.removeAttribute("data-inspect-edge");
    click(valid);
    expect(byId("inspectorTitle").textContent).toBe("posts");
    expect(byId("inspector").hidden).toBe(false);
  });

  it("handles a relationship without explicit field names", async () => {
    const diagram = mount();
    const data = baseData();
    const implicit: DiagramData["edges"][number] = {
      id: "rel:implicit",
      from: "entity:app.users",
      to: "entity:app.tags",
      cardinality: "N:1",
    };
    await setData(diagram, dataWith(data.nodes, [...data.edges, implicit]));

    const wire = edge("rel:implicit");
    pointer(wire, "pointerenter");
    expect(wire.classList.contains("is-active")).toBe(true);
    expect(
      root().querySelectorAll(".field.is-traced")
    ).toHaveLength(0);
    pointer(wire, "pointerleave");
  });
});

describe("crossings, filtering and routing", () => {
  it("draws crossing markers on demand", async () => {
    const diagram = mount();
    const data = dataWith(
      [
        entity("entity:app.a", "a"),
        entity("entity:app.b", "b"),
        entity("entity:app.c", "c"),
        entity("entity:app.d", "d"),
      ],
      [
        {
          id: "rel:ab",
          from: "entity:app.a",
          to: "entity:app.b",
          cardinality: "N:1",
        },
        {
          id: "rel:cd",
          from: "entity:app.c",
          to: "entity:app.d",
          cardinality: "N:1",
        },
      ]
    );
    await setData(diagram, data, {
      positions: {
        "entity:app.a": { x: 70, y: 150 },
        "entity:app.b": { x: 470, y: 150 },
        "entity:app.c": { x: 270, y: 450 },
        "entity:app.d": { x: 270, y: -150 },
      },
    });

    expect(byId("crossingToggle").hidden).toBe(false);
    click(byId("crossingToggle"));
    expect(byId("crossingToggle").getAttribute("aria-pressed")).toBe("true");
    const marks = byId("edges").querySelector("#yeti-crossingMarks")!;
    expect(marks.querySelectorAll("circle").length).toBeGreaterThan(0);

    click(byId("crossingToggle"));
    expect(byId("edges").querySelector("#yeti-crossingMarks")).toBeNull();

    click(byId("crossingToggle"));
    await setData(diagram, { ...data, hasSchema: false }, {});
    expect(byId("edges").querySelector("#yeti-crossingMarks")).toBeNull();
  });

  it("selects and fits a node from the filter", async () => {
    const diagram = mount();
    await setData(diagram, baseData());
    const canvas = byId("canvas");
    Object.defineProperty(canvas, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }),
    });
    const filter = byId<HTMLInputElement>("filter");

    filter.value = "posts";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
    const enter = key(filter, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(node("entity:app.posts").classList.contains("is-active")).toBe(true);
    expect(byId("inspector").hidden).toBe(false);
    expect(byId("zoom").textContent).not.toBe("100%");

    const other = key(filter, "x");
    expect(other.defaultPrevented).toBe(false);

    click(node("entity:app.users"));
    filter.value = "zzz";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
    pointer(byId("canvas"), "pointerdown", { button: 0 });
    key(filter, "Enter");
    expect(byId("inspector").hidden).toBe(true);

    filter.value = "";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
    key(filter, "Enter");
    expect(byId("inspector").hidden).toBe(true);
  });

  it("reroutes when collapsed state changes in manual layout", async () => {
    const diagram = mount();
    const data = baseData();
    await setData(diagram, data);
    const before = root().querySelector(".edge path.wire")!.getAttribute("d");

    await setData(diagram, data, {
      collapsed: ["entity:app.posts"],
      positions: positionsFor(data),
    });

    const after = root().querySelector(".edge path.wire")!.getAttribute("d");
    expect(after).not.toBe(before);
    expect(node("entity:app.posts").classList.contains("is-collapsed")).toBe(true);
  });

  it("reroutes without re-placing when the layout key is unchanged", async () => {
    const diagram = mount();
    const data = baseData();
    await setData(diagram, data, { layout: "snowflake", positions: {} });
    const before = node("entity:app.posts").style.top;

    await setData(diagram, data, { layout: "snowflake", positions: {} });
    expect(node("entity:app.posts").style.top).toBe(before);

    click(node("entity:app.posts").querySelector<HTMLElement>(".node-toggle")!);
    await tick();

    expect(node("entity:app.posts").classList.contains("is-collapsed")).toBe(true);
    expect(node("entity:app.posts").style.top).toBe(before);
  });

  it("falls back to manual placement when the engine rejects spacing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const diagram = mount();
    await setData(diagram, baseData(), {
      layout: "horizontal",
      positions: {},
      spacing: -1,
    });

    expect(error).toHaveBeenCalled();
    expect(byId("status").textContent).toBe("Layout failed; keeping positions");
    expect(root().querySelectorAll(".node")).toHaveLength(baseData().nodes.length);
  });
});

describe("keyboard shortcuts and stale element guards", () => {
  it("handles global shortcuts and input guards", async () => {
    const diagram = mount();
    await setData(diagram, baseData());
    const filter = byId<HTMLInputElement>("filter");

    key(window, "k", { ctrlKey: true });
    expect(byId("toolbar").hidden).toBe(false);
    expect(document.activeElement).toBe(filter);

    const slash = key(filter, "/");
    expect(slash.defaultPrevented).toBe(false);

    filter.blur();
    key(window, "Enter", { ctrlKey: true });
    expect(messages).toContainEqual({ type: "generate", dialect: "postgres" });

    diagram.setBusy(true);
    const generated = messages.filter(
      (message) => (message as { type: string }).type === "generate"
    ).length;
    key(window, "Enter", { metaKey: true });
    expect(
      messages.filter((message) => (message as { type: string }).type === "generate")
    ).toHaveLength(generated);
    diagram.setBusy(false);

    key(window, "+");
    const zoomedIn = byId("zoom").textContent;
    expect(zoomedIn).not.toBe("100%");
    key(window, "=");
    key(window, "-");
    key(window, "0");
    expect(byId("zoom").textContent).toBe("100%");
    key(window, "f");
    expect(byId("zoom").textContent).toContain("%");

    click(byId("notationButton"));
    key(window, "Escape");
    expect(byId("notationMenu").hidden).toBe(true);
  });

  it("uses the default accent when a detached node is re-colored", async () => {
    const diagram = mount();
    const data = baseData();
    await setData(diagram, data);
    const users = node("entity:app.users");
    const colorButton = users.querySelector<HTMLElement>(".node-color")!;

    await setData(
      diagram,
      dataWith([data.nodes[1]!], []),
      { positions: { "entity:app.posts": { x: 40, y: 60 } } }
    );
    click(colorButton);
    expect(byId("colorPicker").hidden).toBe(false);
  });

  it("collapses a detached node without moving other cards", async () => {
    const diagram = mount();
    const data = baseData();
    await setData(diagram, data);
    const toggle = node("entity:app.users").querySelector<HTMLElement>(
      ".node-toggle"
    )!;

    await setData(
      diagram,
      dataWith([data.nodes[1]!], []),
      { positions: { "entity:app.posts": { x: 40, y: 60 } } }
    );
    click(toggle);

    expect(messages).toContainEqual({
      type: "saveCollapsed",
      collapsed: ["entity:app.users"],
    });
    expect(node("entity:app.posts")).toBeTruthy();
  });

  it("ignores color swatches and inputs before a target exists", async () => {
    const diagram = mount();
    await setData(diagram, baseData());
    const before = messages.length;

    click(root().querySelector<HTMLElement>('[data-color*="charts-red"]')!);
    const custom = byId<HTMLInputElement>("colorInput");
    custom.value = "#123456";
    custom.dispatchEvent(new Event("change", { bubbles: true }));
    expect(messages).toHaveLength(before);
  });

  it("closes menus on a backdrop click and keeps the dialog open on inner clicks", async () => {
    const diagram = mount();
    await setData(diagram, baseData());

    click(byId("notationButton"));
    click(byId("notationMenu"));
    expect(byId("notationMenu").hidden).toBe(false);

    click(byId("layoutButton"));
    const dialog = byId<HTMLDialogElement>("compareDialog");
    click(root().querySelector<HTMLElement>('[data-action="compare"]')!);
    expect(dialog.open).toBe(true);
    click(byId("compareGrid"));
    expect(dialog.open).toBe(true);
    dialog.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(dialog.open).toBe(false);

    click(node("entity:app.users").querySelector<HTMLElement>(".node-color")!);
    expect(byId("colorPicker").hidden).toBe(false);
    click(document.body);
    expect(byId("colorPicker").hidden).toBe(true);
  });

  it("scales kept manual positions when the host font changes", async () => {
    const diagram = mount();
    const data = baseData();
    await setData(diagram, data, { fontSize: 12 });
    const before = node("entity:app.users").style.left;

    diagram.setData({
      type: "data",
      data,
      dialect: "postgres",
      positions: {},
      collapsed: [],
      layout: "manual",
      fontSize: 24,
    });
    await tick();

    expect(node("entity:app.users").style.left).not.toBe(before);
    expect(root().style.getPropertyValue("--ui-scale")).toBe("2");
  });

  it("exports the current diagram", async () => {
    const diagram = mount();
    await setData(diagram, baseData());

    click(byId("export"));
    expect(messages).toContainEqual({ type: "exportSvg" });
  });

  it("reports a container without the diagram root", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const query = host.querySelector.bind(host);
    let diagramLookups = 0;
    host.querySelector = ((selector: string) => {
      if (selector === ".yeti-diagram" && ++diagramLookups === 2) return null;
      return query(selector);
    }) as typeof host.querySelector;

    expect(() => mountDiagram({ container: host })).toThrow(
      "missing .yeti-diagram root"
    );
  });
});
