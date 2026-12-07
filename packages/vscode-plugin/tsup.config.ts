import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/extension.ts", "src/server.ts"],
  outDir: "dist",
  format: ["cjs"],
  platform: "node",
  target: "node20",
  external: ["vscode"],
  noExternal: [
    /^@yeti-org\//,
    "vscode-languageclient",
    "vscode-languageserver",
    "vscode-languageserver-protocol",
    "vscode-languageserver-textdocument",
    "vscode-jsonrpc",
  ],
  sourcemap: true,
  clean: true,
  minify: true,
  splitting: false,
});
