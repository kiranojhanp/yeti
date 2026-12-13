import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    coverage: {
      include: ["src/**/*.ts"],
      // Pure re-export barrel and type-only declarations have no runtime code.
      exclude: ["src/index.ts", "src/types.ts"],
    },
  },
});
