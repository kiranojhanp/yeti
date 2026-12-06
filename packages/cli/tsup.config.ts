import { defineConfig } from "tsup";
import tsconfig from "./tsconfig.json";

export default defineConfig((options) => ({
  entry: ["src/index.ts"],
  dts: false,
  outDir: "dist",
  format: ["esm"],
  clean: true,
  target: tsconfig.compilerOptions.target as "ES2016",
  banner: {
    js: "#!/usr/bin/env node",
  },
  minify: !options.watch,
}));
