import { mountDiagram } from "@yeti-org/diagram";
import { dispatchDiagramMessage } from "./webview-messages";

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const vscode = acquireVsCodeApi();

const diagram = mountDiagram({
  container: document.body,
  host: "vscode",
  postMessage: (message) => vscode.postMessage(message),
});

window.addEventListener("message", (event: MessageEvent) => {
  dispatchDiagramMessage(event.data, diagram);
});

vscode.postMessage({ type: "ready" });
