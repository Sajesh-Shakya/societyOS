import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  test: { include: ["src/**/*.test.ts"], env: { MOCK_AI: "1" } },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // `server-only` throws outside a React Server build; tests run server modules directly.
      "server-only": path.resolve(__dirname, "src/server/server-only-stub.ts"),
    },
  },
});
