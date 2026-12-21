import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts", "src/features/**/*.ts", "src/app/api/**/*.ts"],
      exclude: ["src/**/__tests__/**", "src/lib/db/seed*.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "json-summary", "html"],
      // Floor just under the Dec 2026 baseline (47% lines): coverage may only go up.
      thresholds: { lines: 45, statements: 45, functions: 54, branches: 37 },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
