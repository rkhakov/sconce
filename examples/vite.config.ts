import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { build, defineConfig, type Plugin, type Rolldown } from "vite";

const source = (path: string) => fileURLToPath(new URL(`../src/${path}`, import.meta.url));

/** Serves what `pnpm build` writes to dist/sconce.global.js, built from the current source. */
const globalScript: Plugin = {
  name: "sconce-global",
  configureServer({ middlewares }) {
    middlewares.use("/dist/sconce.global.js", async (_request, response) => {
      const [bundle] = (await build({
        configFile: false,
        logLevel: "warn",
        build: {
          write: false,
          lib: { entry: source("global.ts"), formats: ["iife"], name: "Sconce" },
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
      { find: /^sconce$/, replacement: source("index.ts") },
      { find: "sconce/ui", replacement: source("ui/index.ts") },
      { find: "sconce/react", replacement: source("react.tsx") },
      { find: "sconce/vue", replacement: source("vue.ts") },
      { find: "sconce/svelte", replacement: source("svelte/index.ts") },
      { find: "sconce/element", replacement: source("element.ts") },
    ],
  },
  server: { port: 5199 },
});
