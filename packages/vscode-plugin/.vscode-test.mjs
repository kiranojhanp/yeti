import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@vscode/test-cli";

export default defineConfig({
  files: "test/integration/**/*.test.js",
  version: "stable",
  workspaceFolder: "./test/fixtures",
  // Keep the user-data path short: Electron's IPC socket has a 103-char limit.
  launchArgs: [`--user-data-dir=${join(tmpdir(), "yeti-vscode-test")}`],
  mocha: {
    timeout: 30000,
  },
});
