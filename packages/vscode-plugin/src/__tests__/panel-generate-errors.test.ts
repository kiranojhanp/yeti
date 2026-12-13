import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeDocument, resetVscodeMock, state, Uri } from "./helpers/vscode";
import { DiagramPanel } from "../diagram/panel";

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

const generate = vi.hoisted(() => vi.fn());

vi.mock("../generate-action", () => ({
  generateForDocument: generate,
}));

function context() {
  const values = new Map<string, unknown>();
  return {
    extensionUri: Uri.file("/extension"),
    subscriptions: [],
    workspaceState: {
      get: (key: string) => values.get(key),
      update: vi.fn(async (key: string, value: unknown) => {
        values.set(key, value);
      }),
    },
  } as any;
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

beforeEach(() => {
  resetVscodeMock();
  generate.mockReset();
});

describe("DiagramPanel generation failures", () => {
  it("reports Error failures and clears the busy state", async () => {
    const document = makeDocument("", {
      uri: Uri.from({ scheme: "untitled", path: "/schema.yeti" }),
      fileName: "schema.yeti",
    });
    state.textDocuments.push(document);
    state.activeTextEditor = { document };
    generate.mockRejectedValueOnce(new Error("generator failed"));

    const panel = new DiagramPanel(context(), { onDialectChanged: vi.fn() });
    panel.open();
    const webview: any = state.webviewPanels[0];
    webview.send({ type: "generate" });
    await flush();

    expect(webview.webview.postMessage).toHaveBeenCalledWith({
      type: "status",
      message: "generator failed",
    });
    expect(webview.webview.postMessage).toHaveBeenCalledWith({
      type: "busy",
      value: false,
    });
  });

  it("ignores a second generate while busy", async () => {
    const document = makeDocument("", {
      uri: Uri.from({ scheme: "untitled", path: "/schema.yeti" }),
      fileName: "schema.yeti",
    });
    state.textDocuments.push(document);
    state.activeTextEditor = { document };
    let finish: (value: unknown) => void = () => {};
    generate.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    const panel = new DiagramPanel(context(), { onDialectChanged: vi.fn() });
    panel.open();
    const webview: any = state.webviewPanels[0];
    webview.send({ type: "generate" });
    await flush();
    webview.send({ type: "generate" });
    await flush();
    expect(generate).toHaveBeenCalledTimes(1);

    finish({ ok: true, errorCount: 0, message: "done" });
    await flush();
  });

  it("stringifies non-Error failures", async () => {
    const document = makeDocument("", {
      uri: Uri.from({ scheme: "untitled", path: "/schema.yeti" }),
      fileName: "schema.yeti",
    });
    state.textDocuments.push(document);
    state.activeTextEditor = { document };
    generate.mockRejectedValueOnce("string failure");

    const panel = new DiagramPanel(context(), { onDialectChanged: vi.fn() });
    panel.open();
    const webview: any = state.webviewPanels[0];
    webview.send({ type: "generate" });
    await flush();

    expect(webview.webview.postMessage).toHaveBeenCalledWith({
      type: "status",
      message: "string failure",
    });
  });
});
