// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountDiagram } from "../view";

vi.mock("elkjs/lib/elk.bundled.js", () => ({
  default: class {
    async layout() {
      throw new Error("elk failed");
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
      fields: [
        {
          name: "id",
          type: "serial",
          kind: "scalar" as const,
          pk: true,
          fk: false,
          unique: false,
        },
      ],
    },
  ],
  edges: [],
};

beforeEach(() => {
  document.body.innerHTML = "";
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    }
  );
});

describe("ELK failure", () => {
  it("falls back to manual positions and flashes a status", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const diagram = mountDiagram({ container });

    diagram.setData({
      type: "data",
      data,
      dialect: "postgres",
      positions: {},
      collapsed: [],
      layout: "snowflake",
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(
      container.querySelector<HTMLElement>(".node")!.style.left
    ).not.toBe("");
    expect(container.querySelector("#yeti-status")!.textContent).toContain(
      "Layout failed"
    );
  });
});
