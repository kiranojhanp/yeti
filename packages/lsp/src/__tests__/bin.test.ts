import { afterEach, describe, expect, it, vi } from "vitest";
import { startServer } from "../server";

vi.mock("../server", () => ({ startServer: vi.fn() }));

describe("lsp bin", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("starts the server and logs uncaught failures", async () => {
    const listeners = new Map<string, (value: unknown) => void>();
    vi.spyOn(process, "on").mockImplementation(((
      event: string,
      listener: (value: unknown) => void
    ) => {
      listeners.set(event, listener);
      return process;
    }) as typeof process.on);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    await import("../bin");

    expect(startServer).toHaveBeenCalledTimes(1);
    listeners.get("uncaughtException")!(new Error("boom"));
    listeners.get("unhandledRejection")!("reason");
    expect(consoleError).toHaveBeenCalledWith(
      "[yeti] uncaught exception",
      expect.any(Error)
    );
    expect(consoleError).toHaveBeenCalledWith(
      "[yeti] unhandled rejection",
      "reason"
    );
  });
});
