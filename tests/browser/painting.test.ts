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

  it("takes the names of the page's colors for the chart's own, also when two change places", async () => {
    const page = await open();
    await page.addStyleTag({ content: "body { --svechka-series2: rgb(255 0 0); --mine: lime }" });
    await page.evaluate(() => void window.mount({ colors: { background: "series2" } }));
    expect(await background(page)).toBe(RED);
    await page.evaluate(() => window.subject.setOptions({ colors: { background: "var(--mine)" } }));
    expect(await background(page)).toBe(GREEN);
    const swapped = await page.evaluate(() => {
      const { up, down } = window.subject.theme;
      window.subject.setOptions({ colors: { up: "down", down: "up" } });
      const { theme } = window.subject;
      return [up !== down, theme.up === down, theme.down === up];
    });
    expect(swapped).toEqual([true, true, true]);
  });

  it("leaves out option colors that the canvas cannot read", async () => {
    const page = await open();
    const [colors, failures] = await page.evaluate(() => {
      const chart = window.mount({ chartType: "area" });
      const given = ["var(--x)", "light-dark(red, blue)", "inherit", "up/50", "oklch(0.5 0.1 20)"];
      const colors = given.map((color) => {
        chart.setChartTypeOptions("area", { color });
        chart.flush();
        return chart.getChartTypeOptions("area").color;
      });
      return [colors, window.failures] as const;
    });
    expect(colors).toEqual(["series1", "series1", "series1", "up/50", "oklch(0.5 0.1 20)"]);
    expect(failures).toEqual([]);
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

  it("stays at its price when the scale moves", async () => {
    const page = await open();
    const rows = await page.evaluate(() => {
      const chart = window.mount();
      const { time } = chart.bars[50]!;
      chart.scrollTo(time);
      chart.setCrosshair({ time, price: 150 });
      chart.flush();
      const there = window.inked(10, window.view.y(150) - 1, 60, 3);
      chart.scrollToEnd();
      return [there, window.inked(10, 0, 60, 570)];
    });
    expect(rows).toEqual([true, false]);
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

  it.each([
    ["percent", "+10,00%"],
    ["indexed", "110,00"],
  ] as const)("writes numbers as the locale does (%s)", async (scaleMode, expected) => {
    const page = await open();
    const texts = await page.evaluate((mode) => {
      const texts: string[] = [];
      CanvasRenderingContext2D.prototype.fillText = (text) => void texts.push(text);
      const bar = { open: 100, high: 130, low: 100, close: 100 };
      const data = window.makeBars(2).map((made, i) => ({ ...made, ...bar, close: 100 + 10 * i }));
      window.mount({ data, scaleMode: mode, locale: "de" });
      return texts;
    }, scaleMode);
    expect(texts).toContain(expected);
  });
});

describe("the time axis", () => {
  it("has whole labels at the price axis and none that is cut at the left edge", async () => {
    const page = await open();
    const [left, inked] = await page.evaluate(() => {
      const chart = window.mount();
      const canvas = chart.element.querySelector("canvas")!.getContext("2d")!;
      const { fillText } = canvas;
      let left = Infinity;
      let right = 0;
      canvas.fillText = (text, x, y) => {
        fillText.call(canvas, text, x, y);
        if (canvas.textAlign !== "center") return;
        const half = canvas.measureText(text).width / 2;
        left = Math.min(left, x - half);
        right = x + half;
      };
      const inked: boolean[] = [];
      for (let i = 150; i < 250; i += 1) {
        chart.scrollTo(chart.bars[i]!.time, "right");
        chart.flush();
        const { width } = window.view;
        // The end of the label, below the price axis.
        if (right > width + 8)
          inked.push(canvas.getImageData(width + 2, 577, 6, 20).data.some((value) => value < 200));
      }
      return [left, inked] as const;
    });
    expect(left).toBeGreaterThanOrEqual(0);
    expect(inked.length).toBeGreaterThan(0);
    expect(inked).not.toContain(false);
  });
});

describe("a screenshot", () => {
  it("leaves out the crosshair, the selection and a drawing being placed", async () => {
    const page = await open();
    const same = () =>
      page.evaluate(() => {
        const picture = window.subject.screenshot().toDataURL();
        if (!window.log.length) window.log.push(picture);
        return picture === window.log[0];
      });
    await page.evaluate(() => {
      const chart = window.mount();
      const points = [250, 270].map((i) => ({ time: chart.bars[i]!.time, price: 380 }));
      chart.drawings.add({ type: "trendLine", points });
    });
    await same();
    await page.evaluate(() => {
      const { drawings, bars } = window.subject;
      drawings.select(drawings.list[0]!.id);
      window.subject.setCrosshair({ time: bars[260]!.time, price: 350 });
    });
    expect(await same()).toBe(true);
    const [x, y] = (await page.evaluate(() => window.handles()))[0]!;
    expect(await page.evaluate(([x, y]) => window.inked(x! - 5, y! - 3, 3, 3), [x, y])).toBe(true);
    await page.evaluate(() => window.subject.drawings.setTool("trendLine"));
    await page.mouse.click(300, 300);
    await page.mouse.move(400, 200);
    expect(await same()).toBe(true);
    expect(await page.evaluate(() => window.inked(345, 245, 10, 10))).toBe(true);
  });
});

describe("the element in the page", () => {
  it.each([
    [
      "shows the keyboard focus above the picture",
      (page: Page) => page.keyboard.press("Tab"),
      false,
    ],
    [
      "has the focus after a click, without a frame",
      (page: Page) => page.mouse.click(400, 300),
      true,
    ],
  ])("%s", async (_, focus, unchanged) => {
    const page = await open();
    await page.evaluate(() => void window.mount());
    const corner = () => page.screenshot({ clip: { x: 0, y: 0, width: 20, height: 20 } });
    const before = await corner();
    await focus(page);
    expect(await page.evaluate(() => document.activeElement!.className)).toBe("svechka-surface");
    expect((await corner()).equals(before)).toBe(unchanged);
  });

  it("paints the same where text runs from right to left, and never scrolls", async () => {
    const page = await open();
    const pictures = await page.evaluate(() =>
      ["ltr", "rtl"].map((dir) => {
        document.dir = dir;
        const data = window.makeBars(100).map((bar) => ({ ...bar, close: -50, low: -60 }));
        const chart = window.mount({ data });
        const picture = chart.screenshot().toDataURL();
        chart.destroy();
        return picture;
      }),
    );
    expect(pictures[1]).toBe(pictures[0]);
    const scrolled = await page.evaluate(() => {
      const { element } = window.mount();
      const field = element.appendChild(document.createElement("input"));
      field.style.cssText = "position: absolute; top: 700px";
      field.focus();
      return element.scrollTop;
    });
    expect(scrolled).toBe(0);
  });
});

describe("plugins that throw while painting", () => {
  it("leave the axes and the other panes alone, whatever canvas state they left open", async () => {
    const page = await open();
    const result = await page.evaluate(() => {
      const chart = window.mount({ indicators: ["rsi"] });
      const picture = (paint: import("../../src/index").ChartTypeDefinition["paint"]) => {
        window.svechka.registerChartType({
          type: "open",
          name: "Open",
          icon: "",
          options: {},
          extent: "range",
          transform: (bars) => bars,
          paint,
        });
        chart.setOptions({ chartType: "candles" });
        chart.setOptions({ chartType: "open" });
        chart.flush();
        chart.updateBar(chart.bars.at(-1)!);
        chart.flush();
        return chart.element.querySelector("canvas")!.toDataURL();
      };
      const empty = picture(() => {});
      const thrown = picture(({ canvas }) => {
        canvas.save();
        canvas.beginPath();
        canvas.rect(0, 0, 10, 10);
        canvas.clip();
        throw new Error("bug");
      });
      const open = picture(({ canvas, from, to }) => {
        for (let i = from; i <= to; i += 1) {
          canvas.save();
          canvas.translate(1, 0);
        }
      });
      return [thrown === empty, open === empty, window.failures];
    });
    expect(result).toEqual([true, true, ["bug"]]);
  });

  it("are reported once while a drawing is placed, which can be selected when they work", async () => {
    const page = await open();
    await page.evaluate(() => {
      window.log.push("broken");
      window.svechka.registerDrawing({
        type: "fragile",
        name: "Fragile",
        icon: "",
        points: 2,
        style: {},
        shapes: ({ points }) => [{ kind: "path", points, stroke: "up", width: 3 }],
        handles: ({ points }) => {
          if (window.log.length) throw new Error("bug");
          return points;
        },
      });
      window.mount().drawings.setTool("fragile");
    });
    const failures = () =>
      page.evaluate(() => {
        window.subject.flush();
        return window.failures;
      });
    await page.mouse.click(300, 300);
    for (const x of [400, 500, 600]) {
      await page.mouse.move(x, 300);
      expect(await failures()).toEqual(["bug"]);
    }
    await page.mouse.click(600, 300);
    // The drawing itself is another object.
    expect(await failures()).toEqual(["bug", "bug"]);
    await page.evaluate(() => {
      window.log.length = 0;
      window.subject.drawings.select(null);
      window.subject.flush();
    });
    await page.mouse.click(450, 300);
    expect(await page.evaluate(() => window.subject.drawings.selected)).not.toBeNull();
  });

  it("are reported once when only their handles throw", async () => {
    const page = await open();
    const failures = await page.evaluate(() => {
      window.svechka.registerDrawing({
        type: "handles",
        name: "Handles",
        icon: "",
        points: 1,
        style: {},
        shapes: () => [],
        handles: () => {
          throw new Error("bug");
        },
      });
      const { drawings } = window.mount();
      const id = drawings.add({
        type: "handles",
        points: [{ time: window.START, price: 380 }],
      });
      for (const selected of [id, null, id]) {
        drawings.select(selected);
        window.subject.flush();
      }
      return window.failures;
    });
    expect(failures).toEqual(["bug"]);
  });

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

it("an overlay sees a drawing that was just moved", async () => {
  const page = await open();
  const seen = await page.evaluate(() => {
    const { drawings } = window.mount();
    const at = (price: number) => ({ points: [{ time: window.START, price }] });
    const id = drawings.add({ type: "horizontalLine", ...at(380) });
    window.subject.setOverlay("prices", () => {
      window.log.push(drawings.list[0]!.points[0]!.price);
      return [];
    });
    window.subject.flush();
    drawings.update(id, at(350));
    window.subject.flush();
    return window.log.at(-1);
  });
  expect(seen).toBe(350);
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
