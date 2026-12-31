import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { chromium, type Browser, type Page } from "playwright-core";
import { build, type Rolldown } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** These tests use the built package the way an app does: `svechka/react` comes from `dist`. */
const run = promisify(execFile);
const root = fileURLToPath(new URL("../..", import.meta.url));
const pages = fileURLToPath(new URL("./wrappers", import.meta.url));

const STYLE = `<style>
  body { margin: 0; font: 14px system-ui; }
  .chart { height: 280px; }
  .workspace { height: 400px; }
</style>`;
const APP = `<div id="app"></div>`;
const ELEMENT = `<svechka-chart symbol="BTCUSDT" timeframe="1h" theme="light"></svechka-chart>`;
const BODIES: Record<string, string> = {
  react: `${APP}<script type="module" src="/react.js"></script>`,
  vue: `${APP}<script type="module" src="/vue.js"></script>`,
  svelte: `${APP}<script type="module" src="/svelte.js"></script>`,
  element: `${ELEMENT}<script type="module" src="/element.js"></script>`,
  global: `${ELEMENT}
    <script>
      const bar = { time: 0, open: 1, high: 2, low: 1, close: 2 };
      document.querySelector("svechka-chart").data = [bar];
    </script>
    <script src="/svechka.global.js"></script>`,
};

const bundle = async (...names: string[]) => {
  const { output } = (await build({
    configFile: false,
    root: pages,
    logLevel: "warn",
    plugins: [react(), vue(), svelte()],
    build: {
      write: false,
      rolldownOptions: {
        input: names.map((name) => `${pages}/${name}`),
        output: { entryFileNames: "[name].js" },
      },
    },
  })) as Rolldown.RolldownOutput;
  return output;
};

let browser: Browser;
let server: Server;

beforeAll(async () => {
  // The types take seconds to build and are not used here.
  await run("pnpm", ["exec", "tsup", "--no-dts"], { cwd: root });
  const output = await bundle("react.tsx", "vue.ts", "svelte.ts", "element.ts");
  const files = new Map(
    output.map((file) => [`/${file.fileName}`, file.type === "chunk" ? file.code : file.source]),
  );
  files.set("/svechka.global.js", await readFile(`${root}/dist/svechka.global.js`));
  server = createServer(({ url = "" }, response) => {
    const file = files.get(url);
    response.setHeader("content-type", file ? "text/javascript" : "text/html");
    response.end(file ?? `<!doctype html><meta charset="utf-8">${STYLE}${BODIES[url.slice(1)]}`);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  browser = await chromium.launch({ channel: "chrome" });
});

afterAll(async () => {
  await browser?.close();
  server?.close();
});

/** Opens a page of the fixture folder. Anything it reports as an error fails the test. */
const open = async (name: string): Promise<{ page: Page; errors: string[] }> => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error.stack)));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) errors.push(message.text());
  });
  const { port } = server.address() as AddressInfo;
  await page.goto(`http://localhost:${port}/${name}`);
  return { page, errors };
};

const loaded = (page: Page, symbol: string) =>
  page.waitForFunction(
    (wanted) =>
      [window.chart, ...(window.workspace?.layout.charts ?? [])].every(
        (chart) => chart?.symbol === wanted && chart.status.kind === "ready" && chart.bars.length,
      ),
    symbol,
  );

describe.each(["react", "vue", "svelte", "element"])("The %s package", (name) => {
  it("shows a chart that follows its options and keeps the user's changes", async () => {
    const { page, errors } = await open(name);
    await loaded(page, "BTCUSDT");
    await page.evaluate(() => {
      window.chart!.setMarket({ timeframe: "4h" });
      window.change({ symbol: "ETHUSDT", theme: "dark" });
    });
    await loaded(page, "ETHUSDT");
    const seen = await page.evaluate(() => {
      const chart = window.chart!;
      const image = chart.screenshot();
      const { data } = image.getContext("2d")!.getImageData(0, 0, image.width, image.height);
      return {
        timeframe: chart.timeframe,
        background: chart.theme.background,
        indicators: chart.indicators.list.map(({ type }) => type),
        colors: new Set(new Uint32Array(data.buffer)).size,
      };
    });
    expect(seen).toMatchObject({
      timeframe: "4h",
      background: "rgb(19, 19, 22)",
      indicators: ["typicalPrice"],
    });
    // A blank canvas has one color.
    expect(seen.colors).toBeGreaterThan(20);
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("<svechka-chart>", () => {
  it("looks the same after it was moved to the document of another window", async () => {
    const { page, errors } = await open("element");
    await loaded(page, "BTCUSDT");
    const seen = await page.evaluate(async () => {
      const element = document.querySelector("svechka-chart")!;
      const look = () => {
        const chart = element.workspace!.layout.active.element;
        const { height, backgroundColor, position } = getComputedStyle(chart);
        return { height, backgroundColor, position };
      };
      const before = look();
      const frame = document.createElement("iframe");
      frame.width = String(element.clientWidth);
      document.body.append(frame);
      frame.contentDocument!.body.style.margin = "0";
      frame.contentDocument!.body.append(element);
      const after = look();
      return { before, after };
    });
    expect(seen.after).toEqual(seen.before);
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("The script for plain pages", () => {
  it("defines the element and offers everything as Svechka", async () => {
    const { page, errors } = await open("global");
    const names = await page.evaluate(() => {
      const { Svechka } = window as unknown as { Svechka: Record<string, unknown> };
      return ["Chart", "Workspace", "ru", "registerIndicator"].filter((name) => !Svechka[name]);
    });
    expect(names).toEqual([]);
    const chart = await page.evaluate(() => {
      const { symbol, bars } = document.querySelector("svechka-chart")!.workspace!.layout.active;
      return { symbol, bars: bars.length };
    });
    // The page set the bars before the script had defined the element.
    expect(chart).toEqual({ symbol: "BTCUSDT", bars: 1 });
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("An app that only shows a chart", () => {
  it("does not carry the toolbars", async () => {
    const code = (names: string[]) =>
      bundle(...names).then((output) =>
        output.map((file) => (file.type === "chunk" ? file.code : "")).join(),
      );
    expect(await code(["react.tsx"])).toContain("svechka-top-bar");
    expect(await code(["chart-only.ts"])).not.toContain("svechka-top-bar");
  });
});

describe("An app that only works with bars and saved states", () => {
  it("does not carry the chart", async () => {
    const [file] = await bundle("data-only.ts");
    expect(file!.type === "chunk" && file.code.length).toBeLessThan(10_000);
  });
});

describe("On a server", () => {
  it.each(["svechka", "svechka/ui", "svechka/react", "svechka/vue", "svechka/element"])(
    "%s can be imported",
    async (name) => {
      const script = `import(${JSON.stringify(name)}).then((all) => console.log(Object.keys(all).length))`;
      const { stdout } = await run(process.execPath, ["-e", script], { cwd: root });
      expect(Number(stdout)).toBeGreaterThan(0);
    },
  );

  it("svechka/global can be imported and defines Svechka", async () => {
    const script = `import("svechka/global").then(() => console.log(typeof Svechka.Chart))`;
    const { stdout } = await run(process.execPath, ["-e", script], { cwd: root });
    expect(stdout.trim()).toBe("function");
  });

  it("the React components are marked as client code for the Next.js App Router", async () => {
    expect(await readFile(`${root}/dist/react.js`, "utf8")).toMatch(/^"use client";/);
  });
});
