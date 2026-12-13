import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    coverage: {
      include: ["src/**/*.ts"],
      // Pure re-export barrel has no runtime code.
      exclude: ["src/index.ts"],
    },
  },
});
