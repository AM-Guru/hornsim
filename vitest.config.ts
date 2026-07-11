import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
    exclude: ["tests/e2e/**", "node_modules/**", "dist/**"],
    globals: true,
    // Workstation UI tests re-solve the acoustic model on every interaction;
    // under parallel worker load they can brush past the 5 s default.
    testTimeout: 15000
  }
});
