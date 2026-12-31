import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { build, defineConfig, type Plugin, type Rolldown } from "vite";

const source = (path: string) => fileURLToPath(new URL(`../src/${path}`, import.meta.url));

/** Serves what `pnpm build` writes to dist/svechka.global.js, built from the current source. */
const globalScript: Plugin = {
  name: "svechka-global",
  configureServer({ middlewares }) {
    middlewares.use("/dist/svechka.global.js", async (_request, response) => {
      const [bundle] = (await build({
        configFile: false,
        logLevel: "warn",
        build: {
          write: false,
          lib: { entry: source("global.ts"), formats: ["iife"], name: "Svechka" },
        },
      })) as Rolldown.RolldownOutput[];
      response.setHeader("content-type", "text/javascript");
      response.end(bundle!.output[0].code);
    });
  },
};

export default defineConfig({
  plugins: [react(), vue(), svelte(), globalScript],
  resolve: {
    alias: [
      { find: /^svechka$/, replacement: source("index.ts") },
      { find: "svechka/ui", replacement: source("ui/index.ts") },
      { find: "svechka/react", replacement: source("react.tsx") },
      { find: "svechka/vue", replacement: source("vue.ts") },
      { find: "svechka/svelte", replacement: source("svelte/index.ts") },
      { find: "svechka/element", replacement: source("element.ts") },
    ],
  },
  server: { port: 5199 },
});
