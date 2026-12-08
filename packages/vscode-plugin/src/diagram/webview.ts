import {
  mountDiagram,
  type Dialect,
  type DiagramDataMessage,
} from "@yeti-org/diagram";

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const vscode = acquireVsCodeApi();

const diagram = mountDiagram({
  container: document.body,
  postMessage: (message) => vscode.postMessage(message),
});

window.addEventListener("message", (event: MessageEvent) => {
  const message = event.data as { type?: string } & Record<string, unknown>;
  if (!message || typeof message.type !== "string") return;

  switch (message.type) {
    case "data":
      diagram.setData(message as unknown as DiagramDataMessage);
      break;
    case "dialect":
      diagram.setDialect(message.dialect as Dialect);
      break;
    case "busy":
      diagram.setBusy(Boolean(message.value));
      break;
    case "status":
      diagram.setStatus(String(message.message ?? ""));
      break;
  }
});

vscode.postMessage({ type: "ready" });
