import path from "node:path";
import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": path.join(__dirname, "src"), "server-only": path.join(__dirname, "tests/helpers/empty.ts") } },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 20000, hookTimeout: 30000 },
});
