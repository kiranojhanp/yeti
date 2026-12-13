import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    coverage: {
      include: ["src/**/*.ts"],
      // Pure re-export/type-only entry point; it has no runtime logic.
      exclude: ["src/index.ts"],
    },
  },
});
