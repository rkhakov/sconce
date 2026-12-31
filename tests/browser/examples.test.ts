import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoFeed } from "../../examples/shared/demo-feed";

/** The pages that `pnpm dev` serves, opened the way it serves them. */
const root = fileURLToPath(new URL("../../examples", import.meta.url));
const pages = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "shared")
  .map((entry) => entry.name);

let browser: Browser;
let server: ViteDevServer;

beforeAll(async () => {
  server = await createServer({
    root,
    configFile: `${root}/vite.config.ts`,
    // An edit while the tests run must not reload the page.
    server: { port: 0, hmr: false, watch: null },
  });
  await server.listen();
  browser = await chromium.launch({ channel: "chrome" });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

describe("The examples", () => {
  it("are all linked from the first page", () => {
    const links = readFileSync(`${root}/index.html`, "utf8").matchAll(/href="\.\/([\w-]+)\/"/g);
    expect([...links].map(([, name]) => name).sort()).toEqual(pages.sort());
  });

  it.each(pages)("%s paints its charts and reports no error", async (name) => {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error.stack)));
    page.on("console", (message) => {
      const favicon = message.location().url.endsWith("/favicon.ico");
      if (["error", "warning"].includes(message.type()) && !favicon) errors.push(message.text());
    });
    await page.goto(`${server.resolvedUrls!.local[0]}${name}/`);
    const colorsOfEachChart = () =>
      page.locator(".svechka-surface > canvas:first-child").evaluateAll((canvases) =>
        (canvases as HTMLCanvasElement[]).map((canvas) => {
          if (!canvas.width || !canvas.height) return 0;
          // A copy, because Chrome warns about canvases that are read more than once.
          const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d")!;
          copy.drawImage(canvas, 0, 0);
          const { data } = copy.getImageData(0, 0, canvas.width, canvas.height);
          return new Set(new Uint32Array(data.buffer)).size;
        }),
      );
    // An empty chart has the color of its background and nothing else.
    await expect
      .poll(async () => Math.min(...(await colorsOfEachChart()), Infinity), { timeout: 10_000 })
      .toSatisfy((fewest: number) => fewest > 20 && fewest < Infinity);
    expect(errors).toEqual([]);
    await page.close();
  });
});

it("The symbol search of the examples lists symbols that begin with the text first", async () => {
  // "eth" is also in the name of "Bitcoin / Tether".
  const found = await demoFeed.searchSymbols!("eth");
  expect(found.map(({ symbol }) => symbol)).toEqual(["ETHUSDT", "BTCUSDT", "SOLUSDT"]);
});
