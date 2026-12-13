import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    coverage: {
      // Measure every source file, including files no test imports.
      include: ["src/**/*.ts"],
      // src/index.ts is a pure re-export barrel and src/types.ts contains only
      // type declarations. Neither has executable statements, but the v8
      // reporter lists such files as 0/0.
      exclude: ["**/src/index.ts", "**/src/types.ts"],
      excludeAfterRemap: true,
    },
  },
});
