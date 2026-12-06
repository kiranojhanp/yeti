import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/extension.ts"],
  outDir: "dist",
  format: ["cjs"],
  platform: "node",
  target: "node20",
  external: ["vscode"],
  noExternal: [
    "@yeti/parse",
    "@yeti/generator",
    "@yeti/pg-generator",
    "@yeti/validate",
  ],
  sourcemap: true,
  clean: true,
  minify: true,
  splitting: false,
});
