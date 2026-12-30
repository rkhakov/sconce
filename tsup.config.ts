import { copyFile } from "node:fs/promises";
import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: {
      index: "src/index.ts",
      ui: "src/ui/index.ts",
      react: "src/react.tsx",
      vue: "src/vue.ts",
      element: "src/element.ts",
      "svelte/index": "src/svelte/index.ts",
      // Imported by the .svelte files.
      update: "src/update.ts",
      // In chunks of their own. An app or a server that only needs one of them then leaves out the
      // chunk with the chart, whose lists of built-in tools a bundler cannot drop from within.
      timeframe: "src/data/timeframe.ts",
      math: "src/indicators/math.ts",
      parse: "src/state/parse.ts",
    },
    format: "esm",
    target: "es2022",
    dts: true,
    external: ["sconce", /\.svelte$/],
    onSuccess: async () => {
      for (const name of ["Chart.svelte", "Workspace.svelte"])
        await copyFile(`src/svelte/${name}`, `dist/svelte/${name}`);
    },
  },
  {
    entry: { sconce: "src/global.ts" },
    format: "iife",
    globalName: "Sconce",
    target: "es2022",
    minify: true,
  },
]);
