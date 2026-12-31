import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../site", import.meta.url));

let browser: Browser;
let server: ViteDevServer;

beforeAll(async () => {
  server = await createServer({
    root,
    configFile: `${root}/vite.config.ts`,
    server: { port: 0, hmr: false, watch: null },
  });
  await server.listen();
  browser = await chromium.launch({ channel: "chrome" });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

it("The site survives every switch and a pointer over its charts", async () => {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error.stack)));
  await page.goto(server.resolvedUrls!.local[0]!);
  // The first picture, the workspace and one chart of each type.
  await expect.poll(() => page.locator(".svechka-surface").count()).toBe(10);

  for (const choice of await page.locator("fieldset label").all()) await choice.click();
  expect(await page.locator("#workspace").innerText()).toContain("Индикаторы");
  expect(await page.locator("#code").innerText()).toContain("<svechka-chart");

  for (const chart of await page.locator(".svechka-surface").all()) await chart.hover();
  await page.mouse.move(0, 0);
  expect(errors).toEqual([]);
  await page.close();
});
