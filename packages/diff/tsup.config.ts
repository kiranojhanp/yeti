import { defineConfig } from "tsup";
import tsconfig from "./tsconfig.json";

export default defineConfig((options) => ({
  entry: ["src/index.ts", "src/postgres-diff.ts", "src/sqlite-diff.ts"],
  dts: true,
  outDir: "dist",
  format: ["cjs", "esm"],
  clean: true,
  target: tsconfig.compilerOptions.target as "ES2016",
  minify: !options.watch,
}));
