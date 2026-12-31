import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { build, type Rolldown } from "vite";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import type {} from "./page";

const HTML = `<!doctype html><meta charset="utf-8">
<style>html, body { margin: 0; height: 100% } #c { width: 1000px; height: 600px }</style>
<div id="c"></div><script type="module" src="/page.js"></script>`;

/**
 * Starts Chrome for a test file and returns the function that opens a page. The page has the
 * library and the tools of `page.ts` on `window`. An error nobody caught fails the test.
 */
export const useBrowser = () => {
  let browser: Browser;
  let server: Server;
  let errors: string[] = [];

  beforeAll(async () => {
    const [bundle] = (await build({
      configFile: false,
      logLevel: "warn",
      build: {
        write: false,
        minify: false,
        lib: { entry: fileURLToPath(new URL("./page.ts", import.meta.url)), formats: ["es"] },
      },
      resolve: {
        alias: { svechka: fileURLToPath(new URL("../../src/index.ts", import.meta.url)) },
      },
    })) as Rolldown.RolldownOutput[];
    server = createServer(({ url }, response) => {
      const script = url === "/page.js";
      response.setHeader("content-type", script ? "text/javascript" : "text/html");
      response.end(script ? bundle!.output[0].code : HTML);
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    browser = await chromium.launch({ channel: "chrome" });
  }, 60_000);

  afterEach(async () => {
    const found = errors;
    errors = [];
    await Promise.all(browser.contexts().map((context) => context.close()));
    expect(found).toEqual([]);
  });

  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  return async (options: BrowserContextOptions = {}): Promise<Page> => {
    const page = await browser.newPage({ viewport: { width: 1000, height: 600 }, ...options });
    page.on("pageerror", (error) => errors.push(String(error.stack)));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("favicon"))
        errors.push(message.text());
    });
    await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
    await page.waitForFunction(() => "svechka" in window);
    return page;
  };
};

/** Presses at the first point, moves through the others and lets go at the last one. */
export const drag = async (page: Page, ...points: (readonly number[])[]): Promise<void> => {
  const [first, ...rest] = points as [number, number][];
  await page.mouse.move(...first!);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(...point, { steps: 4 });
  await page.mouse.up();
};

export const click = (page: Page, at: readonly number[]): Promise<void> =>
  page.mouse.click(at[0]!, at[1]!);
