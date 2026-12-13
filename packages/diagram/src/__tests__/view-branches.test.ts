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
  messages = [];
});

afterEach(() => {
  for (const diagram of mounted) diagram.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(withPost = true) {
  const diagram = mountDiagram({
    container,
    ...(withPost
      ? {
          postMessage: (message: unknown) => {
            messages.push(message);
          },
        }
      : {}),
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
function click(element: Element, init: MouseEventInit = {}) {
  element.dispatchEvent(
    new window.MouseEvent("click", { bubbles: true, cancelable: true, ...init })
  );
}
function dblclick(element: Element) {
  element.dispatchEvent(
    new window.MouseEvent("dblclick", { bubbles: true, cancelable: true })
  );
}
function pointer(target: Element | Window, type: string, init: MouseEventInit = {}) {
  target.dispatchEvent(
    new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init })
  );
}
function key(target: Element | Window, key: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(
    new window.KeyboardEvent("keydown", { bubbles: true, ...init, key })
  );
}
function flushFrames() {
  const queue = frames;
  frames = [];
  for (const callback of queue) callback(0);
}
async function tick(ms = 0) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function field(
  name: string,
  type: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    name,
    type,
    kind: "scalar" as const,
    pk: false,
    fk: false,
    unique: false,
    ...overrides,
  };
}

function entity(
  id: string,
  name: string,
  x: number,
  y: number,
  fields = [field("id", "serial", { pk: true })],
  line?: number,
  column?: number
) {
  return {
    id,
    kind: "entity" as const,
    namespace: "app",
    name,
    file: "/tmp/schema.yeti",
    line,
    column,
    fields,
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

async function setData(
  diagram: ReturnType<typeof mount>,
  data: DiagramData,
  options: Record<string, unknown> = {}
) {
  diagram.setData({
    type: "data",
    data,
    dialect: "postgres",
    positions: Object.fromEntries(
      data.nodes.map((item, index) => [
        item.id,
        { x: 40 + index * 300, y: 60 },
      ])
    ),
    collapsed: [],
    layout: "manual",
    ...options,
  });
  await tick();
}

describe("view branch coverage", () => {
  it("mounts without a postMessage callback and handles omitted options", async () => {
    const diagram = mount(false);
    diagram.setData({
      type: "data",
      data: dataWith([entity("entity:app.users", "users", 0, 0)]),
      dialect: "postgres",
      // positions, collapsed, layout omitted
    });
    await tick();
    click(byId("openSchema"));
    expect(messages).toEqual([]);

    const select = byId<HTMLSelectElement>("dialect");
    select.innerHTML = "";
    diagram.setDialect("mysql");
    expect(byId("dialectMeta").textContent).toContain("PostgreSQL");

    click(byId("toolbarToggle"));
    click(byId("toolbarToggle"));
    expect(byId("toolbarToggle").textContent).toContain("▸");
  });

  it("scales manual positions and survives a reset race", async () => {
    const diagram = mount();
    const users = entity("entity:app.users", "users", 0, 0);
    const posts = entity("entity:app.posts", "posts", 0, 200);
    await setData(diagram, dataWith([users, posts]), {
      fontSize: 14,
      layout: "snowflake",
    });
    const before = node("entity:app.users").style.left;

    await setData(diagram, dataWith([users, posts]), {
      fontSize: 24,
      layout: "manual",
      positions: {},
    });
    expect(node("entity:app.users").style.left).not.toBe(before);

    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="reset"]')!);
    pointer(node("entity:app.users"), "pointerdown", { button: 0 });
    click(byId("fit"));
    await tick(10);
  });

  it("handles color picker fallback paths", async () => {
    const diagram = mount();
    const users = entity("entity:app.users", "users", 0, 0);
    const view = {
      id: "view:app.users_view",
      kind: "view" as const,
      namespace: "app",
      name: "users_view",
      fields: [field("id", "integer")],
    };
    await setData(diagram, dataWith([users, view]));

    click(byId("layoutButton"));
    click(node("entity:app.users").querySelector<HTMLElement>(".node-color")!);
    expect(byId("layoutMenu").hidden).toBe(true);

    click(node("view:app.users_view").querySelector<HTMLElement>(".node-color")!);
    await setData(diagram, dataWith([users]));
    click(root().querySelector<HTMLElement>('[data-action="auto-color"]')!);
    expect(messages).toContainEqual({ type: "saveColors", colors: {} });

    click(node("entity:app.users").querySelector<HTMLElement>(".node-color")!);
    expect(byId("colorPicker").hidden).toBe(false);
    click(byId("layoutButton"));
    expect(byId("colorPicker").hidden).toBe(true);

    vi.stubGlobal(
      "getComputedStyle",
      () =>
        ({
          getPropertyValue: () => "",
          fontSize: "12px",
          fontFamily: "UI",
          color: "rgb(18, 52, 86)",
        }) as unknown as CSSStyleDeclaration
    );
    click(node("entity:app.users").querySelector<HTMLElement>(".node-color")!);
    expect(byId<HTMLInputElement>("colorInput").value).toBe("#123456");

    const noColor = root().querySelector<HTMLElement>('[data-color*="charts-green"]')!;
    noColor.removeAttribute("data-color");
    click(noColor);
    expect(messages).toContainEqual({ type: "saveColors", colors: {} });

    const app = root().querySelector<HTMLElement>(".app")!;
    const button = node("entity:app.users").querySelector<HTMLElement>(".node-color")!;
    const picker = byId("colorPicker");
    Object.defineProperty(app, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }),
    });
    Object.defineProperty(button, "getBoundingClientRect", {
      value: () => ({ left: 20, top: 10, right: 40, bottom: 30, width: 20, height: 20 }),
    });
    Object.defineProperty(picker, "offsetWidth", { value: 100 });
    Object.defineProperty(picker, "offsetHeight", { value: 50 });
    click(button);
    expect(picker.style.top).toBe("36px");
    vi.unstubAllGlobals();
  });

  it("covers node and field event guards", async () => {
    const diagram = mount();
    const users = entity("entity:app.users", "users", 0, 0, [
      field("id", "serial", { pk: true }),
    ], 5);
    await setData(diagram, dataWith([users]));
    const element = node("entity:app.users");
    const toggle = element.querySelector<HTMLElement>(".node-toggle")!;
    const open = element.querySelector<HTMLElement>(".node-open")!;
    const header = element.querySelector<HTMLElement>("header")!;
    const name = element.querySelector<HTMLElement>(".name")!;
    const item = element.querySelector<HTMLElement>(".field")!;

    dblclick(toggle);
    dblclick(open);
    dblclick(header);
    expect(messages).toContainEqual({
      type: "reveal",
      file: "/tmp/schema.yeti",
      line: 5,
      column: 1,
    });

    key(name, "Enter");
    element.dataset.moved = "true";
    click(element);

    element.dataset.moved = "true";
    click(item);

    key(item, " ");
    pointer(element, "pointerdown", { button: 1 });
  });

  it("renders every field icon", async () => {
    const diagram = mount();
    const fields = [
      field("email_address", "varchar"),
      field("payload", "jsonb"),
      field("active", "boolean"),
      field("created_at", "timestamp"),
      field("starts_at", "time"),
      field("uuid", "uuid"),
      field("count", "integer"),
      field("label", "text"),
      field("relation", "users", { kind: "entity" }),
      field("state", "status", { kind: "enum" }),
    ];
    await setData(diagram, dataWith([entity("entity:app.users", "users", 0, 0, fields)]));
    const icons = root().querySelectorAll(".field .ficon svg");
    expect(icons).toHaveLength(fields.length);
    const paths = new Set(
      Array.from(icons).map((icon) => icon.innerHTML)
    );
    expect(paths.size).toBeGreaterThan(5);
  });

  it("coalesces drag frames", async () => {
    const diagram = mount();
    await setData(diagram, dataWith([entity("entity:app.users", "users", 0, 0)]));
    const element = node("entity:app.users");
    pointer(element, "pointerdown", { button: 0, clientX: 0, clientY: 0 });
    pointer(window, "pointermove", { clientX: 30, clientY: 30 });
    pointer(window, "pointermove", { clientX: 40, clientY: 40 });
    expect(frames.length).toBe(1);
    flushFrames();
    pointer(window, "pointerup");
  });

  it("renders edge geometry in every direction", async () => {
    const diagram = mount();
    const top = entity("entity:app.top", "top", 0, 0);
    const middle = entity("entity:app.middle", "middle", 0, 200);
    const left = entity("entity:app.left", "left", 600, 200);
    const view = {
      id: "view:app.one",
      kind: "view" as const,
      namespace: "app",
      name: "one",
      fields: [field("id", "integer")],
    };
    const viewTwo = {
      id: "view:app.two",
      kind: "view" as const,
      namespace: "app",
      name: "two",
      fields: [field("id", "integer")],
    };
    const edges = [
      {
        id: "down",
        from: "entity:app.top",
        to: "entity:app.middle",
        cardinality: "N:1" as const,
      },
      {
        id: "up",
        from: "entity:app.middle",
        to: "entity:app.top",
        cardinality: "N:1" as const,
      },
      {
        id: "right",
        from: "entity:app.middle",
        to: "entity:app.left",
        cardinality: "N:1" as const,
      },
      {
        id: "left",
        from: "entity:app.left",
        to: "entity:app.middle",
        cardinality: "1:N" as const,
      },
      {
        id: "aligned",
        from: "entity:app.top",
        to: "view:app.one",
        fromField: "id",
        toField: "id",
        cardinality: "1:1" as const,
      },
    ];
    await setData(
      diagram,
      dataWith([top, middle, left, view, viewTwo], edges),
      {
        positions: {
          "entity:app.top": { x: 100, y: 100 },
          "entity:app.middle": { x: 100, y: 300 },
          "entity:app.left": { x: 400, y: 300 },
          "view:app.one": { x: 100, y: 500 },
          "view:app.two": { x: 600, y: 500 },
        },
      }
    );

    const paths = Array.from(root().querySelectorAll(".edge path.wire")).map(
      (path) => path.getAttribute("d")
    );
    expect(paths).toHaveLength(5);
    expect(new Set(paths).size).toBe(5);
    expect(byId("meta").textContent).toContain("2 views");
    expect(byId("meta").textContent).toContain("3 entities");
    expect(byId("meta").textContent).toContain("5 relations");

    pointer(node("entity:app.top"), "pointerenter");
    const active = root().querySelectorAll(".edge.is-active");
    expect(active.length).toBeGreaterThan(0);
  });

  it("filters before data exists", async () => {
    mount();
    const filter = byId<HTMLInputElement>("filter");
    filter.value = "query";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
    expect(byId("toolbarToggle").dataset.filtered).toBe("true");
  });

  it("expands collapsed nodes and shifts following nodes", async () => {
    const diagram = mount();
    const users = entity("entity:app.users", "users", 0, 100, [
      field("id", "serial", { pk: true }),
      field("email", "varchar"),
    ]);
    const posts = entity("entity:app.posts", "posts", 0, 400);
    await setData(diagram, dataWith([users, posts]), {
      positions: {
        "entity:app.users": { x: 40, y: 100 },
        "entity:app.posts": { x: 40, y: 400 },
      },
    });

    click(node("entity:app.users").querySelector<HTMLElement>(".node-toggle")!);
    await tick();
    expect(node("entity:app.users").classList.contains("is-collapsed")).toBe(
      true
    );
    const collapsedTop = Number.parseFloat(node("entity:app.posts").style.top);

    click(node("entity:app.users").querySelector<HTMLElement>(".node-toggle")!);
    await tick();
    expect(node("entity:app.users").classList.contains("is-collapsed")).toBe(
      false
    );
    expect(Number.parseFloat(node("entity:app.posts").style.top)).not.toBe(
      collapsedTop
    );
  });

  it("covers fit and zoom boundaries", async () => {
    const diagram = mount();
    click(byId("fit"));
    await setData(diagram, dataWith([entity("entity:app.users", "users", 0, 0)]));

    const canvas = byId("canvas");
    Object.defineProperty(canvas, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }),
    });
    byId("world").style.width = "";
    click(byId("fit"));
    expect(byId("world").style.transform).toContain("translate");

    Object.defineProperty(canvas, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 }),
    });
    click(byId("fit"));
    expect(byId("world").style.transform).toContain("translate");

    for (let index = 0; index < 20; index += 1) click(byId("zoom-in"));
    const zoom = byId("zoom").textContent;
    click(byId("zoom-in"));
    expect(byId("zoom").textContent).toBe(zoom);
  });

  it("handles reveal metadata fallbacks", async () => {
    const diagram = mount();
    const users = entity(
      "entity:app.users",
      "users",
      0,
      0,
      [field("id", "serial", { pk: true })],
      5
    );
    await setData(diagram, dataWith([users]));
    const item = node("entity:app.users").querySelector<HTMLElement>(".field")!;
    click(item);
    expect(messages).toContainEqual({
      type: "reveal",
      file: "/tmp/schema.yeti",
      line: 5,
      column: 1,
    });

    const noLine = entity("entity:app.noline", "noline", 0, 0, [
      { ...field("id", "serial"), file: undefined, line: undefined, column: undefined },
    ]);
    await setData(diagram, dataWith([noLine]));
    click(node("entity:app.noline").querySelector<HTMLElement>(".field")!);
    expect(messages.filter((message: any) => message.type === "reveal")).toHaveLength(1);
  });

  it("clears status timers and refreshes changed scales", async () => {
    const diagram = mount();
    await setData(diagram, dataWith([entity("entity:app.users", "users", 0, 0)]), {
      fontSize: 0,
    });
    vi.useFakeTimers();
    diagram.setStatus("first");
    diagram.setStatus("second");
    expect(byId("status").textContent).toBe("second");
    vi.advanceTimersByTime(1900);

    let size = 6;
    vi.stubGlobal(
      "getComputedStyle",
      () =>
        ({
          getPropertyValue: (property: string) =>
            property === "--vscode-editor-font-size" ? `${size}px` : "",
          fontSize: "12px",
          fontFamily: "UI",
          color: "rgb(1, 2, 3)",
        }) as unknown as CSSStyleDeclaration
    );
    diagram.refreshTheme();
    size = 24;
    diagram.refreshTheme();
    expect(root().style.getPropertyValue("--ui-scale")).toBe("2");
  });


  it("clears hover state when a node disappears", async () => {
    const diagram = mount();
    const users = entity("entity:app.users", "users", 0, 0);
    const view = {
      id: "view:app.one",
      kind: "view" as const,
      namespace: "app",
      name: "one",
      fields: [field("id", "integer")],
    };
    await setData(diagram, dataWith([users, view]));
    pointer(node("entity:app.users"), "pointerenter");
    await setData(diagram, dataWith([view]));
    expect(node("entity:app.users")).toBeNull();
  });

  it("renders singular relation and entity counts", async () => {
    const diagram = mount();
    const users = entity("entity:app.users", "users", 0, 0);
    await setData(
      diagram,
      dataWith([users], [
        {
          id: "self",
          from: "entity:app.users",
          to: "entity:app.users",
          cardinality: "1:1",
        },
      ])
    );
    expect(byId("meta").textContent).toBe("1 entity · 1 relation");
  });

  it("reuses node styles across identical renders", async () => {
    const diagram = mount();
    const data = dataWith([entity("entity:app.users", "users", 0, 0)]);
    const positions = {
      "entity:app.users": { x: 40, y: 60 },
    };
    await setData(diagram, data, { fontSize: 12, positions });
    const element = node("entity:app.users");
    const left = element.style.left;
    await setData(diagram, data, { fontSize: 12, positions });
    expect(node("entity:app.users")).toBe(element);
    expect(element.style.left).toBe(left);
  });

  it("ignores unrelated field keys", async () => {
    const diagram = mount();
    await setData(diagram, dataWith([entity("entity:app.users", "users", 0, 0, [
      field("id", "serial", { pk: true }),
    ], 3)]));
    const item = node("entity:app.users").querySelector<HTMLElement>(".field")!;
    key(item, "x");
    expect(messages).toEqual([]);
  });

  it("handles reset during a drag", async () => {
    const diagram = mount();
    await setData(diagram, dataWith(
      [entity("entity:app.users", "users", 0, 0), entity("entity:app.posts", "posts", 0, 200)],
      [
        {
          id: "rel",
          from: "entity:app.users",
          to: "entity:app.posts",
          fromField: "id",
          toField: "id",
          cardinality: "N:1",
        },
      ]
    ));
    const users = node("entity:app.users");
    pointer(users, "pointerdown", { button: 0, clientX: 0, clientY: 0 });
    pointer(window, "pointermove", { clientX: 40, clientY: 40 });

    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="reset"]')!);
    click(users.querySelector<HTMLElement>(".node-toggle")!);
    pointer(window, "pointerup");
    await tick(20);
  });

  it("uses horizontal ELK layout options", async () => {
    const diagram = mount();
    diagram.setData({
      type: "data",
      data: dataWith(
        [entity("entity:app.users", "users", 0, 0), entity("entity:app.posts", "posts", 0, 0)],
        [
          {
            id: "rel",
            from: "entity:app.users",
            to: "entity:app.posts",
            fromField: "id",
            toField: "id",
            cardinality: "N:1",
          },
        ]
      ),
      dialect: "postgres",
      positions: {},
      collapsed: [],
      layout: "horizontal",
    });
    await tick(300);
    expect(node("entity:app.users").style.left).not.toBe("");
    expect(root().querySelector(".edge path")!.getAttribute("d")).toContain("M");
  });

  it("tolerates malformed pre-existing markup and icon slots", () => {
    const malformed = document.createElement("div");
    malformed.innerHTML = '<div class="yeti-diagram"></div>';
    const badContainer = document.createElement("div");
    badContainer.append(malformed);
    expect(() => mountDiagram({ container: badContainer })).toThrow(
      "missing #yeti-canvas"
    );

    const diagram = mount();
    const secondContainer = document.createElement("div");
    document.body.append(secondContainer);
    mountDiagram({ container: secondContainer });
    const secondRoot = secondContainer.querySelector<HTMLElement>(".yeti-diagram")!;
    secondRoot.innerHTML = secondRoot.querySelector<HTMLElement>(".app")!.innerHTML;
    expect(() => mountDiagram({ container: secondContainer })).toThrow(
      "missing .app"
    );

    const slot = document.createElement("span");
    slot.dataset.icon = "";
    root().append(slot);
    mount();
    expect(messages).toEqual([]);
    diagram.destroy();
  });


  it("ignores generate while busy and closes pickers when opening layouts", async () => {
    const diagram = mount();
    await setData(diagram, dataWith([entity("entity:app.users", "users", 0, 0)]));
    diagram.setBusy(true);
    byId<HTMLButtonElement>("generate").disabled = false;
    click(byId("generate"));
    expect(messages).toEqual([]);

    click(node("entity:app.users").querySelector<HTMLElement>(".node-color")!);
    expect(byId("colorPicker").hidden).toBe(false);
    click(byId("layoutButton"));
    expect(byId("layoutMenu").hidden).toBe(false);
    click(document.body);
    expect(byId("layoutMenu").hidden).toBe(true);
    expect(byId("colorPicker").hidden).toBe(true);

    click(node("entity:app.users").querySelector<HTMLElement>(".node-color")!);
    await setData(diagram, dataWith([entity("entity:app.other", "other", 0, 0)]), {
      layout: "manual",
      positions: { "entity:app.other": { x: 0, y: 0 } },
    });
    expect(node("entity:app.users")).toBeNull();
    expect(byId("colorPicker").hidden).toBe(false);
    click(root().querySelector<HTMLElement>('[data-action="auto-color"]')!);
    expect(byId<HTMLInputElement>("colorInput").value).toBe("#6b7cff");
  });

  it("updates node dimensions when the scale changes", async () => {
    const diagram = mount();
    const users = entity("entity:app.users", "users", 0, 0);
    await setData(diagram, dataWith([users]), { fontSize: 12 });
    const width = node("entity:app.users").style.width;
    await setData(diagram, dataWith([users]), { fontSize: 24 });
    expect(node("entity:app.users").style.width).not.toBe(width);
  });

  it("ignores stale renders when data changes quickly", async () => {
    const diagram = mount();
    const users = dataWith([entity("entity:app.users", "users", 0, 0)]);
    const posts = dataWith([entity("entity:app.posts", "posts", 0, 0)]);
    diagram.setData({
      type: "data",
      data: users,
      dialect: "postgres",
      positions: {},
      collapsed: [],
      layout: "snowflake",
    });
    diagram.setData({
      type: "data",
      data: posts,
      dialect: "postgres",
      positions: {},
      collapsed: [],
      layout: "snowflake",
    });
    await tick(300);
    expect(root().querySelector(".node")!.getAttribute("aria-label")).toContain(
      "posts"
    );
  });
});
