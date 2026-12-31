import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const source = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  resolve: { alias: [{ find: /^svechka$/, replacement: source("index.ts") }] },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/*.test.{ts,tsx}"] },
      },
      {
        // Drives an installed Chrome through playwright-core.
        extends: true,
        test: {
          name: "browser",
          include: ["tests/browser/*.test.ts"],
          testTimeout: 30_000,
          // On a busy Mac Chrome needs more than 10 seconds to quit.
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
