import type { Page } from "playwright-core";
import { describe, expect, it } from "vitest";
import { useBrowser } from "./setup";

const open = useBrowser();
const RED = "255,0,0";
const GREEN = "0,255,0";
const BLUE = "0,0,255";

/** Color of the empty corner of the plot, once pending repaints are through. */
const background = async (page: Page) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  return page.evaluate(() => window.color(3, 3));
};

describe("theme", () => {
  it("comes from CSS variables on any ancestor and follows a class on <html>", async () => {
    const page = await open();
    await page.addStyleTag({
      content: `body { --svechka-background: rgb(255 0 0) }
        .dark body { --svechka-background: oklch(from rgb(0 0 255) l c h) }`,
    });
    await page.evaluate(() => void window.mount({ theme: "auto" }));
    expect(await background(page)).toBe(RED);
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    expect(await background(page)).toBe(BLUE);
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    expect(await background(page)).toBe(RED);
  });

  it("follows the color scheme of the page unless the chart has its own", async () => {
    const page = await open({ colorScheme: "light" });
    await page.addStyleTag({ content: ":root { color-scheme: light dark }" });
    await page.evaluate(() => void window.mount({ theme: "auto" }));
    expect(await background(page)).toBe("255,255,255");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => background(page)).toBe("19,19,22");
    await page.evaluate(() => window.subject.setOptions({ theme: "light" }));
    expect(await background(page)).toBe("255,255,255");
  });

  it("is overruled by the chart's own colors, and wrong ones are ignored", async () => {
    const page = await open();
    await page.addStyleTag({ content: "body { --svechka-background: rgb(255 0 0) }" });
    await page.evaluate(() => void window.mount({ colors: { background: "lime" } }));
    expect(await background(page)).toBe(GREEN);
    await page.evaluate(() => window.subject.setOptions({ colors: { background: "greenish" } }));
    expect(await background(page)).toBe(RED);
    await page.evaluate(() => window.subject.setOptions({ colors: {} }));
    expect(await background(page)).toBe(RED);
  });

  it("works inside a shadow root and in a container that joins the page later", async () => {
    const page = await open();
    await page.addStyleTag({ content: "body { --svechka-background: rgb(255 0 0) }" });
    const size = await page.evaluate(() => {
      const shadow = document.getElementById("c")!.attachShadow({ mode: "open" });
      const inside = document.createElement("div");
      inside.style.height = "300px";
      shadow.append(inside);
      const options = { data: window.makeBars(50), symbol: "BTC" };
      window.subject = new window.svechka.Chart(inside, options);
      window.subject.flush();
      return window.subject.element.querySelector("canvas")!.getBoundingClientRect().height;
    });
    expect(size).toBe(300);
    expect(await background(page)).toBe(RED);
    await page.evaluate(() => {
      const late = document.createElement("div");
      late.style.height = "200px";
      window.subject = new window.svechka.Chart(late, { data: window.makeBars(50), symbol: "BTC" });
      document.body.append(late);
    });
    expect(await background(page)).toBe(RED);
  });
});

describe("size", () => {
  const canvas = (page: Page) =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const { width, height } = window.subject.element.querySelector("canvas")!;
      return [width, height];
    });
  const resize = async (page: Page, css: string) => {
    await page.evaluate((text) => {
      document.getElementById("c")!.style.cssText = text;
      return new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    }, css);
  };

  it("follows the container, in height alone as well", async () => {
    const page = await open();
    await page.evaluate(() => void window.mount());
    expect(await canvas(page)).toEqual([1000, 600]);
    await resize(page, "height: 300px");
    expect(await canvas(page)).toEqual([1000, 300]);
    await resize(page, "width: 500px; height: 300px");
    expect(await canvas(page)).toEqual([500, 300]);
  });

  it("keeps its picture and its range while it is hidden", async () => {
    const page = await open();
    await page.evaluate(() => {
      window.mount();
      window.subject.scrollTo(window.START + 100 * 3_600_000);
    });
    const range = () => page.evaluate(() => window.subject.getVisibleRange());
    const before = await range();
    await resize(page, "display: none");
    await page.evaluate(() => window.subject.updateBar(window.makeBars(301)[300]!));
    await resize(page, "");
    expect(await range()).toEqual(before);
    expect(await canvas(page)).toEqual([1000, 600]);
  });

  it("starts in a hidden container and appears with it", async () => {
    const page = await open();
    await page.evaluate(() => {
      document.getElementById("c")!.style.display = "none";
      window.mount({ colors: { background: "lime" } });
    });
    await resize(page, "");
    expect(await canvas(page)).toEqual([1000, 600]);
    expect(await background(page)).toBe(GREEN);
  });

  it("repaints sharp when the page moves to a screen with other pixels", async () => {
    const page = await open();
    await page.evaluate(() => void window.mount());
    const session = await page.context().newCDPSession(page);
    // Emulation only reports a new pixel ratio together with a new window size. The chart's own
    // size stays the same.
    for (const [ratio, width, size] of [
      [2, 1010, [2000, 1200]],
      [1.25, 1020, [1250, 750]],
      [1, 1030, [1000, 600]],
    ] as const) {
      await session.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 600,
        deviceScaleFactor: ratio,
        mobile: false,
      });
      await expect.poll(() => canvas(page)).toEqual(size);
    }
  });
});

describe("the crosshair", () => {
  it("stays on its bar when older bars are loaded", async () => {
    const page = await open();
    const inked = await page.evaluate(async () => {
      let deliver = () => {};
      const all = window.makeBars(1200);
      const chart = window.mount({
        feed: {
          getBars: ({ before }) =>
            before === undefined
              ? Promise.resolve({ bars: all.slice(1000), hasMore: true })
              : new Promise((done) => {
                  deliver = () => done({ bars: all.slice(0, 1000), hasMore: false });
                }),
        },
      });
      await new Promise((done) => setTimeout(done));
      chart.setCrosshair({ time: all[1150]!.time });
      chart.flush();
      const x = window.view.x(all[1150]!.time);
      const before = window.inked(x - 1, 100, 3, 12);
      deliver();
      await new Promise((done) => setTimeout(done));
      return [chart.bars.length, before, window.inked(x - 1, 100, 3, 12)];
    });
    expect(inked).toEqual([1200, true, true]);
  });

  it("does not land on an indicator's pane when its price is out of view", async () => {
    const page = await open();
    const rows = await page.evaluate(() => {
      const chart = window.mount({ indicators: ["rsi"] });
      chart.flush();
      const { top, height } = chart.panes[1]!;
      const { time } = chart.bars[280]!;
      const price = window.view.priceAt(top + height / 2);
      chart.setCrosshair({ time, price });
      return [window.inked(10, top, 60, height), window.inked(940, top, 60, height)];
    });
    expect(rows).toEqual([false, false]);
  });
});

describe("a chart without room", () => {
  it.each(["width: 1000px; height: 20px", "display: none"])(
    "paints nothing, and nothing fails, with %s",
    async (css) => {
      const page = await open();
      const result = await page.evaluate((text) => {
        document.getElementById("c")!.style.cssText = text;
        const chart = window.mount({ chartType: "baseline", indicators: ["rsi", "macd"] });
        const { width } = chart.screenshot();
        return [width, window.failures];
      }, css);
      expect(result).toEqual([css.startsWith("display") ? 0 : 1000, []]);
    },
  );
});

describe("a scale in percent", () => {
  it("counts from the traded price on averaged candles too", async () => {
    const page = await open();
    const last = await page.evaluate(() => {
      const texts: string[] = [];
      const { fillText } = CanvasRenderingContext2D.prototype;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...at) {
        texts.push(text);
        fillText.call(this, text, ...at);
      };
      const bar = { open: 100, high: 130, low: 100, close: 100 };
      const data = window.makeBars(2).map((made, i) => ({ ...made, ...bar, close: 100 + 10 * i }));
      window.mount({ data, scaleMode: "percent", chartType: "heikinAshi" });
      return texts.filter((text) => text.endsWith("%")).at(-1);
    });
    expect(last).toBe("+10.00%");
  });
});

describe("plugins that throw while painting", () => {
  it("are reported once, and everything else is still there", async () => {
    const page = await open();
    const result = await page.evaluate(() => {
      const { svechka } = window;
      const fail = () => {
        throw new Error("bug");
      };
      const base = { name: "Broken", icon: "", points: 1, style: {} };
      svechka.registerDrawing({ ...base, type: "broken", shapes: fail });
      const chart = window.mount();
      chart.drawings.add({ type: "horizontalLine", points: [{ time: window.START, price: 380 }] });
      chart.drawings.add({ type: "broken", points: [{ time: window.START, price: 380 }] });
      chart.setOverlay("broken", fail);
      for (let i = 0; i < 3; i += 1) {
        chart.resetPriceScale();
        chart.flush();
      }
      const line = window.inked(100, window.view.y(380) - 2, 5, 4);
      svechka.registerChartType({
        type: "broken",
        name: "Broken",
        icon: "",
        options: {},
        extent: "range",
        transform: fail,
        paint: fail,
      });
      chart.setOptions({ chartType: "broken" });
      chart.flush();
      chart.updateBar(chart.bars.at(-1)!);
      chart.flush();
      return [line, window.inked(100, window.view.y(380) - 2, 5, 4), window.failures];
    });
    expect(result).toEqual([true, true, ["bug", "bug", "bug"]]);
    await page.mouse.move(400, 300);
    await page.mouse.click(400, 300);
  });
});

it("a listener that moves the view during a paint is not ignored", async () => {
  const page = await open();
  const [painted, wanted] = await page.evaluate(() => {
    const chart = window.mount();
    const { time } = chart.bars[100]!;
    let painted = 0;
    chart.setOverlay("seen", (view) => {
      painted = view.timeAt(0);
      return [];
    });
    // Longer labels widen the price axis, which changes the range in the middle of a paint.
    chart.setOptions({ formatPrice: (price) => `about ${price} dollars` });
    const off = chart.on("rangeChange", () => {
      off();
      chart.scrollTo(time);
    });
    chart.flush();
    chart.flush();
    return [painted, window.view.timeAt(0)];
  });
  expect(painted).toBe(wanted);
});

describe("cleaning up", () => {
  it("leaves nothing behind after 200 charts", async () => {
    const page = await open();
    const session = await page.context().newCDPSession(page);
    await session.send("Performance.enable");
    await session.send("HeapProfiler.enable");
    const measure = async () => {
      for (let i = 0; i < 3; i += 1) await session.send("HeapProfiler.collectGarbage");
      const { metrics } = await session.send("Performance.getMetrics");
      const of = (name: string) => metrics.find((metric) => metric.name === name)!.value;
      return {
        heap: of("JSHeapUsedSize") / 1e6,
        nodes: of("Nodes"),
        listeners: of("JSEventListeners"),
      };
    };
    const cycle = (count: number) =>
      page.evaluate(async (total) => {
        for (let i = 0; i < total; i += 1) {
          const chart = window.mount({
            data: window.makeBars(500),
            indicators: ["volume", "macd"],
          });
          chart.drawings.setTool("trendLine");
          chart.flush();
          chart.destroy();
        }
        // The last one is still held by the page.
        delete (window as Partial<Window>).subject;
        delete (window as Partial<Window>).view;
        await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50)));
      }, count);
    await cycle(20);
    const before = await measure();
    await cycle(200);
    const after = await measure();
    console.log("200 charts:", JSON.stringify({ before, after }));
    expect(await page.evaluate(() => document.getElementById("c")!.childElementCount)).toBe(0);
    expect(after.listeners).toBeLessThanOrEqual(before.listeners + 2);
    expect(after.nodes).toBeLessThanOrEqual(before.nodes + 20);
    expect(after.heap - before.heap).toBeLessThan(2);
  });
});
