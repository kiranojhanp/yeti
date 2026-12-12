import type {
  Dialect,
  DiagramDataMessage,
  DiagramInstance,
} from "@yeti-org/diagram";

type DiagramCommands = Pick<
  DiagramInstance,
  "setData" | "setDialect" | "setBusy" | "setStatus" | "compare" | "reset"
>;

/** Route a message from the extension host to the mounted diagram. */
export function dispatchDiagramMessage(
  message: unknown,
  diagram: DiagramCommands
): void {
  if (!message || typeof message !== "object") return;

  const data = message as Record<string, unknown>;
  if (typeof data.type !== "string") return;

  switch (data.type) {
    case "data":
      diagram.setData(data as unknown as DiagramDataMessage);
      break;
    case "dialect":
      diagram.setDialect(data.dialect as Dialect);
      break;
    case "busy":
      diagram.setBusy(Boolean(data.value));
      break;
    case "status":
      diagram.setStatus(String(data.message ?? ""));
      break;
    case "compare":
      diagram.compare();
      break;
    case "reset":
      diagram.reset();
      break;
  }
}
