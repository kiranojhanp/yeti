import { describe, expect, it } from "vitest";
import { dispatchDiagramMessage } from "../diagram/webview-messages";

function fakeDiagram() {
  const calls: string[] = [];
  return {
    calls,
    setData: () => calls.push("data"),
    setDialect: () => calls.push("dialect"),
    setBusy: () => calls.push("busy"),
    setStatus: () => calls.push("status"),
    compare: () => calls.push("compare"),
    reset: () => calls.push("reset"),
  };
}

describe("dispatchDiagramMessage", () => {
  it("resets the diagram for the extension reset signal", () => {
    const diagram = fakeDiagram();
    dispatchDiagramMessage({ type: "reset" }, diagram);
    expect(diagram.calls).toEqual(["reset"]);
  });

  it("opens compare for the extension compare signal", () => {
    const diagram = fakeDiagram();
    dispatchDiagramMessage({ type: "compare" }, diagram);
    expect(diagram.calls).toEqual(["compare"]);
  });

  it("ignores malformed messages", () => {
    const diagram = fakeDiagram();
    dispatchDiagramMessage(null, diagram);
    dispatchDiagramMessage({ type: 42 }, diagram);
    expect(diagram.calls).toEqual([]);
  });
});
