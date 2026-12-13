// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDiagramHtml } from "../diagram/html";

const mocks = vi.hoisted(() => ({
  setData: vi.fn(),
  setDialect: vi.fn(),
  setBusy: vi.fn(),
  setStatus: vi.fn(),
  postMessage: vi.fn(),
  mountDiagram: vi.fn(() => ({
    setData: mocks.setData,
    setDialect: mocks.setDialect,
    setBusy: mocks.setBusy,
    setStatus: mocks.setStatus,
    refreshTheme: vi.fn(),
    destroy: vi.fn(),
  })),
  startServer: vi.fn(),
}));

vi.mock("@yeti-org/diagram", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@yeti-org/diagram")>();
  return { ...actual, mountDiagram: mocks.mountDiagram };
});

vi.mock("@yeti-org/lsp", () => ({
  startServer: mocks.startServer,
}));

beforeEach(() => {
  mocks.setData.mockClear();
  mocks.setDialect.mockClear();
  mocks.setBusy.mockClear();
  mocks.setStatus.mockClear();
  mocks.postMessage.mockClear();
  mocks.mountDiagram.mockClear();
  mocks.startServer.mockClear();
});

describe("getDiagramHtml", () => {
  it("builds a CSP-protected webview document", () => {
    const html = getDiagramHtml({
      cspSource: "vscode-resource",
      scriptUri: "vscode-resource/diagram.js",
    });

    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("style-src vscode-resource");
    expect(html).toContain("script-src vscode-resource");
    expect(html).toContain('src="vscode-resource/diagram.js"');
    expect(html).toContain('class="yeti-diagram"');
    expect(html).toContain("<style data-yeti-diagram>");
  });
});

describe("webview bootstrap", () => {
  it("mounts the diagram and forwards messages", async () => {
    vi.stubGlobal("acquireVsCodeApi", () => ({
      postMessage: mocks.postMessage,
      getState: vi.fn(),
      setState: vi.fn(),
    }));
    vi.resetModules();
    await import("../diagram/webview");

    expect(mocks.mountDiagram).toHaveBeenCalledWith({
      container: document.body,
      host: "vscode",
      postMessage: expect.any(Function),
    });
    expect(mocks.postMessage).toHaveBeenCalledWith({ type: "ready" });

    const mountOptions = (mocks.mountDiagram.mock.calls as any)[0][0];
    mountOptions.postMessage({ type: "generate" });
    expect(mocks.postMessage).toHaveBeenCalledWith({ type: "generate" });

    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { type: "data", data: {}, dialect: "sqlite" },
      })
    );
    expect(mocks.setData).toHaveBeenCalledWith(
      expect.objectContaining({ type: "data" })
    );

    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { type: "dialect", dialect: "mysql" },
      })
    );
    expect(mocks.setDialect).toHaveBeenCalledWith("mysql");

    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { type: "busy", value: 1 },
      })
    );
    expect(mocks.setBusy).toHaveBeenCalledWith(true);

    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { type: "status", message: "Done" },
      })
    );
    expect(mocks.setStatus).toHaveBeenCalledWith("Done");

    window.dispatchEvent(
      new window.MessageEvent("message", {
        data: { type: "status" },
      })
    );
    expect(mocks.setStatus).toHaveBeenCalledWith("");

    window.dispatchEvent(
      new window.MessageEvent("message", { data: { type: 42 } })
    );
    window.dispatchEvent(new window.MessageEvent("message", { data: null }));
    expect(mocks.setData).toHaveBeenCalledTimes(1);
  });
});

describe("language server entry", () => {
  it("starts the server", async () => {
    vi.resetModules();
    await import("../server");
    expect(mocks.startServer).toHaveBeenCalledTimes(1);
  });
});
