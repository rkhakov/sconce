// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Chart } from "../src/chart/chart";
import type { ChartOptions } from "../src/chart/options";
import { StateError } from "../src/state/parse";
import type { ChartState } from "../src/state/types";
import { registerIndicator } from "../src/indicators/manager";
import type { DrawingInit } from "../src/drawings/manager";
import type { Datafeed, Timeframe } from "../src/types";
import { makeChart, resized, size, useDom } from "./dom";
import { HOUR, makeBars, ManualFeed, MINUTE, settled, START } from "./helpers";

useDom();

const at = (index: number) => START + index * HOUR;
const level = (price: number): DrawingInit => ({
  type: "horizontalLine",
  points: [{ time: START, price }],
});
const prices = (chart: Chart) => chart.drawings.list.map(({ points }) => points[0]!.price);
const types = (chart: Chart) => chart.indicators.list.map(({ type }) => type);

/** Presses a key while the chart has the focus. */
const press = (chart: Chart, key: string) =>
  chart.element
    .querySelector(".svechka-surface")!
    .dispatchEvent(new KeyboardEvent("keydown", { key }));
registerIndicator({
  type: "always-throws",
  name: "Broken",
  shortName: "Broken",
  placement: "pane",
  params: {},
  plots: [],
  compute: () => {
    throw new Error("bug");
  },
});

/** A chart on a feed that has answered the first request with the last `count` of 5000 bars. */
const history = makeBars(5000);
const openFeed = async (count = 1000, hasMore = true) => {
  const feed = new ManualFeed();
  const chart = makeChart({ feed });
  feed.requests[0]!.resolve({ bars: history.slice(-count), hasMore });
  await settled();
  /** Answers every request the way a server would, until the chart is content. */
  const serve = async () => {
    for (let answered = 1; answered < feed.requests.length; answered += 1) {
      const { before, limit, resolve } = feed.requests[answered]!;
      const older = history.filter(({ time }) => time < before!);
      resolve({ bars: older.slice(-limit), hasMore: older.length > limit });
      await settled();
    }
  };
  return { chart, feed, serve };
};

describe("drawings and indicators by market", () => {
  it("shows the drawings of a symbol on every timeframe and nowhere else", () => {
    const chart = makeChart();
    chart.drawings.add(level(1));
    chart.setMarket({ symbol: "ETH" });
    expect(prices(chart)).toEqual([]);
    chart.drawings.add(level(2));
    chart.setMarket({ symbol: "BTC", timeframe: "1d" });
    expect(prices(chart)).toEqual([1]);
  });

  it("can keep drawings per timeframe, or for the whole chart", () => {
    const perTimeframe = makeChart({ drawingScope: "symbol+timeframe" });
    perTimeframe.drawings.add(level(1));
    perTimeframe.setMarket({ timeframe: "1d" });
    expect(prices(perTimeframe)).toEqual([]);
    perTimeframe.setMarket({ timeframe: "1h" });
    expect(prices(perTimeframe)).toEqual([1]);

    const perChart = makeChart({ drawingScope: "chart" });
    perChart.drawings.add(level(1));
    perChart.setMarket({ symbol: "ETH", timeframe: "1d" });
    expect(prices(perChart)).toEqual([1]);
  });

  it("adds the start indicators only to markets without a saved set", () => {
    const chart = makeChart({ indicators: ["ema"], indicatorScope: "symbol" });
    expect(types(chart)).toEqual(["ema"]);
    chart.indicators.remove(chart.indicators.list[0]!.id);
    chart.setMarket({ symbol: "ETH" });
    expect(types(chart)).toEqual(["ema"]);
    chart.setMarket({ symbol: "BTC" });
    expect(types(chart)).toEqual([]);

    const restored = makeChart({ indicators: ["ema"], indicatorScope: "symbol" });
    restored.setState(chart.getState());
    expect(types(restored)).toEqual([]);
    restored.setMarket({ symbol: "SOL" });
    expect(types(restored)).toEqual(["ema"]);
  });

  it("adds them to a restored state that never had a set, whatever way it came in", () => {
    const state: ChartState = { ...makeChart().getState(), indicators: {} };
    expect(types(makeChart({ indicators: ["ema"], state }))).toEqual(["ema"]);
    const chart = makeChart({ indicators: ["ema"] });
    chart.setState(state);
    expect(types(chart)).toEqual(["ema"]);
  });
});

describe("undo on a chart", () => {
  it("brings back an indicator together with the drawings on its pane", () => {
    const chart = makeChart({ indicators: ["rsi"] });
    const [rsi] = chart.indicators.list;
    chart.drawings.add({ ...level(50), pane: rsi!.id });
    chart.indicators.remove(rsi!.id);
    expect(chart.panes.map(({ id }) => id)).toEqual(["main"]);
    chart.history.undo();
    expect(chart.panes.map(({ id }) => id)).toEqual(["main", rsi!.id]);
    expect(chart.drawings.list[0]!.pane).toBe(rsi!.id);
  });

  it("drops the selection with the drawing", () => {
    const chart = makeChart();
    const selections: (string | null)[] = [];
    chart.on("selectionChange", ({ selected }) => selections.push(selected));
    const id = chart.drawings.add(level(1));
    chart.drawings.select(id);
    chart.history.undo();
    expect(chart.drawings.selected).toBeNull();
    chart.history.redo();
    expect(chart.drawings.selected).toBeNull();
    expect(selections).toEqual([id, null]);
  });
});

describe("events", () => {
  it("name only what an edit changed", () => {
    const chart = makeChart({ indicators: ["rsi"], data: history.slice(0, 50) });
    let heard: string[] = [];
    for (const event of ["drawingsChange", "indicatorsChange", "panesChange"] as const)
      chart.on(event, () => heard.push(event));
    const id = chart.drawings.add(level(1));
    chart.drawings.update(id, { locked: true });
    expect(heard).toEqual(["drawingsChange", "drawingsChange"]);
    heard = [];
    chart.indicators.add("macd");
    expect(heard).toEqual(["panesChange", "indicatorsChange"]);
    heard = [];
    chart.setMarket({ symbol: "ETH" });
    expect(heard).toEqual(["drawingsChange"]);
  });

  it("no longer reach a listener that was removed while they are told", () => {
    const chart = makeChart();
    const removed = vi.fn();
    const last = vi.fn();
    chart.on("marketChange", () => off());
    const off = chart.on("marketChange", removed);
    chart.on("marketChange", () => chart.destroy());
    chart.on("marketChange", last);
    chart.setMarket({ symbol: "ETH" });
    expect(removed).not.toHaveBeenCalled();
    expect(last).not.toHaveBeenCalled();
  });
});

describe("saved state", () => {
  const plugin: ChartState = {
    version: 1,
    symbol: "ETH",
    timeframe: "4h",
    chartType: "renko-plugin",
    chartTypeOptions: { "renko-plugin": { size: 5 }, line: { width: 3 } },
    scaleMode: "percent",
    colors: { up: "#00ff00" },
    barSpacing: 12.5,
    paneWeights: { main: 2, x: 1 },
    indicators: {
      "": [
        {
          id: "x",
          type: "gone",
          params: { a: 1, b: "two", c: false },
          styles: {
            l: { color: "up", width: 2, dash: "dotted", hidden: true, colors: ["a", "b"] },
          },
          visible: false,
          pane: "own",
          timeframe: "1d",
        },
      ],
    },
    drawings: {
      ETH: [
        {
          id: "d",
          type: "gone-too",
          pane: "main",
          points: [{ time: 5, price: 0.1 }],
          style: { note: "hi" },
          locked: true,
          hidden: true,
        },
      ],
      SOL: [],
    },
  };

  it("survives JSON and another chart, with types nobody registered", () => {
    const restored = makeChart();
    restored.setState(JSON.parse(JSON.stringify(plugin)));
    expect(restored.getState()).toEqual(plugin);
    expect(makeChart({ state: plugin }).getState()).toEqual(plugin);
  });

  it("is reported as changed only by the settings that are part of it", () => {
    const chart = makeChart();
    const changed = vi.fn();
    chart.on("stateChange", changed);
    const before = JSON.stringify(chart.getState());
    chart.setOptions({ grid: false, theme: "dark", locale: "de", formatPrice: String });
    expect(JSON.stringify(chart.getState())).toBe(before);
    expect(changed).not.toHaveBeenCalled();
    chart.setOptions({ chartType: "line" });
    chart.setOptions({ scaleMode: "log" });
    chart.setOptions({ colors: { up: "#0f0" } });
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it("does not stop a chart of an unknown type from changing its settings", () => {
    const chart = makeChart({ state: plugin });
    chart.setOptions({ grid: false });
    expect(chart.settings).toMatchObject({ grid: false, chartType: "renko-plugin" });
    expect(() => chart.setOptions({ chartType: "nope" })).toThrow("nope");
    expect(chart.settings.chartType).toBe("renko-plugin");
  });

  it.each([
    ["state", null],
    ["state.version", { ...plugin, version: 2 }],
    ["state.timeframe", { ...plugin, timeframe: "4 hours" }],
    ["state.symbol", { ...plugin, symbol: undefined }],
    ["state.scaleMode", { ...plugin, scaleMode: "cubic" }],
    ["state.barSpacing", { ...plugin, barSpacing: 0 }],
    ["state.paneWeights.main", { ...plugin, paneWeights: { main: "1" } }],
    [
      "state.indicators.[0].params.a",
      { ...plugin, indicators: { "": [{ ...plugin.indicators[""]![0], params: { a: null } }] } },
    ],
    [
      "state.drawings.ETH[0].points[0].price",
      {
        ...plugin,
        drawings: { ETH: [{ ...plugin.drawings.ETH![0], points: [{ time: 1, price: "2" }] }] },
      },
    ],
  ])("is refused as a whole when %s is wrong", (path, state) => {
    const chart = makeChart({ indicators: ["rsi"], data: history.slice(0, 300) });
    chart.drawings.add(level(1));
    const before = JSON.stringify(chart.getState());
    const range = chart.getVisibleRange();
    const changed = vi.fn();
    for (const event of ["stateChange", "marketChange", "settingsChange", "barsChange"] as const)
      chart.on(event, changed);
    expect(() => chart.setState(state)).toThrow(StateError);
    expect(() => chart.setState(state)).toThrow(`${path} must be`);
    expect(JSON.stringify(chart.getState())).toBe(before);
    expect(chart.getVisibleRange()).toEqual(range);
    expect(chart.history.canUndo).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it("may hold a pane weight a little below 0, as version 0.1.0 could save it", () => {
    const state = { ...plugin, paneWeights: { main: 4.02, x: -0.02 } };
    expect(makeChart({ state }).getState().paneWeights).toEqual({ main: 4.02, x: 0 });
  });

  it("can be used as it is when options of the chart were undefined", () => {
    const options = { colors: { up: undefined }, chartTypeOptions: { line: { width: undefined } } };
    const state = makeChart(options as unknown as ChartOptions).getState();
    expect(makeChart({ state }).getState()).toMatchObject({
      colors: {},
      chartTypeOptions: { line: {} },
    });
  });

  it("changes with the zoom of the user, not with the place in time", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    const changed = vi.fn();
    chart.on("stateChange", changed);
    press(chart, "ArrowLeft");
    chart.fit();
    expect(changed).not.toHaveBeenCalled();
    // What code did to the zoom is told together with the user's next step.
    press(chart, "ArrowLeft");
    expect(changed).toHaveBeenCalledTimes(1);
    press(chart, "ArrowLeft");
    expect(changed).toHaveBeenCalledTimes(1);
    press(chart, "+");
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("keeps bars in view when it is restored at another zoom", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setState({ ...chart.getState(), barSpacing: 200 });
    expect(chart.getVisibleRange()!.from).toBeLessThanOrEqual(at(299));
  });

  it("keeps a zoom that shows all of a long history until its bars are loaded", () => {
    const saved = makeChart({ data: history });
    saved.fit();
    const state = saved.getState();
    expect(state.barSpacing).toBeLessThan(0.2);
    const restored = makeChart({ symbol: "ETH" });
    restored.setState(state);
    restored.setData(history);
    expect(restored.getState().barSpacing).toBe(state.barSpacing);
  });

  it("brings a zoom that no bars could fill back into bounds", async () => {
    const state = { ...makeChart().getState(), barSpacing: 1e-9 };
    expect(makeChart({ state, data: history }).getState().barSpacing).toBeGreaterThan(0.1);
    const { feed } = await openFeed();
    const chart = makeChart({ state, feed });
    feed.requests.at(-1)!.resolve({ bars: history.slice(-1000), hasMore: true });
    await settled();
    expect(chart.getState().barSpacing).toBeGreaterThan(0.01);
    // There are no more than these, and they can fill half of the chart.
    feed.requests.at(-1)!.resolve({ bars: history.slice(-1500, -1000), hasMore: false });
    await settled();
    expect(chart.getState().barSpacing).toBeGreaterThan(400 / 1500);
  });

  it("keeps a strong zoom in a container that is not shown yet, within the usual limits", () => {
    const state = makeChart().getState();
    Object.assign(size, { width: 0, height: 0 });
    const options = { data: history.slice(0, 300) };
    const chart = makeChart({ ...options, state: { ...state, barSpacing: 150 } });
    const extreme = makeChart({ ...options, state: { ...state, barSpacing: 5000 } });
    resized(856, 426);
    expect(chart.getState().barSpacing).toBe(150);
    expect(extreme.getState().barSpacing).toBe(200);
  });
});

describe("the visible range", () => {
  const range = { from: at(100), to: at(180) };

  it("is what was asked for", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setVisibleRange(range);
    expect(chart.getVisibleRange()!.from).toBeCloseTo(range.from);
    expect(chart.getVisibleRange()!.to).toBeCloseTo(range.to);
  });

  it("stays whole when the room for it changes, until something else moves the view", () => {
    const wide = (chart: Chart) => {
      const { from, to } = chart.getVisibleRange()!;
      return [from, to].map((time) => Math.round((time - START) / HOUR));
    };
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setVisibleRange({ from: at(100), to: at(200) });
    resized(800, 426);
    expect(wide(chart)).toEqual([100, 200]);
    // Older bars and a new one do not move it, so it is still what was asked for.
    chart.setData(history.slice(0, 301));
    resized(700, 426);
    expect(wide(chart)).toEqual([100, 200]);
    chart.zoom(2);
    const [, right] = wide(chart);
    resized(600, 426);
    expect(wide(chart)[1]).toBe(right);
    expect(wide(chart)[0]).toBeGreaterThan(125);
  });

  it("stays whole when older bars were loaded before the room for it changed", async () => {
    const { chart, serve } = await openFeed();
    const range = { from: at(4100), to: at(4200) };
    chart.setVisibleRange(range);
    await serve();
    resized(700, 426);
    const { from, to } = chart.getVisibleRange()!;
    expect(from).toBeCloseTo(range.from, -4);
    expect(to).toBeCloseTo(range.to, -4);
  });

  it("comes back whole after a squeeze that leaves no room for bars", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setVisibleRange(range);
    const { barSpacing } = chart.getState();
    resized(20, 426);
    expect(chart.getState().barSpacing).toBe(barSpacing);
    resized(856, 426);
    expect(chart.getVisibleRange()!.from).toBeCloseTo(range.from);
    expect(chart.getVisibleRange()!.to).toBeCloseTo(range.to);
  });

  it("starts with the usual room at the newest bar in a container that is not shown yet", () => {
    const usual = makeChart({ data: history.slice(0, 300) }).getVisibleRange();
    Object.assign(size, { width: 0, height: 0 });
    const chart = makeChart({ data: history.slice(0, 300) });
    resized(856, 426);
    expect(chart.getVisibleRange()).toEqual(usual);
  });

  it("holds a single bar as a whole after a jump back to it", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setData(history.slice(0, 1));
    const view = chart.paneView()!;
    expect(view.x(at(0))).toBeGreaterThanOrEqual((view.x(at(1)) - view.x(at(0))) / 2);
  });

  it("waits for data", () => {
    const chart = makeChart();
    expect(chart.getVisibleRange()).toBeNull();
    chart.setVisibleRange(range);
    chart.setData(history.slice(0, 300));
    expect(chart.getVisibleRange()!.from).toBeCloseTo(range.from);
  });

  it("waits for a size", () => {
    size.width = 0;
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setVisibleRange(range);
    resized(600, 300);
    expect(chart.getVisibleRange()!.from).toBeCloseTo(range.from);
    expect(chart.getVisibleRange()!.to).toBeCloseTo(range.to);
  });

  it.each<[string, (chart: Chart) => void]>([
    ["setVisibleRange", (chart) => chart.setVisibleRange({ from: NaN, to: at(5) })],
    ["scrollTo", (chart) => chart.scrollTo(NaN)],
    ["zoom", (chart) => chart.zoom(NaN)],
  ])("cannot be broken by %s without a number, and the data still arrives", (name, call) => {
    const chart = makeChart();
    expect(() => call(chart)).toThrow(RangeError);
    expect(() => call(chart)).toThrow(name);
    chart.setData(history.slice(0, 300));
    expect(chart.status.kind).toBe("ready");
  });

  it("can be set by whoever hears that the market changed", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.on("marketChange", () => chart.setVisibleRange(range));
    chart.setMarket({ symbol: "ETH" });
    chart.setData(history.slice(50, 400));
    expect(chart.getVisibleRange()!.from).toBeCloseTo(range.from);
    expect(chart.getVisibleRange()!.to).toBeCloseTo(range.to);
  });

  it("is loaded from the feed when it lies before the first bar", async () => {
    const { chart, serve } = await openFeed();
    const wanted = { from: at(1500), to: at(1600) };
    chart.setVisibleRange(wanted);
    await serve();
    expect(chart.getVisibleRange()!.from).toBeCloseTo(wanted.from);
    expect(chart.getVisibleRange()!.to).toBeCloseTo(wanted.to);
    expect(chart.bars.length).toBe(4000);
  });

  it("does not load all of history for a range that starts in 1970", async () => {
    const { chart, feed, serve } = await openFeed();
    chart.setVisibleRange({ from: 0, to: at(4999) });
    await serve();
    expect(feed.requests.length).toBeLessThanOrEqual(3);
    expect(chart.getVisibleRange()!.to).toBeCloseTo(at(4999));
  });

  it("survives a visit behind another element", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setVisibleRange(range);
    resized(0, 0);
    resized(856, 426);
    expect(chart.getVisibleRange()!.from).toBeCloseTo(range.from);
  });

  it("does not end before it starts in a chart that is narrower than a bar", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.zoom(100);
    resized(70, 300);
    const { from, to } = chart.getVisibleRange()!;
    expect(to).toBeGreaterThanOrEqual(from);
  });

  it("fills a chart whose container was still opening when all bars were asked for", () => {
    size.width = 60;
    const chart = makeChart({ data: history.slice(0, 1000) });
    chart.fit();
    resized(1200, 300);
    const { from, to } = chart.getVisibleRange()!;
    expect((to - from) / HOUR).toBeLessThan(1400);
  });

  it.each([1, 3])("holds all of %d bars", (count) => {
    const chart = makeChart({ data: history.slice(0, count) });
    chart.fit();
    const { from, to } = chart.getVisibleRange()!;
    expect(from).toBeLessThanOrEqual(at(0));
    expect(to).toBeGreaterThanOrEqual(at(count - 1));
  });

  it("is null without bars, and nothing breaks", () => {
    const chart = makeChart({ data: [], indicators: ["ema", "macd", "vwap", "ichimoku"] });
    chart.fit();
    chart.zoom(2);
    chart.setCrosshair({ time: START });
    chart.flush();
    expect(chart.getVisibleRange()).toBeNull();
    expect(chart.paneView()!.timeAt(10)).toBeNaN();
    expect(chart.status.kind).toBe("ready");
  });
});

describe("paging", () => {
  it("fills the view when it is zoomed out and then stops", async () => {
    const { chart, feed, serve } = await openFeed();
    chart.fit();
    await serve();
    const loaded = feed.requests.length;
    expect(chart.bars.length).toBeGreaterThan(1000);
    expect(loaded).toBeLessThan(6);
    chart.flush();
    await settled();
    expect(feed.requests.length).toBe(loaded);
  });

  it("ends while the user goes on zooming out, but not before a range that was asked for", async () => {
    const newest = START + 100_000 * HOUR;
    const getBars = vi.fn<Datafeed["getBars"]>(async ({ before = newest, limit }) => ({
      bars: makeBars(limit, before - limit * HOUR),
      hasMore: true,
    }));
    const chart = makeChart({ feed: { getBars } });
    const load = async () => {
      for (let i = 0; i < 40; i += 1) await settled();
    };
    await load();
    for (let i = 0; i < 40 && chart.bars.length < 12_000; i += 1) {
      chart.zoom(0.7);
      chart.scrollToEnd();
      await load();
    }
    expect(chart.bars.length).toBeGreaterThanOrEqual(10_000);
    expect(chart.bars.length).toBeLessThan(12_000);
    chart.setVisibleRange({ from: newest - 30_000 * HOUR, to: newest - HOUR });
    await load();
    expect(chart.bars.length).toBeGreaterThanOrEqual(30_000);
  });

  it("does not move the picture when older bars arrive", async () => {
    const { chart, serve } = await openFeed();
    chart.scrollTo(at(4080), "right");
    const before = chart.getVisibleRange();
    await serve();
    expect(chart.bars.length).toBeGreaterThan(1000);
    expect(chart.getVisibleRange()).toEqual(before);
  });
});

describe("live bars", () => {
  it("move the view along only while the last bar is in it", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    const { to } = chart.getVisibleRange()!;
    chart.updateBar(history[300]!);
    expect(chart.getVisibleRange()!.to).toBe(to + HOUR);
    chart.scrollTo(at(100));
    const reading = chart.getVisibleRange();
    chart.updateBar(history[301]!);
    expect(chart.getVisibleRange()).toEqual(reading);
  });
});

describe("replacing the data", () => {
  const replay = () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setVisibleRange({ from: at(100), to: at(199) });
    return { chart, range: chart.getVisibleRange() };
  };

  it("keeps the view still when a replay steps forward and back", () => {
    const { chart, range } = replay();
    for (const count of [301, 340, 250, 210, 260]) {
      chart.setData(history.slice(0, count));
      expect(chart.getVisibleRange()).toEqual(range);
    }
  });

  it("keeps the view still when bars are added or dropped at the start", () => {
    const chart = makeChart({ data: history.slice(200, 500) });
    chart.setVisibleRange({ from: at(300), to: at(399) });
    const range = chart.getVisibleRange();
    chart.setData(history.slice(0, 500));
    expect(chart.getVisibleRange()).toEqual(range);
    chart.setData(history.slice(150, 500));
    expect(chart.getVisibleRange()).toEqual(range);
  });

  it("follows a window that always holds the latest bars", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    const { to } = chart.getVisibleRange()!;
    for (let step = 1; step <= 20; step += 1) chart.setData(history.slice(step, 300 + step));
    expect(chart.getVisibleRange()!.to).toBe(to + 20 * HOUR);
  });

  it("can start again from the first bar and grow back", () => {
    const chart = makeChart({ data: history.slice(0, 300) });
    chart.setData(history.slice(0, 1));
    expect(chart.getVisibleRange()!.to).toBeGreaterThan(at(0));
    for (let count = 2; count <= 300; count += 1) {
      chart.setData(history.slice(0, count));
      const { from, to } = chart.getVisibleRange()!;
      expect(from).toBeLessThan(at(count - 1));
      expect(to).toBeGreaterThanOrEqual(at(count - 1));
    }
  });

  it("starts over at the end for unrelated bars", () => {
    const { chart } = replay();
    chart.setData(makeBars(300, START + 5 * MINUTE));
    expect(chart.getVisibleRange()!.to).toBeGreaterThan(at(299));
  });
});

describe("prices", () => {
  it("get the decimals of the bars that a replay adds", () => {
    const fine = history.slice(0, 50).map((bar) => ({ ...bar, close: bar.close + 0.0125 }));
    const chart = makeChart({ data: history.slice(0, 1) });
    expect(chart.formatPrice(100)).toBe("100.00");
    chart.setData(fine);
    expect(chart.formatPrice(100)).toBe("100.0000");
  });

  it("get the decimals of the last bar while it is still changing", () => {
    const chart = makeChart({ data: history.slice(0, 1) });
    chart.updateBar({ ...history[0]!, close: 100.0125 });
    expect(chart.formatPrice(100)).toBe("100.0000");
  });

  it("can be read from a pane that has no room", () => {
    const chart = makeChart({ data: history.slice(0, 50) });
    resized(856, 20);
    expect(chart.paneView()!.priceAt(0)).not.toBeNaN();
  });
});

describe("dates in the exchange's time zone", () => {
  const newYork = (options: ChartOptions) =>
    makeChart({ exchangeTimezone: "America/New_York", ...options });

  it("name every day and month once past the last bar when the clocks change", () => {
    const ahead = (timeframe: Timeframe, last: number) => {
      const view = newYork({ timeframe, data: makeBars(1, last) }).paneView()!;
      const spacing = view.x(last) - view.x(last - 1);
      return [1, 2, 3].map((i) =>
        new Date(view.timeAt(view.x(last) + i * spacing)).toISOString().slice(0, 13),
      );
    };
    expect(ahead("1d", Date.UTC(2026, 9, 31, 4))).toEqual([
      "2026-11-01T04",
      "2026-11-02T05",
      "2026-11-03T05",
    ]);
    expect(ahead("1M", Date.UTC(2026, 9, 1, 4))).toEqual([
      "2026-11-01T04",
      "2026-12-01T05",
      "2027-01-01T05",
    ]);
  });

  it("follow the feed once it has named its zone", async () => {
    const last = Date.UTC(2026, 9, 31, 4);
    const chart = makeChart({
      timeframe: "1d",
      feed: {
        getBars: async () => ({ bars: makeBars(1, last), hasMore: false }),
        resolveSymbol: async (symbol) => ({ symbol, timezone: "America/New_York" }),
      },
    });
    await settled();
    const view = chart.paneView()!;
    expect(view.indexOf(Date.UTC(2026, 10, 2, 4))).toBe(1);
    expect(view.indexOf(Date.UTC(2026, 10, 2, 5))).toBe(2);
  });
});

describe("an exchange without a time zone", () => {
  it("counts days in the zone of the chart", async () => {
    const midnight = Date.UTC(2026, 9, 31, 4);
    const chart = makeChart({
      timeframe: "1d",
      exchangeTimezone: "America/New_York",
      feed: {
        getBars: async () => ({ bars: makeBars(1, midnight), hasMore: false }),
        resolveSymbol: async (symbol) => ({ symbol, timezone: "" }),
      },
    });
    const errors = vi.fn();
    chart.on("error", errors);
    await settled();
    expect(errors).not.toHaveBeenCalled();
    expect(chart.paneView()!.indexOf(Date.UTC(2026, 10, 2, 4))).toBe(1);
  });
});

describe("the crosshair set by code", () => {
  it("reports the price it was given, whatever prices the last frame showed", () => {
    const chart = makeChart({ data: history.slice(0, 50) });
    const seen = vi.fn();
    chart.on("crosshair", seen);
    chart.setCrosshair({ time: at(10), price: 123.4 });
    expect(seen.mock.lastCall![0]).toMatchObject({ time: at(10), price: 123.4, pane: "main" });
    expect(() => chart.setCrosshair({ time: NaN })).toThrow("setCrosshair needs");
    expect(() => chart.setCrosshair({ time: at(10), price: NaN })).toThrow("setCrosshair needs");
  });
});

describe("the crosshair of a daily chart", () => {
  it("shows on the first bar of that day in a chart of trading hours", () => {
    const opens = START + 9 * HOUR;
    const chart = makeChart({ data: [...makeBars(7, opens), ...makeBars(7, opens + 24 * HOUR)] });
    const seen = vi.fn();
    chart.on("crosshair", seen);
    chart.setCrosshair({ time: START + 24 * HOUR });
    expect(seen.mock.lastCall![0]).toMatchObject({ time: opens + 24 * HOUR });
  });
});

describe("options that make no sense", () => {
  it.each([
    ["Mars/Base", { timezone: "Mars/Base" }],
    ["NYSE", { exchangeTimezone: "NYSE" }],
    ["en_US", { locale: "en_US" }],
    ["price format", { priceFormat: { precision: 2, minMove: 0 } }],
  ])("are refused, such as %s, and leave the chart as it was", (name, options) => {
    const chart = makeChart({ data: history.slice(0, 50) });
    const before = { ...chart.settings };
    expect(() => chart.setOptions(options)).toThrow(name);
    expect(chart.settings).toEqual(before);
    expect(() => makeChart(options)).toThrow(name);
  });

  it("leave no empty chart in the page", () => {
    const wrong = { version: 7 } as unknown as ChartState;
    expect(() => makeChart({ state: wrong })).toThrow(StateError);
    expect(() => makeChart({ indicators: ["nope"] })).toThrow("nope");
    expect(document.querySelector(".svechka")).toBeNull();
  });
});

describe("plugins that fail", () => {
  it("are reported and leave the chart usable", () => {
    const chart = makeChart();
    const errors: string[] = [];
    chart.on("error", ({ message }) => errors.push(message));
    chart.indicators.add("always-throws");
    chart.setData(history.slice(0, 50));
    errors.length = 0;
    for (let i = 0; i < 5; i += 1) chart.flush();
    chart.updateBar(history[50]!);
    chart.indicators.computed();
    chart.indicators.computed();
    expect(errors).toEqual(['Indicator "always-throws" failed']);
    expect(chart.bars).toHaveLength(51);
  });

  it("are heard by whoever listens right after the chart was made", async () => {
    const wrong = { ...history[0]!, close: NaN };
    const chart = makeChart({
      data: [wrong, ...history.slice(1, 50)],
      indicators: ["always-throws"],
    });
    const errors: string[] = [];
    chart.on("error", ({ message }) => errors.push(message));
    expect(errors).toEqual([]);
    await settled();
    expect(errors).toContain("Ignored 1 bars with invalid values");
    expect(errors).toContain('Indicator "always-throws" failed');
    errors.length = 0;
    chart.updateBar(wrong);
    expect(errors).toEqual(["Ignored 1 bars with invalid values"]);
  });
});

describe("changing the market", () => {
  it("refuses a timeframe that makes no sense and stays where it is", () => {
    const chart = makeChart({ data: history.slice(0, 10) });
    expect(() => chart.setMarket({ symbol: "ETH", timeframe: "often" as Timeframe })).toThrow(
      "often",
    );
    expect(chart.symbol).toBe("BTC");
    expect(chart.bars).toHaveLength(10);
  });

  it("asks for nothing any more once the chart is gone", async () => {
    const { chart, feed } = await openFeed();
    chart.destroy();
    chart.reload();
    chart.setMarket({ symbol: "ETH" });
    expect(feed.requests).toHaveLength(1);
  });

  it("unsubscribes on every way out", async () => {
    const { chart, feed } = await openFeed();
    chart.setMarket({ timeframe: "4h" });
    expect(feed.subscriptions[0]!.active).toBe(false);
    feed.requests.at(-1)!.resolve({ bars: history.slice(-10), hasMore: false });
    await settled();
    chart.setFeed(null);
    expect(feed.subscriptions[1]!.active).toBe(false);
    expect(chart.bars).toEqual([]);
    chart.setFeed(feed);
    feed.requests.at(-1)!.resolve({ bars: history.slice(-10), hasMore: false });
    await settled();
    chart.destroy();
    expect(feed.subscriptions.map(({ active }) => active)).toEqual([false, false, false]);
  });
});
