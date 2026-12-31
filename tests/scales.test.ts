import { describe, expect, it } from "vitest";
import { autoscale, type Scene } from "../src/chart/render";
import { ChartView } from "../src/chart/view";
import type { Bar, ScaleMode } from "../src/types";
import { PriceScale } from "../src/view/price-scale";
import { DEFAULT_FONT, LIGHT } from "../src/view/theme";
import { TimeScale } from "../src/view/time-scale";
import { makeBars } from "./helpers";

const NO_MARGIN = { top: 0, bottom: 0 };

const priceScale = (mode: ScaleMode, low: number, high: number, base = 1) => {
  const scale = new PriceScale();
  scale.height = 400;
  scale.mode = mode;
  scale.base = base;
  scale.fit(low, high, NO_MARGIN);
  return scale;
};
const values = (scale: PriceScale, minMove = 0.01) =>
  scale.ticks(38, minMove).map(({ value }) => value);

describe("price scale", () => {
  it.each(["linear", "log", "percent", "indexed"] as const)(
    "%s: every price has its pixel and every pixel its price",
    (mode) => {
      const scale = priceScale(mode, 50, 200, 80);
      expect(scale.y(200)).toBeCloseTo(0);
      expect(scale.y(50)).toBeCloseTo(400);
      for (const y of [-50, 0, 123, 400, 900]) expect(scale.y(scale.priceAt(y))).toBeCloseTo(y);
      scale.zoom(3);
      scale.pan(25);
      for (const y of [0, 200, 400]) expect(scale.y(scale.priceAt(y))).toBeCloseTo(y);
    },
  );

  it("counts percent and index points from the base price", () => {
    expect(priceScale("percent", 50, 200, 80).toUnit(100)).toBeCloseTo(25);
    expect(priceScale("indexed", 50, 200, 80).toUnit(100)).toBeCloseTo(125);
  });

  it("keeps higher prices on top when the base price is negative", () => {
    for (const mode of ["percent", "indexed"] as const) {
      const scale = priceScale(mode, -40, 20, -10);
      expect(scale.y(20)).toBeCloseTo(0);
      expect(scale.y(-40)).toBeCloseTo(400);
      expect(scale.priceAt(200)).toBeCloseTo(-10);
    }
  });

  it("gives equal ratios equal room on a log scale", () => {
    const scale = priceScale("log", 1, 10_000);
    expect(scale.y(10) - scale.y(100)).toBeCloseTo(scale.y(100) - scale.y(1000));
  });

  it("puts prices a log scale cannot show far below the pane", () => {
    const scale = priceScale("log", 1, 100);
    for (const price of [0, -5]) expect(scale.y(price)).toBeGreaterThan(10_000);
  });

  it.each([
    ["linear", 100],
    ["linear", 0],
    ["linear", 1e-7],
    ["linear", 1e12],
    ["log", 1],
    ["log", 1e-7],
    ["percent", 80],
    ["indexed", 80],
  ] as const)("%s: a flat price of %d sits in the middle", (mode, price) => {
    const scale = priceScale(mode, price, price, 80);
    expect(scale.y(price)).toBeCloseTo(200);
    expect(scale.max).toBeGreaterThan(scale.min);
  });

  it.each([1e-10, 1e-7, 1e-3, 1, 1e6, 1e12])("shows small moves of a price near %d", (price) => {
    const scale = priceScale("linear", price, price * 1.001);
    expect(scale.y(price)).toBeCloseTo(400);
    expect(scale.y(price * 1.001)).toBeCloseTo(0);
    const ticks = values(scale, price * 1e-6);
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    expect(ticks.length).toBeLessThanOrEqual(11);
  });
});

describe("price ticks", () => {
  it("stay on the same prices while the scale is dragged up and down", () => {
    const scale = priceScale("linear", 100, 137);
    const step = values(scale)[1]! - values(scale)[0]!;
    for (let i = 0; i < 100; i += 1) {
      scale.pan(1.7);
      for (const value of values(scale)) expect(value / step).toBeCloseTo(Math.round(value / step));
    }
  });

  it("are whole price steps, so that labels are never rounded", () => {
    // 0.025 apart would print as 100.03, 100.05, 100.08.
    expect(values(priceScale("linear", 100, 100.24))).toEqual([100, 100.05, 100.1, 100.15, 100.2]);
    expect(values(priceScale("linear", 1000, 1024), 1)).toEqual([1000, 1005, 1010, 1015, 1020]);
    expect(values(priceScale("linear", 5000, 5002.4), 0.25)).toEqual([
      5000, 5000.25, 5000.5, 5000.75, 5001, 5001.25, 5001.5, 5001.75, 5002, 5002.25,
    ]);
  });

  it("keep their distance in every mode and at every zoom", () => {
    for (const mode of ["linear", "log", "percent", "indexed"] as const)
      for (const high of [101, 150, 390, 1000, 1e6]) {
        const ys = priceScale(mode, 100, high, 100)
          .ticks(38, 0.01)
          .map(({ y }) => y);
        expect(ys.length).toBeGreaterThan(0);
        ys.slice(1).forEach((y, i) => expect(ys[i]! - y).toBeGreaterThan(30));
      }
  });

  it("still end on a log axis that was dragged out beyond all numbers", () => {
    const scale = priceScale("log", 10, 100);
    scale.zoom(1e-4);
    const ticks = values(scale);
    expect(ticks.every((value) => value > 0 && Number.isFinite(value))).toBe(true);
    expect(ticks.length).toBeLessThan(12);
  });
});

const timeScale = (count: number, width = 800) => {
  const scale = new TimeScale();
  scale.width = width;
  scale.count = count;
  scale.scrollToEnd();
  scale.clamp();
  return scale;
};

describe("time scale", () => {
  it("zooms around the pointer", () => {
    const scale = timeScale(500);
    scale.pan(1000);
    const under = scale.logicalAt(300);
    scale.zoom(1.7, 300);
    expect(scale.logicalAt(300)).toBeCloseTo(under);
    scale.zoom(0.4, 300);
    expect(scale.logicalAt(300)).toBeCloseTo(under);
  });

  it("never loses the bars, however far it is dragged or zoomed", () => {
    for (const count of [1, 3, 500]) {
      const scale = timeScale(count);
      for (const step of [1e6, -1e6]) {
        scale.pan(step);
        const { from, to } = scale.visible();
        expect(to - from + 1).toBeGreaterThanOrEqual(Math.min(2, count));
      }
      for (const factor of [1e9, 1e-9]) {
        scale.zoom(factor, 400);
        const { from, to } = scale.visible();
        expect(to).toBeGreaterThanOrEqual(from);
      }
      // All bars fit when zoomed out as far as it goes.
      expect(scale.barSpacing * count).toBeLessThan(scale.width);
    }
  });

  it("cuts a range that is too long on the left and keeps its end", () => {
    const scale = timeScale(1000);
    scale.setRange(-1e6, 1000);
    expect(scale.right).toBeCloseTo(1000);
  });

  it("follows new bars only while the last one is in view", () => {
    const following = timeScale(500);
    const gap = following.right - 499;
    following.extend(501);
    expect(following.right - 500).toBeCloseTo(gap);
    const reading = timeScale(500);
    reading.pan(2000);
    const { right } = reading;
    reading.extend(501);
    expect(reading.right).toBe(right);
  });

  it("fills empty room on the right before it starts to follow", () => {
    const scale = timeScale(500);
    scale.pan(-400);
    const { right } = scale;
    scale.extend(520);
    expect(scale.right).toBe(right);
  });

  it("moves every bar by the same whole number of device pixels", () => {
    const scale = timeScale(500);
    scale.pixelRatio = 1.25;
    const before = [470, 480, 490].map((index) => scale.x(index));
    scale.pan(3.3);
    const moved = [470, 480, 490].map((index, i) => (scale.x(index) - before[i]!) * 1.25);
    for (const shift of moved) expect(shift).toBeCloseTo(Math.round(moved[0]!));
  });
});

describe("fitting prices to the pane", () => {
  /** A chart of 100 bars, 80 of them in view, after one frame. */
  const fitted = (mode: ScaleMode, bars: Bar[]) => {
    const view = new ChartView("1h", { ...LIGHT, font: DEFAULT_FONT });
    view.bars = bars;
    view.time.count = bars.length;
    view.layout(["main"], {});
    view.resize(696, 426);
    view.layout(["main"], {});
    view.time.setRange(9.6, 89.4);
    view.main.scale.mode = mode;
    const chartType = { extent: "range" };
    const scene = { view, traded: bars, indicators: [], markers: [], chartType };
    const fit = () => autoscale(scene as unknown as Scene);
    fit();
    return { view, scale: view.main.scale, fit };
  };
  const shifted = (by: number) =>
    makeBars(100).map((bar) => ({
      ...bar,
      open: bar.open + by,
      high: bar.high + by,
      low: bar.low + by,
      close: bar.close + by,
    }));

  it.each(["linear", "log", "percent", "indexed"] as const)(
    "%s: shows the bars in view from top to bottom",
    (mode) => {
      const { scale } = fitted(mode, makeBars(100));
      // Bars 10 to 89 reach from 109 to 190.
      expect(scale.y(190)).toBeCloseTo(40);
      expect(scale.y(109)).toBeCloseTo(368);
    },
  );

  it("counts percent from the first bar in view, wherever that is", () => {
    const { view, scale, fit } = fitted("percent", makeBars(100));
    expect(scale.toUnit(110)).toBeCloseTo(0);
    view.time.right += 10;
    fit();
    expect(scale.toUnit(120)).toBeCloseTo(0);
  });

  it.each([
    ["percent", 0],
    ["indexed", 100],
  ] as const)("counts %s from there on an axis that was dragged as well", (mode, start) => {
    const { view, scale, fit } = fitted(mode, makeBars(100));
    scale.auto = false;
    scale.zoom(2);
    const before = [120, 180].map((price) => scale.y(price));
    view.time.right += 10;
    fit();
    expect(scale.toUnit(120)).toBeCloseTo(start);
    [120, 180].forEach((price, i) => expect(scale.y(price)).toBeCloseTo(before[i]!));
  });

  it("leaves prices out that a log scale cannot show", () => {
    // Closes from -40 to 39 in view.
    const { scale } = fitted("log", shifted(-150));
    expect(scale.y(40)).toBeCloseTo(40);
    expect(scale.y(1)).toBeLessThan(400);
    expect(scale.ticks(38, 0.01).length).toBeGreaterThan(1);
  });

  it("survives a log scale without a single price to show", () => {
    const { scale } = fitted("log", shifted(-500));
    expect(scale.max).toBeGreaterThan(scale.min);
    expect(scale.ticks(38, 0.01).length).toBeLessThan(20);
  });

  it("survives a percent scale that starts at a price of 0", () => {
    const { scale } = fitted("percent", shifted(-110));
    expect(scale.y(80)).toBeCloseTo(40);
    expect(scale.y(-1)).toBeCloseTo(368);
  });
});

describe("stacked panes", () => {
  const stack = (height: number, ids: string[], weights: Record<string, number> = {}) => {
    const view = new ChartView("1h", { ...LIGHT, font: DEFAULT_FONT });
    view.resize(600, height);
    view.layout(ids, weights);
    return view;
  };

  it("fill the chart without gaps, however small it is", () => {
    for (const height of [600, 200, 90, 30]) {
      const { panes, plotHeight } = stack(height, ["main", "a", "b", "c"]);
      panes.slice(1).forEach((pane, i) => {
        expect(pane.top).toBe(panes[i]!.top + panes[i]!.height + 1);
      });
      for (const pane of panes) expect(pane.height).toBeGreaterThanOrEqual(0);
      if (height > 90) expect(panes.at(-1)!.top + panes.at(-1)!.height).toBe(plotHeight);
    }
  });

  it("keep dragged heights in proportion when the chart grows", () => {
    const small = stack(426, ["main", "a"]);
    const weights = small.weightsFor({ main: 200, a: 199 });
    const [main, a] = stack(826, ["main", "a"], weights).panes;
    expect(Math.abs(main!.height - a!.height)).toBeLessThanOrEqual(3);
  });

  it("never weigh less than nothing, also when rounding left the last one a pixel short", () => {
    const view = stack(201, ["main", "a", "b"], { main: 1, a: 1, b: 0 });
    expect(view.panes.at(-1)!.height).toBe(31);
    expect(Math.min(...Object.values(view.weightsFor({})))).toBeGreaterThanOrEqual(0);
  });

  it("share the height when all were dragged to their smallest", () => {
    const { panes } = stack(426, ["main", "a"], { main: 0, a: 0 });
    for (const { height } of panes) expect(height).toBeGreaterThan(0);
  });
});
