import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "tsup";

// TypeScript writes no declarations for sources whose path contains `node_modules`, and a package
// manager may build a git dependency in such a place. This link gives them a path without it.
const temporary = mkdtempSync(join(tmpdir(), "svechka-"));
const root = join(temporary, "svechka");
symlinkSync(process.cwd(), root, "junction");
process.on("exit", () => rmSync(temporary, { recursive: true }));

export default defineConfig([
  {
    entry: {
      index: `${root}/src/index.ts`,
      ui: `${root}/src/ui/index.ts`,
      react: `${root}/src/react.tsx`,
      vue: `${root}/src/vue.ts`,
      element: `${root}/src/element.ts`,
      "svelte/index": `${root}/src/svelte/index.ts`,
      // Imported by the .svelte files.
      update: `${root}/src/update.ts`,
      // In chunks of their own. An app or a server that only needs one of them then leaves out the
      // chunk with the chart, whose lists of built-in tools a bundler cannot drop from within.
      timeframe: `${root}/src/data/timeframe.ts`,
      math: `${root}/src/indicators/math.ts`,
      parse: `${root}/src/state/parse.ts`,
    },
    format: "esm",
    target: "es2022",
    dts: true,
    external: ["svechka", /\.svelte$/],
    onSuccess: async () => {
      for (const name of ["Chart.svelte", "Workspace.svelte"])
        await copyFile(`src/svelte/${name}`, `dist/svelte/${name}`);
    },
  },
  {
    entry: { svechka: "src/global.ts" },
    format: "iife",
    globalName: "Svechka",
    // An `import` gets a module, where that name stays local.
    footer: { js: "globalThis.Svechka = Svechka;" },
    target: "es2022",
    minify: true,
  },
]);
