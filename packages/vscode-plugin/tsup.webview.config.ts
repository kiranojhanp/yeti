import { defineConfig } from "tsup";

export default defineConfig({
  entry: { diagram: "src/diagram/webview.ts" },
  outDir: "dist",
  format: ["esm"],
  platform: "browser",
  target: "es2020",
  bundle: true,
  noExternal: ["@dagrejs/dagre", "elkjs"],
  outExtension: () => ({ js: ".js" }),
  minify: true,
  sourcemap: false,
  clean: false,
  splitting: true,
});
