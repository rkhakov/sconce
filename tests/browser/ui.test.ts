import type { BrowserContextOptions, Page } from "playwright-core";
import { describe, expect, it } from "vitest";
import type { LayoutId, Timeframe } from "../../src/index";
import { click, useBrowser } from "./setup";

const open = useBrowser();
const PHONE = { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true };

interface Setup {
  layout?: LayoutId;
  indicators?: string[];
  timeframes?: Timeframe[];
  symbol?: string;
}

/** A workspace as large as the window, with prices of six digits. */
const mount = async (setup: Setup = {}, options: BrowserContextOptions = {}): Promise<Page> => {
  const page = await open(options);
  await page.evaluate(({ layout = "1", indicators = [], timeframes, symbol = "BTC" }) => {
    // Phones would lay the page out 980 pixels wide.
    document.head.insertAdjacentHTML(
      "beforeend",
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
    );
    const container = document.getElementById("c")!;
    container.style.cssText = "width: 100vw; height: 100vh";
    window.layout = new window.ui.Workspace(container, {
      layout,
      ...(timeframes ? { timeframes } : {}),
      chart: {
        data: window.demoBars("BTCUSDT", "1h", 300, window.START).map((bar) => ({
          time: bar.time,
          open: bar.open * 10,
          high: bar.high * 10,
          low: bar.low * 10,
          close: bar.close * 10,
        })),
        symbol,
        timeframe: "1h",
        timezone: "UTC",
        locale: "en",
        theme: "light",
        indicators,
      },
    }).layout;
    window.subject = window.layout.active;
  }, setup);
  await frame(page);
  return page;
};
const frame = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

/** Adds a selected trend line. */
const addLine = async (page: Page) => {
  await page.evaluate(() => {
    const { bars, drawings } = window.subject;
    const points = [bars.at(-40)!, bars.at(-10)!].map(({ time, close }) => ({
      time,
      price: close,
    }));
    drawings.select(drawings.add({ type: "trendLine", points }));
  });
  await frame(page);
};
/** 40 days of a market that is open for 7 hours, from 9 to 16. */
const tradeByDay = (page: Page) =>
  page.evaluate(() => {
    const { START, makeBars, subject } = window;
    const time = (i: number) => START + (Math.floor(i / 7) * 24 + 9 + (i % 7)) * 3_600_000;
    subject.setData(makeBars(280).map((bar, i) => ({ ...bar, time: time(i) })));
  });
const lines = (page: Page) => page.evaluate(() => window.subject.drawings.list.length);

describe("keyboard shortcuts", () => {
  it("undo right after an indicator was removed in the legend", async () => {
    const page = await mount({ indicators: ["ema", "rsi"] });
    const row = page.getByRole("group", { name: /^Exponential/ });
    await row.getByText("EMA").hover();
    await row.getByRole("button", { name: "Remove" }).click();
    await frame(page);
    await page.keyboard.press("Control+z");
    expect(await page.evaluate(() => window.subject.indicators.list.length)).toBe(2);
  });

  it("undo right after a drawing was deleted or duplicated with a button", async () => {
    const page = await mount();
    await addLine(page);
    await press(page, "Delete");
    await page.keyboard.press("Control+z");
    expect(await lines(page)).toBe(1);
    await click(page, [500, 300]);
    await press(page, "Delete all drawings");
    await frame(page);
    await page.keyboard.press("Control+z");
    expect(await lines(page)).toBe(1);
    await page.evaluate(() => window.subject.drawings.select(window.subject.drawings.list[0]!.id));
    await press(page, "Duplicate");
    expect(await lines(page)).toBe(2);
    await page.keyboard.press("Control+z");
    expect(await lines(page)).toBe(1);
  });

  it("redo after the Undo button has undone everything", async () => {
    const page = await mount();
    await addLine(page);
    await press(page, "Undo");
    await frame(page);
    await page.keyboard.press("Control+y");
    expect(await lines(page)).toBe(1);
  });
});

describe("drawing tools", () => {
  it("appear when a plugin registers them after the workspace was made", async () => {
    const page = await mount();
    await page.evaluate(() => {
      const { drawingRegistry, registerDrawing } = window.svechka;
      registerDrawing({ ...drawingRegistry.get("trendLine")!, type: "late", name: "Late tool" });
    });
    await page.getByRole("button", { name: "Pointer" }).hover();
    await press(page, "Late tool");
    expect(await page.evaluate(() => window.subject.drawings.tool)).toBe("late");
  });

  it("leave nothing behind in a chart where a drawing was begun but not finished", async () => {
    const page = await mount({ layout: "2h" });
    await press(page, "Trend line");
    await click(page, [200, 200]);
    await page.mouse.move(350, 300);
    const inked = () => page.evaluate(() => window.inked(100, 100, 250, 250));
    expect(await inked()).toBe(true);
    await click(page, [700, 200]);
    await page.mouse.move(800, 300);
    expect(await inked()).toBe(false);
    await click(page, [800, 300]);
    const drawn = await page.evaluate(() =>
      window.layout.charts.map(({ drawings }) => [drawings.list.length, drawings.tool]),
    );
    expect(drawn).toEqual([
      [0, null],
      [1, null],
    ]);
  });
});

describe("an arrow", () => {
  it("needs no label, and gets one on a double click", async () => {
    const page = await mount();
    const labels = () =>
      page.evaluate(() => window.subject.drawings.list.map(({ style }) => style.text));
    await press(page, "Arrow");
    await click(page, [400, 200]);
    await click(page, [500, 300]);
    await page.keyboard.press("Escape");
    await click(page, [700, 400]);
    expect(await labels()).toEqual([""]);
    await page.mouse.dblclick(450, 250);
    await page.keyboard.type("exit");
    await page.keyboard.press("Enter");
    expect(await labels()).toEqual(["exit"]);
  });
});

it("a workspace opens on exactly the range that was asked for", async () => {
  const page = await open();
  const range = await page.evaluate(async () => {
    const bars = window.makeBars(300).map((bar) => ({ ...bar, open: 3.1e-6, high: 3.4e-6 }));
    for (const bar of bars) Object.assign(bar, { low: 3e-6, close: 3.2e-6 });
    const { layout } = new window.ui.Workspace(document.getElementById("c")!, {
      chart: { symbol: "SHIB", timeframe: "1h", data: bars },
    });
    layout.active.setVisibleRange({ from: bars[100]!.time, to: bars[200]!.time });
    // The drawing bar and then the long prices take room from the bars.
    for (let i = 0; i < 4; i += 1) await new Promise(requestAnimationFrame);
    const { from, to } = layout.active.getVisibleRange()!;
    return [from, to].map((time) => (time - window.START) / 3_600_000);
  });
  expect(range[0]).toBeCloseTo(100);
  expect(range[1]).toBeCloseTo(200);
});

describe("a text on the chart", () => {
  const texts = (page: Page) =>
    page.evaluate(() => {
      const { drawings, history } = window.subject;
      return {
        texts: drawings.list.map(({ style }) => style.text),
        canUndo: history.canUndo,
        canRedo: history.canRedo,
      };
    });

  it("is gone for good when typing it was cancelled", async () => {
    const page = await mount();
    await press(page, "Text");
    await click(page, [400, 300]);
    await page.keyboard.type("draft");
    await page.keyboard.press("Escape");
    expect(await texts(page)).toEqual({ texts: [], canUndo: false, canRedo: false });
  });

  it("is one undo step, placement and typing together", async () => {
    const page = await mount();
    await press(page, "Text");
    await click(page, [400, 300]);
    await page.keyboard.type("breakout");
    await page.keyboard.press("Enter");
    expect(await texts(page)).toEqual({ texts: ["breakout"], canUndo: true, canRedo: false });
    await page.keyboard.press("Control+z");
    expect(await texts(page)).toEqual({ texts: [], canUndo: false, canRedo: true });
  });

  /** The editor and what is painted under it, in pixels of the chart. */
  const places = (page: Page) =>
    page.evaluate(() => {
      const chart = window.subject;
      const editor = chart.element.querySelector(".svechka-editor")!.getBoundingClientRect();
      const { left, top, right } = chart.element.getBoundingClientRect();
      const { time, price } = chart.drawings.list.at(-1)!.points[0]!;
      const view = chart.drawingView()!;
      return {
        editor: [editor.left - left, editor.top - top] as const,
        text: [view.x(time), view.y(price)] as const,
        room: right - editor.right,
        pushed: chart.element.scrollLeft,
      };
    });
  const expectInPlace = async (page: Page) => {
    const { editor, text } = await places(page);
    for (const i of [0, 1] as const) expect(Math.abs(editor[i] - text[i])).toBeLessThanOrEqual(1);
  };

  it("is typed in its own font, in its own place, also where the market is closed", async () => {
    const page = await mount();
    await tradeByDay(page);
    const [x, y] = await page.evaluate(() => {
      const chart = window.subject;
      const points = [{ time: window.START + 35 * 86_400_000, price: 340 }];
      chart.drawings.add({ type: "text", points, style: { text: "Gap", size: 20, bold: true } });
      const { left, top } = chart.element.getBoundingClientRect();
      const view = chart.drawingView()!;
      chart.flush();
      return [left + view.x(points[0]!.time) + 12, top + view.y(340) + 12] as const;
    });
    await page.mouse.dblclick(x, y);
    await expectInPlace(page);
    const font = await page.locator(".svechka-editor").evaluate((editor) => {
      const { fontSize, fontWeight, fontFamily } = getComputedStyle(editor);
      return [fontSize, fontWeight, fontFamily === window.subject.theme.font];
    });
    expect(font).toEqual(["20px", "600", true]);
    // Other bars in view stretch the price axis.
    await page.evaluate(() => window.subject.zoom(2));
    await frame(page);
    await expectInPlace(page);
  });

  it("stays inside the chart however long it is", async () => {
    const page = await mount();
    await press(page, "Text");
    const chart = await page.locator(".svechka-surface").boundingBox();
    await click(page, [chart!.x + chart!.width - 250, 300]);
    await page.keyboard.type(
      "a note that is much longer than the room at the right edge ".repeat(3),
    );
    const { room, pushed } = await places(page);
    expect(room).toBeGreaterThanOrEqual(0);
    expect(pushed).toBe(0);
  });

  it("of a tool with a text of its own can be typed over right away", async () => {
    const page = await mount();
    await page.evaluate(() => {
      const { drawingRegistry, registerDrawing } = window.svechka;
      const text = drawingRegistry.get("text")!;
      const style = {
        ...text.style,
        text: { kind: "text", label: "Text", default: "Buy" },
      } as const;
      registerDrawing({ ...text, type: "callout", name: "Callout", style });
      window.subject.drawings.setTool("callout");
    });
    await click(page, [400, 300]);
    await page.keyboard.type("Sell");
    await page.keyboard.press("Enter");
    expect(await texts(page)).toEqual({ texts: ["Sell"], canUndo: true, canRedo: false });
  });

  it("is let go when the host opens another market", async () => {
    const page = await mount();
    for (const typed of ["", "exit"]) {
      await press(page, "Text");
      await click(page, [400, 300]);
      await page.keyboard.type(typed);
      const left = await page.evaluate(() => {
        const chart = window.subject;
        const { bars } = chart;
        chart.setMarket({ symbol: "ETH" });
        const editors = document.querySelectorAll(".svechka-editor").length;
        chart.setMarket({ symbol: "BTC" });
        chart.setData(bars);
        return [editors, chart.drawings.list.map(({ style }) => style.text)];
      });
      expect(left).toEqual([0, typed ? [typed] : []]);
      await frame(page);
    }
  });
});

it("a copy of a drawing keeps its shape and lands next to it", async () => {
  const page = await mount();
  const bars = async () => {
    await press(page, "Duplicate");
    return page.evaluate(() => {
      const { drawings, drawingView } = window.subject;
      const view = drawingView.call(window.subject)!;
      const [from, to] = drawings.list
        .slice(-2)
        .map(({ points }) => points.map(({ time }) => view.indexOf(time)));
      return from!.map((index, i) => to![i]! - index);
    });
  };
  await tradeByDay(page);
  await page.evaluate(() => {
    const [chart, day] = [window.subject, 86_400_000];
    // A daily bar opens while the market is closed.
    const points = [
      { time: window.START + 30 * day, price: 300 },
      { time: window.START + 35.5 * day, price: 340 },
    ];
    chart.drawings.select(chart.drawings.add({ type: "trendLine", points }));
  });
  await frame(page);
  expect(await bars()).toEqual([3, 3]);
  await page.evaluate(() => {
    const chart = window.subject;
    chart.setVisibleRange({ from: chart.bars.at(-8)!.time, to: chart.bars.at(-1)!.time });
  });
  await frame(page);
  expect(await bars()).toEqual([1, 1]);
});

describe("the legend", () => {
  it("shows whole values or none, on one line with the name", async () => {
    for (const layout of ["2h", "3h", "8"] as const) {
      const page = await mount({ layout, indicators: ["bollinger", "ichimoku", "macd"] });
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll(".svechka-legend-values")].flatMap((values) => {
          const box = values.getBoundingClientRect();
          return [...values.querySelectorAll(".svechka-value")].flatMap((value) => {
            const { left, right, top, width } = value.getBoundingClientRect();
            if (!width || top >= box.bottom) return [];
            return left < box.left || right > box.right ? [value.textContent] : [];
          });
        }),
      );
      expect(cut).toEqual([]);
    }
    const short = await mount(
      { indicators: ["ema", "sma", "bollinger", "ichimoku", "macd", "rsi"] },
      { viewport: { width: 1000, height: 270 } },
    );
    const halfRows = await short.evaluate(() =>
      [...document.querySelectorAll(".svechka-legend-row")]
        .filter((row) => {
          const pane = row.parentElement!.getBoundingClientRect();
          const { left, top, bottom } = row.getBoundingClientRect();
          return left < pane.right && top < pane.bottom && bottom > pane.bottom;
        })
        .map((row) => row.textContent),
    );
    expect(halfRows).toEqual([]);
    const phone = await mount({ indicators: ["bollinger"] }, PHONE);
    const offsets = await phone.evaluate(() =>
      [...document.querySelectorAll(".svechka-legend-row")].map((row) => {
        const middle = (selector: string) => {
          const { top, bottom } = row.querySelector(selector)!.getBoundingClientRect();
          return (top + bottom) / 2;
        };
        const name = middle(".svechka-legend-name, .svechka-legend-symbol");
        return Math.abs(name - middle(".svechka-value:not(.svechka-price-open *)")) <= 1;
      }),
    );
    expect(offsets.at(-1)).toBe(true);
  });

  it("says what went wrong below the symbol, also in a low chart", async () => {
    const page = await open();
    const { status, symbol } = await page.evaluate(async () => {
      document.getElementById("c")!.style.height = "110px";
      const chart = window.mount({
        feed: { getBars: () => Promise.reject(new Error("The server answered 503")) },
      });
      window.ui.attachLegend(chart);
      while (chart.status.kind !== "error") await new Promise((done) => setTimeout(done, 10));
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        status: box(".svechka-status > strong").top,
        symbol: box(".svechka-legend-symbol").bottom,
      };
    });
    expect(status).toBeGreaterThanOrEqual(symbol);
  });

  it("keeps its buttons inside a narrow chart", async () => {
    const page = await mount(
      { layout: "3h", indicators: ["ichimoku"] },
      { viewport: { width: 700, height: 400 } },
    );
    await page.getByText("Ichimoku").first().hover();
    const remove = await page.evaluate(() => {
      const pane = document.querySelector(".svechka-legend-pane")!.getBoundingClientRect();
      const { x, y, width, height, right } = document
        .querySelector('.svechka-legend-actions [aria-label="Remove"]')!
        .getBoundingClientRect();
      return { inside: right <= pane.right, at: [x + width / 2, y + height / 2] };
    });
    expect(remove.inside).toBe(true);
    await click(page, remove.at);
    expect(await page.evaluate(() => window.subject.indicators.list)).toEqual([]);
  });

  it("shortens a long symbol instead of hiding the price", async () => {
    const symbol = "BINANCE:1000000MOGUSDT.P-PERPETUAL-2026Q4";
    const page = await mount({ symbol }, PHONE);
    const close = await page.locator(".svechka-price-close").boundingBox();
    expect(close!.x + close!.width).toBeLessThan(300);
    const chartType = await page.getByRole("button", { name: /^Chart type/ }).boundingBox();
    expect(chartType!.x + chartType!.width).toBeLessThan(360);
  });

  it("prints every theme color with a contrast of 4.5 to 1", async () => {
    const page = await mount();
    const colors = ["up", "down", ...Array.from({ length: 8 }, (_, i) => `series${i + 1}`)];
    const weak = await page.evaluate(async (tokens) => {
      const { indicators } = window.subject;
      const id = indicators.add("sma");
      const context = document.createElement("canvas").getContext("2d")!;
      const luminance = (color: string) => {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
          const share = value / 255;
          return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const [plot] = indicators.computed()[0]!.plots;
      const found: string[] = [];
      for (const theme of ["light", "dark"] as const)
        for (const color of tokens) {
          window.subject.setOptions({ theme });
          indicators.update(id, { styles: { [plot!.id]: { color } } });
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const value = [...document.querySelectorAll(".svechka-value")].at(-1)!;
          const pair = [getComputedStyle(value).color, window.subject.theme.background];
          const [low, high] = pair.map(luminance).sort((a, b) => a - b);
          if ((high! + 0.05) / (low! + 0.05) < 4.5) found.push(`${theme} ${color}`);
        }
      return found;
    }, colors);
    expect(weak).toEqual([]);
  });
});

describe("on a narrow screen", () => {
  it("offers a short list of timeframes in a menu", async () => {
    const page = await mount(
      { timeframes: ["5m", "1h", "1d"] },
      { viewport: { width: 700, height: 400 } },
    );
    await press(page, "Timeframe: 1h");
    await page.getByRole("menuitemradio", { name: "1D" }).click();
    expect(await page.evaluate(() => window.subject.timeframe)).toBe("1d");
  });

  it("shows all lines of a text setting and leaves the keyboard closed", async () => {
    const page = await mount({}, PHONE);
    await page.evaluate(() => {
      const { bars, drawings } = window.subject;
      const points = [bars.at(-30)!, bars.at(-10)!].map(({ time, close }) => ({
        time,
        price: close,
      }));
      drawings.select(drawings.add({ type: "fibRetracement", points }));
    });
    await frame(page);
    await press(page, "Settings");
    const hidden = await page
      .getByLabel("Levels")
      .evaluate((field) => field.scrollHeight - field.clientHeight);
    expect(hidden).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.activeElement!.tagName)).toBe("BUTTON");
  });
});

it("a faint custom color keeps its hue when it is made opaque again", async () => {
  const page = await mount();
  await addLine(page);
  await page.evaluate(() => {
    const { drawings } = window.subject;
    drawings.update(drawings.selected!, { style: { color: "#257de005" } });
  });
  await press(page, "Color");
  await page.getByRole("slider").press("End");
  const color = await page.evaluate(() => window.subject.drawings.list[0]!.style.color);
  expect(color).toBe("#257de0");
});
