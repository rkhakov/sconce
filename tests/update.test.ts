// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { ChartOptions, Marker } from "../src";
import { updateChart } from "../src/update";
import { makeChart, useDom } from "./dom";
import { makeBars, ManualFeed, settled } from "./helpers";

useDom();

const asked = (feed: ManualFeed) =>
  feed.requests.map(({ symbol, timeframe }) => `${symbol} ${timeframe}`);

describe("Changing the options of a chart", () => {
  it("shows the new bars when the symbol and the bars change together", () => {
    const before = { symbol: "BTC", data: makeBars(300) };
    const chart = makeChart(before);
    updateChart(chart, before, { symbol: "ETH", data: makeBars(200) });
    expect(chart.symbol).toBe("ETH");
    expect(chart.bars).toHaveLength(200);
    expect(chart.status.kind).toBe("ready");
  });

  it("never shows the bars of the old symbol under the new one", () => {
    const before = { symbol: "BTC", data: makeBars(300) };
    const chart = makeChart(before);
    updateChart(chart, before, { ...before, symbol: "ETH" });
    expect(chart.bars).toHaveLength(0);
    expect(chart.status.kind).toBe("idle");
  });

  it("empties the chart when the bars are taken away", () => {
    const before = { symbol: "BTC", data: makeBars(300) };
    const chart = makeChart(before);
    updateChart(chart, before, { symbol: "BTC" });
    expect(chart.bars).toHaveLength(0);
    expect(chart.status.kind).toBe("idle");
  });

  it("keeps what the user changed when something else changes", () => {
    const before: ChartOptions = { symbol: "BTC", timeframe: "1d", chartType: "candles" };
    const chart = makeChart(before);
    chart.setMarket({ timeframe: "4h" });
    chart.setOptions({ chartType: "line" });
    updateChart(chart, before, { ...before, symbol: "ETH", theme: "dark" });
    expect(chart.settings.theme).toBe("dark");
    expect(chart.symbol).toBe("ETH");
    expect(chart.timeframe).toBe("4h");
    expect(chart.settings.chartType).toBe("line");
  });

  it("returns every setting to its default when its option is removed", () => {
    const before: ChartOptions = {
      chartType: "line",
      scaleMode: "log",
      theme: "dark",
      colors: { up: "#0000ff" },
      timezone: "Asia/Tokyo",
      exchangeTimezone: "America/New_York",
      locale: "de",
      priceFormat: { precision: 4, minMove: 0.0001 },
      formatPrice: String,
      crosshair: "hidden",
      grid: false,
      lastPriceLine: false,
      wheelZoom: false,
    };
    const defaults = makeChart().settings;
    expect(Object.keys(before).sort()).toEqual(Object.keys(defaults).sort());
    const chart = makeChart(before);
    updateChart(chart, before, {});
    expect(chart.settings).toEqual(defaults);
  });

  it("does nothing for options that were only written again", () => {
    const { getBars } = new ManualFeed();
    const options = (up = "#0000ff"): ChartOptions => ({
      feed: { getBars },
      colors: { up },
      priceFormat: { precision: 2, minMove: 0.01 },
    });
    const chart = makeChart({ ...options(), symbol: "" });
    const events: string[] = [];
    chart.on("settingsChange", () => events.push("settings"));
    chart.on("statusChange", () => events.push("status"));
    updateChart(chart, options(), options());
    expect(events).toEqual([]);
    updateChart(chart, options(), options("#ff0000"));
    expect(chart.settings.colors.up).toBe("#ff0000");
  });

  it("asks only the new feed for the new symbol", async () => {
    const [old, fresh] = [new ManualFeed(), new ManualFeed()];
    const before: ChartOptions = { symbol: "BTC", timeframe: "1d", feed: old };
    const chart = makeChart(before);
    updateChart(chart, before, { symbol: "ETH", timeframe: "1h", feed: fresh });
    expect(asked(old)).toEqual(["BTC 1d"]);
    expect(asked(fresh)).toEqual(["ETH 1h"]);
    fresh.requests[0]!.resolve({ bars: makeBars(200), hasMore: false });
    await settled();
    expect(chart.bars).toHaveLength(200);
  });

  it("falls back to the given bars when the feed is removed", () => {
    const data = makeBars(300);
    const before: ChartOptions = { symbol: "BTC", feed: new ManualFeed(), data };
    const chart = makeChart(before);
    expect(chart.bars).toHaveLength(0);
    updateChart(chart, before, { symbol: "BTC", data });
    expect(chart.bars).toHaveLength(300);
  });

  it("replaces markers", () => {
    const data = makeBars(300);
    const marker = (id: string, bar: number): Marker => ({
      id,
      time: data[bar]!.time,
      position: "above",
      shape: "circle",
      color: "accent",
    });
    const before: ChartOptions = { data, markers: [marker("old", 50)] };
    const chart = makeChart(before);
    updateChart(chart, before, { data, markers: [marker("new", 150)] });
    const start = chart.getVisibleRange()!;
    chart.scrollToMarker("old");
    expect(chart.getVisibleRange()).toEqual(start);
    chart.scrollToMarker("new");
    const { from, to } = chart.getVisibleRange()!;
    expect(from).toBeLessThan(data[150]!.time);
    expect(to).toBeGreaterThan(data[150]!.time);
    expect(to).toBeLessThan(start.to);
  });

  it("adds, replaces and removes overlays by name", () => {
    const canvas: object = new Proxy(
      { measureText: () => ({ width: 40 }) },
      { get: (target, key) => Reflect.get(target, key) ?? (() => canvas), set: () => true },
    );
    HTMLCanvasElement.prototype.getContext = (() => canvas) as never;
    const painted = new Set<string>();
    const paint = (name: string) => () => {
      painted.add(name);
      return [];
    };
    const kept = paint("kept");
    const data = makeBars(300);
    const before: ChartOptions = {
      data,
      overlays: { kept, replaced: paint("old"), removed: paint("removed") },
    };
    const chart = makeChart(before);
    updateChart(chart, before, {
      data,
      overlays: { kept, replaced: paint("new"), added: paint("added") },
    });
    chart.flush();
    expect([...painted].sort()).toEqual(["added", "kept", "new"]);
  });
});
