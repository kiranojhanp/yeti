import { defineConfig } from "@vscode/test-cli";

export default defineConfig({
  files: "test/integration/**/*.test.js",
  version: "stable",
  workspaceFolder: "./test/fixtures",
  mocha: {
    timeout: 30000,
  },
});
