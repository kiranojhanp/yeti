import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      // Only the app's runtime logic modules. Presentational shadcn UI
      // primitives and Next.js routes are exercised by the smoke test but are
      // not part of the coverage target.
      include: [
        "src/lib/highlight.ts",
        "src/lib/utils.ts",
        "src/hooks/use-active-section.ts",
        "src/hooks/use-toast.ts",
        "src/hooks/use-media-query.ts",
        "src/components/playground/compile.ts",
        "src/components/playground/examples.ts",
        "src/components/playground/sample.ts",
        "src/content/**/*.ts",
      ],
      excludeAfterRemap: true,
    },
  },
});
