import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Tests in Local Demo Mode start an in-process Postgres (PGlite) on first query.
    testTimeout: 20_000,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts", "src/features/**/*.ts", "src/app/api/**/*.ts"],
      exclude: ["src/**/__tests__/**", "src/lib/db/seed*.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "json-summary", "html"],
      // Floors sit just under the Dec 2026 baseline (47.6% lines, 47.8% statements,
      // 56.6% functions, 39.6% branches). Raise them when coverage goes up.
      thresholds: { lines: 47, statements: 47, functions: 56, branches: 39 },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // Tests run server modules directly, outside React's server bundle.
      "server-only": path.resolve(__dirname, "node_modules/server-only/empty.js"),
    },
  },
});
