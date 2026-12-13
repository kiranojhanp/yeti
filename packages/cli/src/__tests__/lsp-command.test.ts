import { describe, expect, it, vi } from "vitest";
import { startServer } from "@yeti-org/lsp";
import { runLsp } from "../commands/lsp";

vi.mock("@yeti-org/lsp", () => ({ startServer: vi.fn() }));

describe("runLsp", () => {
  it("starts the language server", () => {
    runLsp();
    expect(startServer).toHaveBeenCalledTimes(1);
  });
});
