// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountDiagram } from "../view";
import type { DiagramData } from "../data";

const data: DiagramData = {
  hasSchema: true,
  fileName: "schema.yeti",
  filePath: "/tmp/schema.yeti",
  errorCount: 2,
  nodes: [
    {
      id: "entity:app.users",
      kind: "entity",
      namespace: "app",
      name: "users",
      file: "/tmp/schema.yeti",
      line: 2,
      column: 3,
      fields: [
        {
          name: "id",
          type: "serial",
          kind: "scalar",
          pk: true,
          fk: false,
          unique: false,
          file: "/tmp/schema.yeti",
          line: 2,
          column: 3,
        },
        {
          name: "role",
          type: "role",
          kind: "enum",
          pk: false,
          fk: false,
          unique: true,
          file: "/tmp/schema.yeti",
          line: 3,
          column: 3,
        },
        {
          name: "team",
          type: "teams",
          kind: "entity",
          pk: false,
          fk: true,
          unique: false,
          file: "/tmp/schema.yeti",
          line: 4,
          column: 3,
        },
        {
          name: "viewer",
          type: "active_users",
          kind: "view",
          pk: false,
          fk: false,
          unique: false,
        },
        {
          name: "tags",
          type: "text[]",
          kind: "scalar",
          pk: false,
          fk: false,
          unique: false,
        },
      ],
    },
    {
      id: "view:app.active_users",
      kind: "view",
      namespace: "app",
      name: "active_users",
      file: "/tmp/schema.yeti",
      line: 8,
      column: 3,
      fields: [
        {
          name: "id",
          type: "integer",
          kind: "scalar",
          pk: false,
          fk: false,
          unique: false,
        },
      ],
    },
  ],
  edges: [
    {
      id: "rel:users.viewer",
      from: "entity:app.users",
      to: "view:app.active_users",
      fromField: "viewer",
      toField: "id",
      cardinality: "N:1",
    },
    {
      id: "rel:users.tags",
      from: "entity:app.users",
      to: "entity:app.users",
      fromField: "tags",
      toField: "tags",
      cardinality: "N:N",
    },
  ],
};

const positions = {
  "entity:app.users": { x: 40, y: 60 },
  "view:app.active_users": { x: 340, y: 60 },
};

interface Harness {
  container: HTMLDivElement;
  messages: unknown[];
  resize: () => void;
  flushFrames: () => void;
}

let harness: Harness;
let rafQueue: FrameRequestCallback[];
let resizeCallback: (() => void) | undefined;

beforeEach(() => {
  document.body.innerHTML = "";
  rafQueue = [];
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
    rafQueue.push(callback);
    return rafQueue.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    rafQueue = [];
  });

  const container = document.createElement("div");
  document.body.append(container);
  const messages: unknown[] = [];
  harness = {
    container,
    messages,
    resize: () => resizeCallback?.(),
    flushFrames: () => {
      const queue = rafQueue;
      rafQueue = [];
      for (const frame of queue) frame(0);
    },
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(overrides: { postMessage?: (message: unknown) => void } = {}) {
  return mountDiagram({
    container: harness.container,
    postMessage:
      overrides.postMessage ??
      ((message) => {
        harness.messages.push(message);
      }),
  });
}

function root(): HTMLElement {
  return harness.container.querySelector(".yeti-diagram")!;
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return root().querySelector<T>(`#yeti-${id}`)!;
}

function node(id: string): HTMLElement {
  return root().querySelector<HTMLElement>(`.node[data-id="${id}"]`)!;
}

async function setData(diagram: ReturnType<typeof mount>, payload: Partial<Parameters<typeof diagram.setData>[0]> = {}) {
  diagram.setData({
    type: "data",
    data,
    dialect: "mysql",
    positions,
    collapsed: ["view:app.active_users"],
    colors: { "entity:app.users": "#ff0000" },
    layout: "snowflake",
    fontSize: 14,
    editorFontSize: 16,
    ...payload,
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function click(element: Element, init: MouseEventInit = {}) {
  element.dispatchEvent(
    new window.MouseEvent("click", { bubbles: true, cancelable: true, ...init })
  );
}

function pointer(
  target: Element | Window,
  type: string,
  init: MouseEventInit = {}
) {
  target.dispatchEvent(
    new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init })
  );
}

function key(key: string, init: KeyboardEventInit = {}) {
  window.dispatchEvent(
    new window.KeyboardEvent("keydown", { key, bubbles: true, ...init })
  );
}

describe("mountDiagram", () => {
  it("mounts markup, styles, icons, and exposes the instance", async () => {
    const diagram = mount();

    expect(root()).toBeTruthy();
    expect(document.head.querySelector("style[data-yeti-diagram]")).toBeTruthy();
    expect(root().querySelectorAll("[data-icon] svg").length).toBeGreaterThan(0);

    await setData(diagram);
    expect(root().querySelectorAll(".node")).toHaveLength(2);
    expect(root().querySelectorAll(".edge")).toHaveLength(2);
    expect(byId("meta").textContent).toBe("1 entity · 1 view · 2 relations");
    expect(byId("problems").hidden).toBe(false);
    expect(byId("problems").textContent).toBe("2 problems");
    expect(node("view:app.active_users").classList.contains("is-collapsed")).toBe(
      true
    );
    expect(
      node("entity:app.users").style.getPropertyValue("--node-accent")
    ).toBe("#ff0000");
  });

  it("renders the empty states", async () => {
    const diagram = mount();
    await setData(diagram, { data: { ...data, hasSchema: false } });
    expect(byId("empty").hidden).toBe(false);
    expect(byId("emptyHint").textContent).toContain("Open a .yeti file");
    expect(byId("openSchema").hidden).toBe(false);

    await setData(diagram, {
      data: { ...data, hasSchema: true, nodes: [], edges: [], errorCount: 1 },
    });
    expect(byId("emptyHint").textContent).toContain("no entities or views");
    expect(byId("openSchema").hidden).toBe(true);
    expect(byId("meta").textContent).toBe("0 entities");
    expect(byId("problems").textContent).toBe("1 problem");
  });

  it("updates dialect, busy state, status, and theme", async () => {
    const diagram = mount();
    await setData(diagram);
    diagram.setDialect("sqlite");
    expect(byId<HTMLSelectElement>("dialect").value).toBe("sqlite");
    expect(byId("layoutButton").title).toContain("Snowflake");

    diagram.setBusy(true);
    expect(byId<HTMLButtonElement>("generate").disabled).toBe(true);
    diagram.setBusy(false);
    expect(byId<HTMLButtonElement>("generate").disabled).toBe(false);

    diagram.setStatus("Saved");
    expect(byId("status").textContent).toBe("Saved");
    expect(byId("status").dataset.visible).toBe("true");

    diagram.refreshTheme();
    expect(root().style.getPropertyValue("--ui-scale")).not.toBe("");
  });

  it("generates, changes dialect, shows problems, and opens schemas", async () => {
    const diagram = mount();
    await setData(diagram);

    click(byId("generate"));
    expect(harness.messages).toContainEqual({ type: "generate", dialect: "mysql" });

    const select = byId<HTMLSelectElement>("dialect");
    select.value = "sqlite";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(harness.messages).toContainEqual({
      type: "selectDialect",
      dialect: "sqlite",
    });

    click(byId("problems"));
    expect(harness.messages).toContainEqual({ type: "showProblems" });

    await setData(diagram, { data: { ...data, hasSchema: false } });
    click(byId("openSchema"));
    expect(harness.messages).toContainEqual({ type: "openSchema" });
  });

  it("toggles the toolbar and filters nodes and edges", async () => {
    const diagram = mount();
    await setData(diagram);

    click(byId("toolbarToggle"));
    expect(byId("toolbar").hidden).toBe(false);
    expect(byId("toolbarToggle").textContent).toContain("▾");

    const filter = byId<HTMLInputElement>("filter");
    filter.value = "role";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
    expect(byId("toolbarToggle").dataset.filtered).toBe("true");
    expect(node("entity:app.users").classList.contains("is-filtered")).toBe(
      false
    );
    expect(
      node("view:app.active_users").classList.contains("is-filtered")
    ).toBe(true);

    filter.value = "missing";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
    expect(node("entity:app.users").classList.contains("is-filtered")).toBe(
      true
    );
    expect(root().querySelector(".edge")!.classList.contains("is-filtered")).toBe(
      true
    );
  });

  it("opens and closes layout menus and changes layouts", async () => {
    const diagram = mount();
    await setData(diagram);

    click(byId("layoutButton"));
    expect(byId("layoutMenu").hidden).toBe(false);
    expect(byId("layoutButton").getAttribute("aria-expanded")).toBe("true");

    const vertical = root().querySelector<HTMLElement>('[data-layout="vertical"]')!;
    click(vertical);
    expect(byId("layoutMenu").hidden).toBe(true);
    expect(harness.messages).toContainEqual({
      type: "setLayout",
      layout: "vertical",
      positions: expect.objectContaining({
        "entity:app.users": expect.any(Object),
        "view:app.active_users": expect.any(Object),
      }),
    });

    click(byId("layoutButton"));
    const same = root().querySelector<HTMLElement>('[data-layout="vertical"]')!;
    click(same);
    expect(harness.messages.filter((message: any) => message.type === "setLayout")).toHaveLength(1);

    click(byId("layoutButton"));
    click(root().querySelector<HTMLElement>('[data-action="reset"]')!);
    expect(harness.messages).toContainEqual({ type: "resetLayout" });
    expect(harness.messages).toContainEqual({
      type: "saveCollapsed",
      collapsed: [],
    });
  });

  it("changes node colors and toggles node state", async () => {
    const diagram = mount();
    await setData(diagram);

    const users = node("entity:app.users");
    const colorButton = users.querySelector<HTMLElement>(".node-color")!;
    click(colorButton);
    expect(byId("colorPicker").hidden).toBe(false);

    const red = root().querySelector<HTMLElement>('[data-color*="charts-red"]')!;
    click(red);
    expect(users.style.getPropertyValue("--node-accent")).toContain("charts-red");
    expect(harness.messages).toContainEqual({
      type: "saveColors",
      colors: expect.objectContaining({ "entity:app.users": expect.any(String) }),
    });

    const custom = byId<HTMLInputElement>("colorInput");
    custom.value = "#00ff00";
    custom.dispatchEvent(new Event("change", { bubbles: true }));
    expect(harness.messages).toContainEqual({
      type: "saveColors",
      colors: expect.objectContaining({ "entity:app.users": "#00ff00" }),
    });

    click(root().querySelector<HTMLElement>('[data-action="auto-color"]')!);
    expect(harness.messages).toContainEqual({
      type: "saveColors",
      colors: {},
    });

    click(users);
    expect(users.classList.contains("is-active")).toBe(true);
    pointer(users, "pointerenter");
    expect(users.classList.contains("is-active")).toBe(true);
    pointer(users, "pointerleave");
    expect(users.classList.contains("is-active")).toBe(true);

    const toggle = users.querySelector<HTMLElement>(".node-toggle")!;
    click(toggle);
    expect(harness.messages).toContainEqual({
      type: "saveCollapsed",
      collapsed: expect.arrayContaining(["entity:app.users"]),
    });
  });

  it("reveals nodes and fields", async () => {
    const diagram = mount();
    await setData(diagram);

    const users = node("entity:app.users");
    click(users.querySelector<HTMLElement>(".node-open")!);
    expect(harness.messages).toContainEqual({
      type: "reveal",
      file: "/tmp/schema.yeti",
      line: 2,
      column: 3,
    });

    const field = users.querySelector<HTMLElement>(".field")!;
    click(field);
    expect(harness.messages).toContainEqual({
      type: "reveal",
      file: "/tmp/schema.yeti",
      line: 2,
      column: 3,
    });

    const keyEvent = new window.KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    field.dispatchEvent(keyEvent);
    expect(keyEvent.defaultPrevented).toBe(true);
  });

  it("supports keyboard focus and selection", async () => {
    const diagram = mount();
    await setData(diagram);
    const users = node("entity:app.users");

    users.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    expect(users.classList.contains("is-active")).toBe(true);

    users.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    expect(users.classList.contains("is-active")).toBe(false);

    users.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: " ", shiftKey: true, bubbles: true })
    );
    expect(harness.messages).toContainEqual({
      type: "reveal",
      file: "/tmp/schema.yeti",
      line: 2,
      column: 3,
    });
  });

  it("drags nodes and pans the canvas", async () => {
    const diagram = mount();
    await setData(diagram);
    const users = node("entity:app.users");

    pointer(users, "pointerdown", { button: 0, clientX: 10, clientY: 10 });
    pointer(window, "pointermove", { clientX: 40, clientY: 50 });
    harness.flushFrames();
    pointer(window, "pointerup");
    expect(harness.messages).toContainEqual({
      type: "savePositions",
      positions: expect.any(Object),
    });

    const canvas = byId("canvas");
    pointer(canvas, "pointerdown", { button: 0, clientX: 0, clientY: 0 });
    pointer(window, "pointermove", { clientX: 20, clientY: 20 });
    pointer(window, "pointerup");
    expect(canvas.classList.contains("grabbing")).toBe(false);

    pointer(canvas, "pointerdown", { button: 1 });
    pointer(canvas, "pointerleave");
  });

  it("zooms with buttons, wheel, and fit", async () => {
    const diagram = mount();
    await setData(diagram);

    click(byId("zoom-in"));
    expect(byId("zoom").textContent).not.toBe("100%");
    click(byId("zoom-out"));
    click(byId("fit"));

    const canvas = byId("canvas");
    canvas.dispatchEvent(
      new window.WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: -100,
        clientX: 10,
        clientY: 10,
      })
    );
    expect(byId("zoom").textContent).toContain("%");
  });

  it("handles keyboard shortcuts", async () => {
    const diagram = mount();
    await setData(diagram);

    key("Enter", { metaKey: true });
    expect(harness.messages).toContainEqual({ type: "generate", dialect: "mysql" });

    click(byId("layoutButton"));
    key("Escape");
    expect(byId("layoutMenu").hidden).toBe(true);

    click(node("entity:app.users").querySelector<HTMLElement>(".node-color")!);
    key("Escape");
    expect(byId("colorPicker").hidden).toBe(true);

    const filter = byId<HTMLInputElement>("filter");
    filter.value = "role";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
    filter.focus();
    key("Escape");
    expect(filter.value).toBe("");

    filter.blur();
    key("/");
    expect(byId("toolbar").hidden).toBe(false);
    expect(document.activeElement).toBe(filter);
  });

  it("reacts to resize events and resets status timers", async () => {
    const diagram = mount();
    await setData(diagram);
    vi.useFakeTimers();
    harness.resize();
    vi.advanceTimersByTime(150);
    expect(byId("zoom").textContent).toContain("%");

    diagram.setStatus("Saved");
    expect(byId("status").dataset.visible).toBe("true");
    vi.advanceTimersByTime(1900);
    expect(byId("status").dataset.visible).toBe("false");
  });

  it("lays out nodes manually when positions are missing", async () => {
    const diagram = mount();
    await setData(diagram, { layout: "manual", positions: {} });
    const nodes = root().querySelectorAll<HTMLElement>(".node");
    expect(nodes[0]!.style.top).not.toBe("");
    expect(nodes[0]!.style.left).not.toBe("");
  });

  it("reuses and removes node views as data changes", async () => {
    const diagram = mount();
    await setData(diagram);
    const first = node("entity:app.users");

    await setData(diagram, {
      data: {
        ...data,
        nodes: [data.nodes[0]!],
        edges: [],
      },
    });
    expect(node("entity:app.users")).toBe(first);
    expect(root().querySelectorAll(".node")).toHaveLength(1);
    expect(root().querySelectorAll(".edge")).toHaveLength(0);

    await setData(diagram, {
      data: { ...data, nodes: [data.nodes[1]!], edges: [] },
      positions: {},
      layout: "manual",
    });
    expect(node("entity:app.users")).toBeNull();
    expect(root().querySelectorAll(".node")).toHaveLength(1);
  });


  it("ignores actions that have no target", async () => {
    const diagram = mount();
    await setData(diagram, { data: { ...data, hasSchema: false } });
    click(byId("generate"));
    expect(harness.messages).not.toContainEqual(
      expect.objectContaining({ type: "generate" })
    );

    await setData(diagram);
    diagram.setBusy(true);
    click(byId("generate"));
    expect(harness.messages).not.toContainEqual(
      expect.objectContaining({ type: "generate" })
    );

    click(root().querySelector<HTMLElement>('[data-color*="charts-red"]')!);
    click(root().querySelector<HTMLElement>('[data-action="auto-color"]')!);
    const custom = byId<HTMLInputElement>("colorInput");
    custom.value = "#123456";
    custom.dispatchEvent(new Event("change", { bubbles: true }));
  });

  it("falls back when a color cannot be parsed", async () => {
    const diagram = mount();
    await setData(diagram);
    const users = node("entity:app.users");
    click(users.querySelector<HTMLElement>(".node-color")!);
    const swatch = root().querySelector<HTMLElement>('[data-color*="charts-blue"]')!;
    swatch.dataset.color = "not-a-color";
    click(swatch);
    expect(byId<HTMLInputElement>("colorInput").value).toBe("#6b7cff");
  });

  it("handles resize before data and for empty data", async () => {
    const diagram = mount();
    harness.resize();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await setData(diagram, {
      data: { ...data, nodes: [], edges: [], errorCount: 0 },
    });
    harness.resize();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it("ignores moves below the drag threshold and cancels pending frames", async () => {
    const diagram = mount();
    await setData(diagram);
    const users = node("entity:app.users");

    pointer(users, "pointerdown", { button: 0, clientX: 10, clientY: 10 });
    pointer(window, "pointermove", { clientX: 11, clientY: 11 });
    pointer(window, "pointerup");
    expect(harness.messages).not.toContainEqual(
      expect.objectContaining({ type: "savePositions" })
    );

    pointer(users, "pointerdown", { button: 0, clientX: 10, clientY: 10 });
    pointer(window, "pointermove", { clientX: 50, clientY: 50 });
    pointer(window, "pointerup");
    expect(harness.messages).toContainEqual(
      expect.objectContaining({ type: "savePositions" })
    );

    const canvas = byId("canvas");
    pointer(canvas, "pointerdown", { button: 0, clientX: 0, clientY: 0 });
    pointer(users, "pointerdown", { button: 0, clientX: 0, clientY: 0 });
  });

  it("clears selection when a node disappears", async () => {
    const diagram = mount();
    await setData(diagram);
    click(node("entity:app.users"));
    await setData(diagram, {
      data: { ...data, nodes: [data.nodes[1]!], edges: [] },
      positions: {},
      layout: "manual",
    });
    expect(node("entity:app.users")).toBeNull();
  });

  it("keeps existing positions during manual layout", async () => {
    const diagram = mount();
    await setData(diagram, {
      layout: "manual",
      positions: { "entity:app.users": { x: 100, y: 120 } },
    });
    expect(node("entity:app.users").style.left).toContain("px");
    expect(node("view:app.active_users").style.left).not.toBe("");
  });

  it("renders only edges whose endpoints and positions exist", async () => {
    const diagram = mount();
    await setData(diagram, {
      data: {
        ...data,
        edges: [
          ...data.edges,
          {
            id: "missing-node",
            from: "entity:app.users",
            to: "entity:missing",
            fromField: "id",
            toField: "id",
            cardinality: "1:N",
          },
          {
            id: "missing-position",
            from: "entity:app.users",
            to: "view:app.active_users",
            fromField: "id",
            toField: "id",
            cardinality: "1:1",
          },
        ],
      },
      positions: { "entity:app.users": { x: 40, y: 60 } },
      layout: "manual",
    });
    expect(root().querySelectorAll(".edge")).toHaveLength(3);
  });

  it("refreshes theme and ignores empty status messages", async () => {
    const diagram = mount();
    await setData(diagram);
    diagram.setStatus("");
    expect(byId("status").textContent).toBe("");

    await setData(diagram, { fontSize: 24 });
    diagram.refreshTheme();
    expect(root().style.getPropertyValue("--ui-scale")).not.toBe("");
  });

  it("does not render a second markup when one is already present", () => {
    const first = mount();
    const second = mount();
    expect(
      harness.container.querySelectorAll(".yeti-diagram")
    ).toHaveLength(1);
    first.destroy();
    second.destroy();
  });


  it("lays out nodes with ELK when positions are absent", async () => {
    const diagram = mount();
    diagram.setData({
      type: "data",
      data,
      dialect: "postgres",
      positions: {},
      collapsed: [],
      layout: "snowflake",
    });
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(node("entity:app.users").style.left).not.toBe("");
    expect(node("entity:app.users").style.top).not.toBe("");
  });

  it("clamps zoom and handles fit without data", async () => {
    const diagram = mount();
    await setData(diagram);
    for (let index = 0; index < 20; index += 1) click(byId("zoom-in"));
    for (let index = 0; index < 40; index += 1) click(byId("zoom-out"));
    expect(byId("zoom").textContent).toBe("25%");

    await setData(diagram, { data: { ...data, hasSchema: false } });
    click(byId("fit"));
    await setData(diagram, {
      data: { ...data, nodes: [], edges: [], errorCount: 0 },
    });
    click(byId("fit"));
  });

  it("positions the color picker inside the app bounds", async () => {
    const diagram = mount();
    await setData(diagram);
    const users = node("entity:app.users");
    const button = users.querySelector<HTMLElement>(".node-color")!;
    const app = root().querySelector<HTMLElement>(".app")!;
    const picker = byId("colorPicker");
    Object.defineProperty(app, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }),
    });
    Object.defineProperty(button, "getBoundingClientRect", {
      value: () => ({ left: 300, top: 250, right: 320, bottom: 270, width: 20, height: 20 }),
    });
    Object.defineProperty(picker, "offsetWidth", { value: 200 });
    Object.defineProperty(picker, "offsetHeight", { value: 100 });

    click(button);
    expect(picker.style.left).toBe("120px");
    expect(picker.style.top).toBe("144px");
  });

  it("re-renders when scale and layout change", async () => {
    const diagram = mount();
    await setData(diagram);
    await setData(diagram, { fontSize: 24, layout: "manual" });
    expect(root().style.getPropertyValue("--ui-scale")).toBe("2");
    await setData(diagram, { fontSize: 6, layout: "vertical" });
    expect(root().style.getPropertyValue("--ui-scale")).toBe("0.75");
  });

  it("destroys the mounted root", async () => {
    const diagram = mount();
    await setData(diagram);
    diagram.destroy();
    expect(harness.container.querySelector(".yeti-diagram")).toBeNull();
  });
});
