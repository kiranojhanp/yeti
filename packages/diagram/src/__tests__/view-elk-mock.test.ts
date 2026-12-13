// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountDiagram } from "../view";

const responses = vi.hoisted(() => [] as unknown[]);

vi.mock("elkjs/lib/elk.bundled.js", () => ({
  default: class {
    async layout() {
      return responses.shift();
    }
  },
}));

const data = {
  hasSchema: true,
  fileName: "schema.yeti",
  filePath: "/tmp/schema.yeti",
  errorCount: 0,
  nodes: [
    {
      id: "entity:app.users",
      kind: "entity" as const,
      namespace: "app",
      name: "users",
      fields: [],
    },
  ],
  edges: [],
};

beforeEach(() => {
  document.body.innerHTML = "";
  responses.length = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    }
  );
});

function mount() {
  const container = document.createElement("div");
  document.body.append(container);
  return { container, diagram: mountDiagram({ container }) };
}

async function layout(diagram: ReturnType<typeof mount>["diagram"]) {
  diagram.setData({
    type: "data",
    data,
    dialect: "postgres",
    positions: {},
    collapsed: [],
    layout: "snowflake",
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
}

describe("ELK result fallbacks", () => {
  it("handles missing children", async () => {
    responses.push({});
    const harness = mount();
    await layout(harness.diagram);
    expect(
      harness.container.querySelector<HTMLElement>(".node")!.style.left
    ).toBe("0px");
  });

  it("defaults missing child coordinates", async () => {
    responses.push({ children: [{ id: "entity:app.users" }] });
    const harness = mount();
    await layout(harness.diagram);
    expect(
      harness.container.querySelector<HTMLElement>(".node")!.style.left
    ).toBe("28px");
    expect(
      harness.container.querySelector<HTMLElement>(".node")!.style.top
    ).toBe("28px");
  });
});
