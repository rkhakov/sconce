// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Chart } from "../src/chart/chart";
import { ChartLayout, type LayoutOptions, type LayoutState } from "../src/layout/layout";
import { StateError } from "../src/state/parse";
import type { Datafeed } from "../src/types";
import { timeframeMs } from "../src/data/timeframe";
import { Workspace } from "../src/ui/workspace";
import { useDom } from "./dom";
import { DAY, HOUR, makeBars, settled } from "./helpers";

useDom();

const layouts: ChartLayout[] = [];
afterEach(() => {
  for (const layout of layouts.splice(0)) layout.destroy();
});
const makeLayout = (options: LayoutOptions = {}) => {
  const layout = new ChartLayout(document.body, options);
  layouts.push(layout);
  return layout;
};

const NOW = Date.UTC(2026, 0, 5);
/** Endless history in every timeframe, answered at once. */
const createFeed = () => {
  const getBars = vi.fn<Datafeed["getBars"]>(async ({ timeframe, before = NOW, limit }) => {
    const step = timeframeMs(timeframe);
    const last = Math.ceil(before / step) * step - step;
    return { bars: makeBars(limit, last - (limit - 1) * step, step), hasMore: true };
  });
  return { getBars };
};
const calm = async () => {
  for (let i = 0; i < 40; i += 1) await settled();
};
const end = (chart: Chart) => chart.getVisibleRange()!.to;
const symbols = (layout: ChartLayout) => layout.charts.map(({ symbol }) => symbol);

/** As if the pointer entered the chart. */
const enter = (chart: Chart) =>
  chart.element.parentElement!.dispatchEvent(new Event("pointerenter"));

describe("grids", () => {
  it("remember charts that no longer fit and bring them back", () => {
    const layout = makeLayout({
      layout: "4",
      charts: ["A", "B", "C", "D"].map((symbol) => ({ symbol })),
    });
    layout.charts[3]!.drawings.add({ type: "horizontalLine", points: [{ time: 1, price: 2 }] });
    layout.setLayout("2h");
    expect(symbols(layout)).toEqual(["A", "B"]);
    layout.charts[1]!.setMarket({ symbol: "B2" });
    layout.setLayout("1");
    layout.setLayout("6");
    expect(symbols(layout)).toEqual(["A", "B2", "C", "D", "A", "A"]);
    expect(layout.charts[3]!.drawings.list).toHaveLength(1);
  });

  it("always have an active chart, also for those who hear about the change first", () => {
    const layout = makeLayout({ layout: "4" });
    layout.setActive(3);
    const seen: unknown[] = [];
    layout.on("activeChange", (chart) => seen.push(chart === layout.charts[0]));
    layout.on("chartsChange", (charts) => seen.push(charts.includes(layout.active)));
    layout.setLayout("1");
    expect(seen).toEqual([true, true]);
  });

  it("run the hook of every chart and its cleanup once", () => {
    const cleanup = vi.fn();
    const onChart = vi.fn(() => cleanup);
    const layout = new ChartLayout(document.body, { layout: "4", onChart });
    expect(onChart).toHaveBeenCalledTimes(4);
    layout.setLayout("2h");
    expect(cleanup).toHaveBeenCalledTimes(2);
    layout.destroy();
    expect(cleanup).toHaveBeenCalledTimes(4);
  });

  it("can give all the room to one chart", () => {
    const layout = makeLayout({ layout: "4" });
    layout.maximize(2);
    expect(layout.maximized).toBe(true);
    expect(layout.active).toBe(layout.charts[2]);
    layout.maximize(null);
    expect(layout.maximized).toBe(false);
    layout.setLayout("1");
    layout.maximize(0);
    expect(layout.maximized).toBe(false);
  });
});

describe("a layout with a wrong option", () => {
  it("is refused and leaves no chart behind that listens to its feed", async () => {
    let subscribed = 0;
    const feed: Datafeed = {
      getBars: async () => ({ bars: makeBars(10), hasMore: false }),
      subscribe: () => {
        subscribed += 1;
        return () => void (subscribed -= 1);
      },
    };
    const options: LayoutOptions = {
      layout: "2h",
      chart: { feed, symbol: "BTC" },
      charts: [{}, { indicators: ["nope"] }],
    };
    for (const create of [
      () => new ChartLayout(document.body, options),
      () => new Workspace(document.body, options),
    ]) {
      expect(create).toThrow("nope");
      await settled();
      expect(subscribed).toBe(0);
      expect(document.querySelector(".svechka, .svechka-layout, .svechka-ui")).toBeNull();
    }
  });
});

describe("the active chart", () => {
  it("is the last one that was pressed or focused", () => {
    const layout = makeLayout({ layout: "3h" });
    const heard = vi.fn();
    layout.on("activeChange", heard);
    layout.charts[2]!.element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(layout.active).toBe(layout.charts[2]);
    layout.charts[1]!.element.dispatchEvent(new Event("focusin", { bubbles: true }));
    expect(layout.active).toBe(layout.charts[1]);
    layout.setActive(1);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe("saved layouts", () => {
  const saved = (layout: "1" | "2h" | "4" | "9", count: number) =>
    makeLayout({
      layout,
      charts: Array.from({ length: count }, (_, i) => ({ symbol: `${layout}-${i}` })),
      sync: { crosshair: true },
    }).getState();

  it.each([
    ["1", "4"],
    ["4", "1"],
    ["4", "9"],
    ["9", "2h"],
    ["2h", "2h"],
  ] as const)("open over another grid without a trace of it: %s to %s", (from, to) => {
    const state: LayoutState = { ...saved(to, 9), active: 0 };
    const parked = makeLayout({ state: saved("9", 9) });
    parked.setLayout(from);
    parked.setState(JSON.parse(JSON.stringify(state)));
    expect(parked.getState()).toEqual(state);
    expect(symbols(parked)).toEqual(
      state.charts.map(({ symbol }) => symbol).slice(0, parked.charts.length),
    );
  });

  it("keep charts that their grid has no room for", () => {
    const layout = makeLayout({ layout: "9" });
    layout.setState({ ...saved("4", 4), layout: "1", active: 0 });
    layout.setLayout("4");
    expect(symbols(layout)).toEqual(["4-0", "4-1", "4-2", "4-3"]);
  });

  const four = (): LayoutState => saved("4", 4);
  it.each([
    ["state.layout", () => ({ ...four(), layout: "5" })],
    ["state.active", () => ({ ...four(), active: 4 })],
    ["state.sync.time", () => ({ ...four(), sync: { crosshair: true } })],
    [
      "state.charts[1].symbol",
      () => ({ ...four(), charts: [four().charts[0], { ...four().charts[1], symbol: 5 }] }),
    ],
  ])("are refused as a whole when %s is wrong", (path, broken) => {
    const layout = makeLayout({ layout: "2h", charts: [{ symbol: "A" }, { symbol: "B" }] });
    const before = JSON.stringify(layout.getState());
    expect(() => layout.setState(broken())).toThrow(StateError);
    expect(() => layout.setState(broken())).toThrow(path);
    expect(JSON.stringify(layout.getState())).toBe(before);
  });
});

describe("synchronized charts", () => {
  it("share the symbol and the timeframe when asked to", async () => {
    const layout = makeLayout({
      layout: "3h",
      chart: { timeframe: "1d" },
      charts: [{ symbol: "A", timeframe: "1h" }, { symbol: "B" }, { symbol: "C" }],
    });
    const changes = vi.fn();
    for (const chart of layout.charts) chart.on("marketChange", changes);
    layout.setSync({ symbol: true });
    expect(symbols(layout)).toEqual(["A", "A", "A"]);
    expect(layout.charts.map(({ timeframe }) => timeframe)).toEqual(["1h", "1h", "1h"]);
    changes.mockClear();
    layout.charts[2]!.setMarket({ symbol: "D", timeframe: "1w" });
    expect(symbols(layout)).toEqual(["D", "D", "D"]);
    expect(layout.charts.map(({ timeframe }) => timeframe)).toEqual(["1h", "1h", "1w"]);
    expect(changes).toHaveBeenCalledTimes(3);
  });

  it("share them with charts that come back into the grid", () => {
    const layout = makeLayout({
      layout: "2h",
      chart: { symbol: "A", timeframe: "1d" },
      sync: { symbol: true, timeframe: true },
    });
    layout.setLayout("1");
    layout.active.setMarket({ symbol: "B", timeframe: "1h" });
    layout.setLayout("2h");
    expect(layout.charts.map(({ symbol, timeframe }) => `${symbol} ${timeframe}`)).toEqual([
      "B 1h",
      "B 1h",
    ]);
  });

  it("load nothing for the market that a chart had before it left", async () => {
    const feed = createFeed();
    const layout = makeLayout({
      layout: "2h",
      chart: { feed, symbol: "A" },
      sync: { symbol: true },
    });
    layout.setLayout("1");
    layout.active.setMarket({ symbol: "B" });
    feed.getBars.mockClear();
    layout.setLayout("2h");
    await calm();
    expect(new Set(feed.getBars.mock.calls.map(([{ symbol }]) => symbol))).toEqual(new Set(["B"]));
  });

  it("leave a chart alone that went away while the others were changed", async () => {
    const feed = createFeed();
    const layout = makeLayout({
      layout: "3h",
      chart: { feed, symbol: "A" },
      sync: { symbol: true },
    });
    layout.charts[1]!.on("marketChange", () => layout.setLayout("1"));
    feed.getBars.mockClear();
    layout.active.setMarket({ symbol: "B" });
    await calm();
    // One for the active chart and one for the second, which heard of it before it went.
    expect(feed.getBars).toHaveBeenCalledTimes(2);
  });

  it("show the crosshair at the same time, with a price only where it means the same", () => {
    const data = makeBars(200);
    const layout = makeLayout({
      layout: "3h",
      chart: { data },
      charts: [{ symbol: "A" }, { symbol: "A" }, { symbol: "B" }],
      sync: { crosshair: true },
    });
    const seen: unknown[] = [];
    layout.charts.forEach((chart, i) => {
      chart.fit();
      chart.on("crosshair", (event) => seen.push([i, event && [event.time, event.price !== null]]));
    });
    const { time } = data[100]!;
    layout.charts[0]!.setCrosshair({ time, price: 0.5 });
    expect(seen).toEqual([
      [1, [time, true]],
      [2, [time, false]],
      [0, [time, true]],
    ]);
    layout.charts[0]!.setCrosshair(null);
    expect(seen.slice(3)).toEqual([
      [1, null],
      [2, null],
      [0, null],
    ]);
  });

  it("show the same range on the same timeframe and end together on others", async () => {
    const layout = makeLayout({
      layout: "3h",
      chart: { feed: createFeed(), symbol: "A" },
      charts: [{ timeframe: "4h" }, { timeframe: "4h" }, { timeframe: "1h" }],
      sync: { time: true },
    });
    await calm();
    const [first, second, third] = layout.charts as [Chart, Chart, Chart];
    first.setVisibleRange({ from: NOW - 200 * DAY, to: NOW - 180 * DAY });
    await calm();
    expect(second.getVisibleRange()).toEqual(first.getVisibleRange());
    // 180 days are 4,320 hourly bars, more than the first pages hold.
    expect(Math.abs(end(third) - end(first))).toBeLessThanOrEqual(4 * HOUR);
  });

  it("show the newest bars together, however long the bars are", async () => {
    const layout = makeLayout({
      layout: "2h",
      chart: { feed: createFeed(), symbol: "A" },
      charts: [{ timeframe: "1d" }, { timeframe: "5m" }],
      sync: { time: true },
    });
    await calm();
    const minutes = layout.charts[1]!;
    const newest = minutes.bars.at(-1)!.time;
    const { from, to } = minutes.getVisibleRange()!;
    expect(to).toBeGreaterThan(newest);
    expect((newest - from) / (to - from)).toBeGreaterThan(0.8);
  });

  it("catch up when their data arrives after the others", async () => {
    const layout = makeLayout({
      layout: "2h",
      chart: { feed: createFeed(), symbol: "A", timeframe: "4h" },
      sync: { time: true },
    });
    await calm();
    const [first, second] = layout.charts as [Chart, Chart];
    first.setVisibleRange({ from: NOW - 50 * DAY, to: NOW - 40 * DAY });
    second.setMarket({ symbol: "B" });
    await calm();
    expect(second.getVisibleRange()).toEqual(first.getVisibleRange());
  });

  it("do not load years of minutes to follow a weekly chart", async () => {
    const feed = createFeed();
    const layout = makeLayout({
      layout: "2h",
      chart: { feed, symbol: "A" },
      charts: [{ timeframe: "1w" }, { timeframe: "1m" }],
      sync: { time: true },
    });
    await calm();
    feed.getBars.mockClear();
    const [weekly, minutes] = layout.charts as [Chart, Chart];
    for (let year = 1; year <= 10; year += 1) {
      weekly.scrollTo(NOW - year * 365 * DAY);
      await calm();
    }
    const requested = feed.getBars.mock.calls.map(([{ timeframe }]) => timeframe);
    expect(requested.filter((timeframe) => timeframe === "1m").length).toBeLessThanOrEqual(2);
    expect(requested.length).toBeLessThanOrEqual(6);
    expect(end(minutes)).toBeGreaterThan(NOW - 2 * DAY);
  });

  it("only follow the chart under the pointer", async () => {
    const layout = makeLayout({
      layout: "2h",
      chart: { feed: createFeed(), symbol: "A", timeframe: "4h" },
      sync: { time: true },
    });
    await calm();
    const [first, second] = layout.charts as [Chart, Chart];
    const before = first.getVisibleRange();
    second.scrollTo(NOW - 30 * DAY);
    expect(first.getVisibleRange()).toEqual(before);
    enter(second);
    second.scrollTo(NOW - 60 * DAY);
    expect(first.getVisibleRange()).toEqual(second.getVisibleRange());
  });

  it("follow the keyboard and the wheel, wherever the pointer entered last", async () => {
    const layout = makeLayout({
      layout: "2h",
      chart: { feed: createFeed(), symbol: "A", timeframe: "4h" },
      sync: { time: true },
    });
    await calm();
    const [first, second] = layout.charts as [Chart, Chart];
    const move = (chart: Chart, event: Event) => {
      const before = chart.getVisibleRange();
      chart.element.querySelector(".svechka-surface")!.dispatchEvent(event);
      expect(chart.getVisibleRange()).not.toEqual(before);
    };
    enter(second);
    move(first, new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(second.getVisibleRange()).toEqual(first.getVisibleRange());
    move(second, new WheelEvent("wheel", { deltaY: 100, bubbles: true }));
    expect(first.getVisibleRange()).toEqual(second.getVisibleRange());
  });
});
