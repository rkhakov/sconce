import type { Page } from "playwright-core";
import { describe, expect, it } from "vitest";
import type { SyncOptions } from "../../src/index";
import { drag, useBrowser } from "./setup";

const open = useBrowser();

/** Four hourly charts, 500 by 300 pixels each. The last one shows 5 minutes. */
const mount = async (sync: Partial<SyncOptions> = {}): Promise<Page> => {
  const page = await open();
  await page.evaluate((given) => {
    window.layout = new window.svechka.ChartLayout(document.getElementById("c")!, {
      layout: "4",
      sync: given,
      chart: { data: window.makeBars(2000), symbol: "A", timeframe: "1h", theme: "light" },
      charts: [{}, {}, {}, { timeframe: "5m", data: window.makeBars(24_000, undefined, 300_000) }],
    });
  }, sync);
  return page;
};
const frame = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
const ranges = (page: Page) =>
  page.evaluate(() => window.layout.charts.map((chart) => chart.getVisibleRange()!));

describe("a layout", () => {
  it("gives a maximized chart all the room and the others their old view afterwards", async () => {
    const page = await mount();
    const widths = () =>
      page.evaluate(() => window.layout.charts.map(({ element }) => element.clientWidth));
    await drag(page, [700, 100], [900, 100]);
    const before = await ranges(page);
    await page.evaluate(() => window.layout.maximize(1));
    await frame(page);
    expect(await widths()).toEqual([0, 1000, 0, 0]);
    await page.evaluate(() => window.layout.maximize(null));
    await frame(page);
    for (const width of await widths()) expect(width).toBeGreaterThan(490);
    expect(await ranges(page)).toEqual(before);
  });

  it("moves synchronized charts with the one that is dragged, whichever it is", async () => {
    const page = await mount({ time: true });
    await page.evaluate(() => {
      for (const chart of window.layout.charts) chart.on("rangeChange", () => window.log.push(1));
    });
    await drag(page, [100, 100], [350, 100]);
    let [a, b, c, d] = await ranges(page);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(Math.abs(d!.to - a!.to)).toBeLessThan(3_600_000);
    await drag(page, [600, 100], [800, 100]);
    const moved = await ranges(page);
    expect(moved[1]!.from).toBeLessThan(b!.from);
    expect(moved[0]).toEqual(moved[1]);
    // Nothing keeps bouncing between them once the pointer rests.
    await frame(page);
    await page.evaluate(() => (window.log.length = 0));
    await frame(page);
    await frame(page);
    expect(await page.evaluate(() => window.log)).toEqual([]);
  });

  it("shows one crosshair on all synchronized charts and takes it away everywhere", async () => {
    const page = await mount({ crosshair: true });
    await page.evaluate(() => {
      window.layout.charts.forEach((chart, i) =>
        chart.on("crosshair", (event) => (window.log[i] = event?.time ?? null)),
      );
    });
    await page.mouse.move(200, 100);
    const times = await page.evaluate(() => window.log);
    expect(times[0]).not.toBeNull();
    expect(times).toEqual([times[0], times[0], times[0], times[0]]);
    await page.mouse.move(1100, 100);
    await page.mouse.move(200, 599);
    await page.evaluate(() => (document.getElementById("c")!.style.pointerEvents = "none"));
    await page.mouse.move(210, 590);
    await expect.poll(() => page.evaluate(() => window.log)).toEqual([null, null, null, null]);
  });

  it("makes the chart that is clicked the active one and outlines it", async () => {
    const page = await mount();
    const active = () => page.evaluate(() => window.layout.charts.indexOf(window.layout.active));
    expect(await active()).toBe(0);
    await page.mouse.click(700, 450);
    expect(await active()).toBe(3);
    const outline = await page.evaluate(() =>
      window.layout.charts.map(
        ({ element }) => getComputedStyle(element.parentElement!, "::after").borderTopStyle,
      ),
    );
    expect(outline).toEqual(["none", "none", "none", "solid"]);
  });
});
