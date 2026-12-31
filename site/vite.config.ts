import { defineConfig } from "vite";

export default defineConfig({
  // Works at https://rkhakov.github.io/svechka/ and at the root of `vite preview`.
  base: "./",
  // `svechka` is the source in src, as tsconfig.json says.
  resolve: { tsconfigPaths: true },
  // There are no packages to prepare, and the examples keep theirs in the same cache.
  optimizeDeps: { noDiscovery: true },
});
