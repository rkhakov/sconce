import { describe, expect, it, vi } from "vitest";
import { defineIndicator } from "../src/indicators/define";
import {
  createIndicator,
  IndicatorManager,
  indicatorRegistry,
  plotValue,
  registerIndicator,
} from "../src/indicators/manager";
import { sma } from "../src/indicators/math";
import { ChartDocument } from "../src/state/document";
import type { Bar, Timeframe } from "../src/types";
import { DAY, HOUR, makeBars, START } from "./helpers";

const setup = (bars: Bar[], timeframe: Timeframe = "1h") => {
  const source = { bars, version: 0, timeframe, timezone: "UTC" };
  const errors: Error[] = [];
  const document = new ChartDocument(
    { drawings: {}, indicators: {} },
    { drawings: "", indicators: "" },
    () => {},
  );
  const manager = new IndicatorManager(
    document,
    () => ({ ...source }),
    (error) => errors.push(error),
  );
  return { manager, source, errors, document };
};

/** First plot of the only indicator, at every bar. */
const line = (manager: IndicatorManager, count: number) => {
  const [indicator] = manager.computed();
  return Array.from({ length: count }, (_, i) => plotValue(indicator!, indicator!.plots[0]!, i));
};

describe("indicators on a longer timeframe", () => {
  /** The close of the last day that was over, one value per hourly bar. */
  const dailyClose = (bars: Bar[], params = { length: 1 }) => {
    const { manager } = setup(bars);
    manager.add({ type: "sma", params, timeframe: "1d" });
    return line(manager, bars.length);
  };

  it("show a day's value from the bar that ends the day", () => {
    const values = dailyClose(makeBars(72));
    expect(values.slice(0, 23)).toEqual(Array(23).fill(NaN));
    expect(values.slice(23, 47)).toEqual(Array(24).fill(123));
    expect(values.slice(47, 71)).toEqual(Array(24).fill(147));
    expect(values[71]).toBe(171);
  });

  it.each([
    ["around the clock", makeBars(24 * 9)],
    [
      "in sessions",
      [0, 1, 2, 3, 4, 7, 8, 9].flatMap((day) => makeBars(7, START + day * DAY + 9 * HOUR)),
    ],
  ])("never show what was not known yet when trading runs %s", (_, bars) => {
    const all = dailyClose(bars, { length: 2 });
    expect(all.some((value) => !Number.isNaN(value))).toBe(true);
    for (let count = 1; count <= bars.length; count += 1)
      expect(dailyClose(bars.slice(0, count), { length: 2 }).at(-1)).toBe(all[count - 1]);
  });

  it("show a quarter's value from its last month, also when that has 31 days", () => {
    const months = Array.from({ length: 7 }, (_, month) => ({
      ...makeBars(7)[month]!,
      time: Date.UTC(2025, month),
    }));
    const { manager } = setup(months, "1M");
    manager.add({ type: "sma", params: { length: 1 }, timeframe: "3M" });
    expect(line(manager, 7)).toEqual([NaN, NaN, 102, 102, 102, 105, 105]);
  });

  it("are shifted by as many bars as their own bars are long", () => {
    const { manager } = setup(makeBars(24 * 60));
    manager.add({ type: "ichimoku", timeframe: "1d" });
    const [ichimoku] = manager.computed();
    expect(ichimoku!.plots.find(({ id }) => id === "leadingA")!.offset).toBe(25 * 24);
  });

  it("are computed as usual when the chart already shows that timeframe or a longer one", () => {
    const daily = makeBars(30, START, DAY);
    const { manager } = setup(daily, "1d");
    manager.add({ type: "sma", params: { length: 1 }, timeframe: "4h" });
    expect(line(manager, 30)).toEqual(daily.map(({ close }) => close));
  });
});

describe("recomputing", () => {
  const compute = vi.fn((bars: readonly Bar[], { length }: { length: number }) => ({
    line: sma(
      bars.map(({ close }) => close),
      length,
    ),
  }));
  registerIndicator(
    defineIndicator({
      type: "counted",
      name: "Counted",
      shortName: "Counted",
      placement: "overlay",
      params: { length: { kind: "number", label: "Length", default: 2 } },
      plots: [{ kind: "line", id: "line", label: "Line", color: "series1" }],
      compute,
    }),
  );

  it("happens when bars or parameters change, and not for a new color", () => {
    const { manager, source } = setup(makeBars(5));
    const id = manager.add("counted");
    compute.mockClear();
    manager.computed();
    manager.computed();
    expect(compute).toHaveBeenCalledTimes(1);
    manager.update(id, { styles: { line: { color: "up" } }, visible: false });
    expect(manager.computed()[0]!.state.styles).toEqual({ line: { color: "up" } });
    expect(compute).toHaveBeenCalledTimes(1);
    manager.update(id, { params: { length: 3 } });
    manager.computed();
    expect(compute).toHaveBeenCalledTimes(2);
    source.bars = makeBars(6);
    source.version += 1;
    expect(line(manager, 6).at(-1)).toBe(104);
    expect(compute).toHaveBeenCalledTimes(3);
  });
});

describe("plugins that fail", () => {
  const broken = (type: string, where: "compute" | "plots") => {
    const fail = () => {
      throw new Error("bug");
    };
    registerIndicator({
      type,
      name: type,
      shortName: type,
      placement: "overlay",
      params: {},
      plots: where === "plots" ? fail : [],
      compute: where === "compute" ? fail : () => ({}),
    });
    return { id: type, type, params: {}, styles: {}, visible: true, pane: "main", timeframe: null };
  };

  it.each(["compute", "plots"] as const)("in %s are reported once per change", (where) => {
    const { manager, source, errors, document } = setup(makeBars(5));
    const state = broken(`broken-${where}`, where);
    document.indicators = [state as (typeof document.indicators)[0], createIndicator("sma", [])];
    for (let frame = 0; frame < 3; frame += 1) expect(manager.computed()).toHaveLength(2);
    expect(errors.map(({ message, cause }) => [message, (cause as Error).message])).toEqual([
      [`Indicator "broken-${where}" failed`, "bug"],
    ]);
    source.version += 1;
    manager.computed();
    expect(errors).toHaveLength(2);
  });

  it("and types that are not registered stay in the list", () => {
    const { manager, document } = setup(makeBars(5));
    const unknown = { ...createIndicator("sma", []), type: "from-a-plugin" };
    document.indicators = [unknown];
    expect(manager.list).toEqual([unknown]);
    expect(manager.computed()).toEqual([]);
    expect(() => manager.add("from-a-plugin")).toThrow("from-a-plugin");
  });
});

describe("the list of indicators", () => {
  it("gives each new average its own color", () => {
    const { manager } = setup(makeBars(5));
    for (let i = 0; i < 8; i += 1) manager.add("ema");
    const [plot] = indicatorRegistry.get("ema")!.plots as readonly { id: string; color: string }[];
    const colors = manager.list.map(({ styles }) => styles[plot!.id]?.color ?? plot!.color);
    expect(new Set(colors).size).toBe(8);
  });

  it("keeps the order it is given", () => {
    const { manager } = setup(makeBars(5));
    const [a, b, c] = ["sma", "ema", "rsi"].map((type) => manager.add(type));
    manager.move(c!, 0);
    expect(manager.list.map(({ id }) => id)).toEqual([c, a, b]);
    manager.move(c!, 2);
    expect(manager.list.map(({ id }) => id)).toEqual([a, b, c]);
    manager.remove(b!);
    expect(manager.list.map(({ id }) => id)).toEqual([a, c]);
  });
});
