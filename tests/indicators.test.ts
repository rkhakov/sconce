import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fieldDefaults, parseFieldValues } from "../src/fields";
import { builtinIndicators } from "../src/indicators/builtin";
import { defineIndicator, sourceField } from "../src/indicators/define";
import type { IndicatorDefinition, Plot } from "../src/indicators/types";
import type { Bar } from "../src/types";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const find = (type: string): IndicatorDefinition =>
  builtinIndicators.find((definition) => definition.type === type)!;

interface Result {
  values: Record<string, number[]>;
  colors: Record<string, string[]>;
  plots: readonly Plot[];
}

/** Runs a built-in the way a chart does. Histogram colors are resolved to the plot's color names. */
const run = (
  type: string,
  bars: readonly Bar[],
  params: Record<string, unknown> = {},
  timezone = "UTC",
): Result => {
  const definition = find(type);
  const values = parseFieldValues(definition.params, params);
  const plots =
    typeof definition.plots === "function" ? definition.plots(values) : definition.plots;
  const result: Result = { values: {}, colors: {}, plots };
  for (const [id, output] of Object.entries(
    definition.compute(bars, values, { timezone, timeframe: "1h" }),
  )) {
    if ("colors" in output) {
      const plot = plots.find((candidate) => candidate.id === id);
      const names = plot?.kind === "histogram" ? plot.colors : [];
      result.values[id] = Array.from(output.values);
      result.colors[id] = Array.from(output.colors, (index) => names[index]!);
    } else {
      result.values[id] = Array.from(output as ArrayLike<number>);
    }
  }
  return result;
};

const bar = (values: Partial<Bar>, index = 0): Bar => {
  const close = values.close ?? 10;
  return {
    time: Date.UTC(2024, 0, 1) + index * HOUR,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
    ...values,
  };
};
const closes = (...prices: number[]): Bar[] => prices.map((close, i) => bar({ close }, i));

/** A random walk that is the same on every run. */
const walk = (count: number, start = 100): Bar[] => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let close = start;
  return Array.from({ length: count }, (_, i) => {
    const open = close;
    close = open * (1 + (random() - 0.5) * 0.02);
    return bar(
      {
        open,
        close,
        high: Math.max(open, close) * (1 + random() * 0.005),
        low: Math.min(open, close) * (1 - random() * 0.005),
        volume: Math.floor(random() * 1000),
      },
      i,
    );
  });
};

const blanks = (values: readonly number[]): number => values.findIndex((value) => !isNaN(value));

describe("every built-in indicator", () => {
  it("is found under its published type", () => {
    expect(builtinIndicators.map((definition) => definition.type).sort()).toEqual(
      [
        "sma",
        "ema",
        "bollinger",
        "rsi",
        "macd",
        "stochastic",
        "atr",
        "vwap",
        "supertrend",
        "volume",
        "ichimoku",
      ].sort(),
    );
  });

  const everythingOn = { showBands: true, showAverage: true };
  it.each(builtinIndicators.map((definition) => definition.type))(
    "%s gives each of its plots one value per bar, however few bars there are",
    (type) => {
      for (const count of [0, 1, 2, 30, 200]) {
        for (const params of [{}, everythingOn]) {
          const { values, plots } = run(type, walk(count), params);
          const drawn = plots.filter((plot) => plot.kind !== "fill" && plot.kind !== "level");
          expect(Object.keys(values).sort()).toEqual(drawn.map((plot) => plot.id).sort());
          for (const series of Object.values(values)) expect(series).toHaveLength(count);
        }
      }
    },
  );

  it.each(builtinIndicators.map((definition) => definition.type))(
    "%s has a value on the very first bar when every length is 1",
    (type) => {
      const params = Object.fromEntries(
        Object.entries(find(type).params)
          .filter(([, field]) => field.kind === "number" && field.step === 1)
          .map(([name]) => [name, 1]),
      );
      const { values } = run(
        type,
        [bar({ high: 12, low: 9 }), bar({ high: 13, low: 9 }, 1)],
        params,
      );
      // RSI needs a previous close, so it starts one bar later than the rest.
      const first = type === "rsi" ? 1 : 0;
      for (const [id, series] of Object.entries(values)) {
        if (type === "supertrend" && id === "up") continue;
        expect(series[first], id).not.toBeNaN();
      }
    },
  );

  it("a pane in price units leaves its decimals to the values, so a coin at 0.00003 is readable", () => {
    expect([find("atr").precision, find("macd").precision]).toEqual([undefined, undefined]);
  });

  it("adding a bar never changes the values before it", () => {
    const bars = walk(200);
    for (const { type } of builtinIndicators) {
      const before = run(type, bars.slice(0, -1), everythingOn).values;
      const after = run(type, bars, everythingOn).values;
      for (const id of Object.keys(before)) expect(after[id]!.slice(0, -1)).toEqual(before[id]);
    }
  });

  it("agrees with a separate calculation from the textbook formulas", () => {
    const fixture = JSON.parse(
      readFileSync(new URL("fixtures/indicators.json", import.meta.url), "utf8"),
    ) as {
      timezone: string;
      bars: [number, number, number, number, number, number][];
      rows: number[];
      macdColors: (number | null)[];
      values: Record<string, Record<string, (number | null)[]>>;
    };
    const bars = fixture.bars.map(([time, open, high, low, close, volume]) => ({
      time,
      open,
      high,
      low,
      close,
      volume,
    }));
    for (const [name, plots] of Object.entries(fixture.values)) {
      const [type, anchor] = name.split("-") as [string, string?];
      const result = run(type, bars, { ...everythingOn, anchor }, fixture.timezone);
      expect(Object.keys(result.values).sort()).toEqual(Object.keys(plots).sort());
      for (const [id, expected] of Object.entries(plots)) {
        fixture.rows.forEach((row, i) => {
          const actual = result.values[id]![row]!;
          const wanted = expected[i] ?? NaN;
          const close =
            Object.is(actual, wanted) ||
            Math.abs(actual - wanted) <= 1e-9 * Math.max(1, Math.abs(wanted));
          expect(close, `${name} ${id} at bar ${row}: ${actual}, expected ${wanted}`).toBe(true);
        });
      }
    }
    const names = ["up", "up/50", "down/50", "down"];
    const colors = run("macd", bars).colors.histogram!;
    fixture.rows.forEach((row, i) => {
      const index = fixture.macdColors[i];
      if (index != null) expect(colors[row], `bar ${row}`).toBe(names[index]);
    });
  });
});

describe("moving averages", () => {
  it("the simple average is blank until it has enough bars", () => {
    expect(run("sma", closes(1, 2, 3, 7), { length: 3 }).values.sma).toEqual([NaN, NaN, 2, 4]);
  });

  it("the exponential average starts from the simple one", () => {
    const { ema } = run("ema", closes(1, 2, 3, 4, 8), { length: 3 }).values;
    expect(ema).toEqual([NaN, NaN, 2, 3, 5.5]);
  });

  it("can follow another price than the close", () => {
    const bars = [bar({ open: 1, high: 9, low: 3, close: 6 })];
    const average = (source: string) => run("sma", bars, { length: 1, source }).values.sma![0];
    expect(average("open")).toBe(1);
    expect(average("high")).toBe(9);
    expect(average("low")).toBe(3);
    expect(average("close")).toBe(6);
    expect(average("hl2")).toBe(6);
    expect(average("hlc3")).toBe(6);
    expect(average("ohlc4")).toBe(4.75);
  });

  it("one extreme bar leaves no trace once it is out of the window", () => {
    const bars = closes(...Array.from({ length: 40 }, (_, i) => (i === 5 ? 1e17 : 0.1)));
    expect(run("sma", bars, { length: 10 }).values.sma!.at(-1)).toBeCloseTo(0.1, 14);
  });
});

describe("Bollinger Bands", () => {
  it("sit two population standard deviations around the average", () => {
    const { basis, upper, lower } = run("bollinger", closes(2, 4, 4, 4, 5, 5, 7, 9), {
      length: 8,
    }).values;
    expect([basis!.at(-1), upper!.at(-1), lower!.at(-1)]).toEqual([5, 9, 1]);
  });

  it("close up on a price that does not move", () => {
    const { upper, lower } = run("bollinger", closes(...Array(50).fill(0.1))).values;
    expect(upper!.at(-1)).toBeCloseTo(0.1, 14);
    expect(upper!.at(-1)).toBe(lower!.at(-1));
  });

  it("stay exact after 100,000 bars", () => {
    const bars = walk(100_000, 60_000);
    const last = bars.slice(-20).map((candle) => candle.close);
    const mean = last.reduce((sum, close) => sum + close) / 20;
    const deviation = Math.sqrt(last.reduce((sum, close) => sum + (close - mean) ** 2, 0) / 20);
    const { basis, upper } = run("bollinger", bars).values;
    expect(basis!.at(-1)! / mean).toBeCloseTo(1, 13);
    expect((upper!.at(-1)! - basis!.at(-1)!) / (2 * deviation)).toBeCloseTo(1, 10);
  });

  it("measure moves far smaller than the price", () => {
    const bars = closes(...Array.from({ length: 60 }, (_, i) => 1_000_000 + (i % 2) * 0.001));
    const { upper, lower } = run("bollinger", bars).values;
    // Half the bars sit on each of two prices 0.001 apart, so the deviation is 0.0005.
    expect((upper!.at(-1)! - lower!.at(-1)!) / 4).toBeCloseTo(0.0005, 8);
  });
});

describe("RSI", () => {
  it("weighs average gains against average losses with Wilder's smoothing", () => {
    const { rsi } = run("rsi", closes(10, 11, 10, 12), { length: 2 }).values;
    // Gain and loss average 0.5 each, then 1.25 and 0.25.
    expect(rsi!.slice(0, 3)).toEqual([NaN, NaN, 50]);
    expect(rsi![3]).toBeCloseTo(100 - 100 / 6, 12);
  });

  it("is 100 when price only rises, 0 when it only falls, 100 when it never moves", () => {
    const last = (step: number) =>
      run("rsi", closes(...Array.from({ length: 30 }, (_, i) => 100 + i * step))).values.rsi!.at(
        -1,
      );
    expect(last(1)).toBe(100);
    expect(last(-1)).toBe(0);
    expect(last(0)).toBe(100);
  });

  it("draws its guides at the levels set in its parameters", () => {
    const definition = find("rsi");
    const defaults = fieldDefaults(definition.params) as Record<string, unknown>;
    const levels = (definition.plots as readonly Plot[]).flatMap((plot) =>
      plot.kind === "level"
        ? [typeof plot.value === "string" ? defaults[plot.value] : plot.value]
        : [],
    );
    expect(levels).toEqual([70, 50, 30]);
    expect(definition.range).toEqual({ min: 0, max: 100 });
  });
});

describe("MACD", () => {
  it("starts its signal line nine bars into the MACD line", () => {
    const { macd, signal, histogram } = run("macd", walk(60)).values;
    expect([blanks(macd!), blanks(signal!), blanks(histogram!)]).toEqual([25, 33, 33]);
  });

  it("colors the histogram by side of zero and direction", () => {
    const wave = Array.from({ length: 120 }, (_, i) => 100 + 10 * Math.sin(i / 8));
    const { values, colors } = run("macd", closes(...wave));
    const seen = values.histogram!.map((value, i) => {
      if (isNaN(value)) return "blank";
      const rising = value > values.histogram![i - 1]!;
      return `${value >= 0 ? "above" : "below"} ${rising ? "rising" : "falling"} ${colors.histogram![i]}`;
    });
    expect(new Set(seen)).toEqual(
      new Set([
        "blank",
        "above rising up",
        "above falling up/50",
        "below rising down/50",
        "below falling down",
      ]),
    );
  });
});

describe("Stochastic", () => {
  it("places the close inside the range of the last bars", () => {
    const bars = [
      bar({ high: 10, low: 6, close: 8 }, 0),
      bar({ high: 12, low: 8, close: 9 }, 1),
      bar({ high: 14, low: 10, close: 13 }, 2),
      bar({ high: 13, low: 10, close: 10 }, 3),
    ];
    const { k, d } = run("stochastic", bars, { length: 2, signal: 2 }).values;
    // (9-6)/(12-6), (13-8)/(14-8), (10-10)/(14-10)
    expect(k![0]).toBeNaN();
    expect(k![1]).toBeCloseTo(50, 12);
    expect(k![2]).toBeCloseTo(500 / 6, 12);
    expect(k![3]).toBe(0);
    expect(d![3]).toBeCloseTo(250 / 6, 12);
  });

  it("is blank until price first moves", () => {
    const flat = closes(...Array(5).fill(10));
    const moving = [
      bar({ high: 12, low: 10, close: 11 }, 5),
      bar({ high: 12, low: 10, close: 11 }, 6),
    ];
    const { k, d } = run("stochastic", [...flat, ...moving], { length: 3, signal: 2 }).values;
    expect(k).toEqual([NaN, NaN, NaN, NaN, NaN, 50, 50]);
    expect(d).toEqual([NaN, NaN, NaN, NaN, NaN, NaN, 50]);
  });

  it("holds its last value while the market is dead", () => {
    const active = (close: number, index: number) => bar({ high: 14, low: 10, close }, index);
    const bars = [13, 12, 13, 12].map(active);
    for (let i = 4; i < 9; i++) bars.push(bar({ close: 13 }, i));
    bars.push(active(12, 9));
    // The windows of bars 6 to 8 have no range. Pine's ta.stoch repeats the value before them.
    const { k, d } = run("stochastic", bars, { length: 3, signal: 3 }).values;
    expect(k!.slice(2)).toEqual([75, 50, 75, 75, 75, 75, 75, 50]);
    expect(d![6]).toBeCloseTo(75, 12);
    expect(d![9]).toBeCloseTo(200 / 3, 12);
  });
});

describe("ATR", () => {
  it("counts the gap from the previous close", () => {
    const bars = [
      bar({ high: 11, low: 9, close: 10 }, 0),
      bar({ high: 16, low: 14, close: 15 }, 1),
      bar({ high: 8, low: 7, close: 7 }, 2),
    ];
    // True ranges are 2, 16-10 = 6 and 15-7 = 8. Wilder: (2+6)/2 = 4, then 4 + (8-4)/2 = 6.
    expect(run("atr", bars, { length: 2 }).values.atr).toEqual([NaN, 4, 6]);
  });
});

describe("Supertrend", () => {
  const { up, down } = run("supertrend", walk(2000)).values as { up: number[]; down: number[] };
  const bars = walk(2000);

  it("draws exactly one of its two lines on every bar", () => {
    expect(blanks(down)).toBe(9);
    for (let i = 9; i < bars.length; i++) expect(isNaN(up[i]!)).toBe(!isNaN(down[i]!));
    expect(up.some((value) => !isNaN(value))).toBe(true);
  });

  it("starts on the down line, wherever the first close is", () => {
    const first = run("supertrend", [bar({ high: 12, low: 9, close: 12 })], {
      length: 1,
      multiplier: 0,
    }).values;
    expect(first).toEqual({ up: [NaN], down: [10.5] });
  });

  it("never loosens while a trend lasts", () => {
    for (let i = 10; i < bars.length; i++) {
      if (!isNaN(up[i]!) && !isNaN(up[i - 1]!)) expect(up[i]).toBeGreaterThanOrEqual(up[i - 1]!);
      if (!isNaN(down[i]!) && !isNaN(down[i - 1]!))
        expect(down[i]).toBeLessThanOrEqual(down[i - 1]!);
    }
  });

  it("keeps price above the up line and below the down line", () => {
    for (let i = 10; i < bars.length; i++) {
      if (isNaN(up[i]!)) expect(bars[i]!.close).toBeLessThanOrEqual(down[i]!);
      else expect(bars[i]!.close).toBeGreaterThanOrEqual(up[i]!);
    }
  });
});

describe("Ichimoku", () => {
  it("draws the cloud 25 bars ahead and the lagging span 25 bars back", () => {
    const { plots } = run("ichimoku", walk(100));
    const offset = (id: string) => plots.find((plot) => plot.id === id)!.offset ?? 0;
    expect(["leadingA", "leadingB", "lagging", "base"].map(offset)).toEqual([25, 25, -25, 0]);
  });

  it("each line is the middle of its own range", () => {
    // Highs climb by one a bar and lows trail them by two, so a range of n bars is n + 1 tall.
    const bars = Array.from({ length: 60 }, (_, i) =>
      bar({ high: 100 + i, low: 98 + i, close: 99 + i }, i),
    );
    const { values } = run("ichimoku", bars);
    const last = (id: string) => values[id]!.at(-1);
    expect(last("conversion")).toBe(159 - 5);
    expect(last("base")).toBe(159 - 13.5);
    expect(last("leadingA")).toBe(159 - 9.25);
    expect(last("leadingB")).toBe(159 - 26.5);
    expect(last("lagging")).toBe(158);
  });

  it("fills the cloud in the up color where span A leads and the down color elsewhere", () => {
    const cloud = run("ichimoku", []).plots.find((plot) => plot.kind === "fill");
    expect(cloud).toMatchObject({
      between: ["leadingA", "leadingB"],
      color: "up",
      colorBelow: "down",
    });
  });
});

describe("Volume", () => {
  it("takes its color from the candle", () => {
    const bars = [
      bar({ open: 1, close: 2, volume: 5 }, 0),
      bar({ open: 2, close: 1, volume: 7 }, 1),
      bar({ open: 1, close: 1, volume: 0 }, 2),
    ];
    const { values, colors } = run("volume", bars);
    expect(values.volume).toEqual([5, 7, 0]);
    expect(colors.volume).toEqual(["up", "down", "up"]);
  });

  it("shows an average only when asked", () => {
    const bars = [bar({ volume: 4 }, 0), bar({ volume: 8 }, 1)];
    expect(run("volume", bars).values.average).toBeUndefined();
    expect(run("volume", bars, { showAverage: true, length: 2 }).values.average).toEqual([NaN, 6]);
  });
});

describe("VWAP", () => {
  const at = (iso: string, close: number, volume = 1): Bar =>
    bar({ time: Date.parse(iso), close, volume });
  const restarts = (bars: Bar[], anchor: string, timezone?: string): boolean[] =>
    run("vwap", bars, { anchor }, timezone).values.vwap!.map(
      (value, i) => value === bars[i]!.close,
    );

  it("weighs prices by volume, with bands one standard deviation away", () => {
    const bars = [bar({ close: 10, volume: 1 }, 0), bar({ close: 20, volume: 3 }, 1)];
    const { vwap, upper, lower } = run("vwap", bars, { showBands: true }).values;
    expect(vwap).toEqual([10, 17.5]);
    expect(upper![1]).toBeCloseTo(17.5 + Math.sqrt(18.75), 12);
    expect(lower![1]).toBeCloseTo(17.5 - Math.sqrt(18.75), 12);
  });

  it("a session starts at midnight in the exchange's time zone", () => {
    const bars = [
      at("2024-01-10T03:00Z", 10),
      at("2024-01-10T04:00Z", 20),
      at("2024-01-10T05:00Z", 30), // midnight in New York
      at("2024-01-10T06:00Z", 40),
    ];
    expect(restarts(bars, "session", "America/New_York")).toEqual([true, false, true, false]);
    expect(restarts(bars, "session", "UTC")).toEqual([true, false, false, false]);
  });

  it("follows midnight across a clock change", () => {
    // New York moved from UTC-5 to UTC-4 on 10 March 2024.
    const bars = [
      at("2024-03-10T04:30Z", 10),
      at("2024-03-10T05:00Z", 20),
      at("2024-03-11T03:30Z", 30),
      at("2024-03-11T04:00Z", 40),
      at("2024-03-11T05:00Z", 50),
    ];
    expect(restarts(bars, "session", "America/New_York")).toEqual([true, true, false, true, false]);
  });

  it("a week starts on Monday", () => {
    // 7 January 2024 was a Sunday.
    const bars = [5, 6, 7, 8, 9].map((day) => at(`2024-01-0${day}T12:00Z`, day));
    expect(restarts(bars, "week")).toEqual([true, false, false, true, false]);
  });

  it("a month starts on its first day", () => {
    const bars = ["2024-01-30", "2024-01-31", "2024-02-01", "2024-02-02"].map((day, i) =>
      at(`${day}T12:00Z`, 10 + i),
    );
    expect(restarts(bars, "month")).toEqual([true, false, true, false]);
  });

  it("is blank until something has traded", () => {
    const bars = [bar({ close: 10, volume: 0 }, 0), bar({ close: 20, volume: 2 }, 1)];
    expect(run("vwap", bars).values.vwap).toEqual([NaN, 20]);
    const nextDay = { ...bar({ close: 30, volume: 0 }), time: bars[0]!.time + DAY };
    expect(run("vwap", [...bars, nextDay]).values.vwap![2]).toBeNaN();
  });
});

describe("defining an indicator", () => {
  it("types each parameter by its field", () => {
    const definition = defineIndicator({
      type: "test",
      name: "Test",
      shortName: "Test",
      placement: "pane",
      params: {
        length: { kind: "number", label: "Length", default: 3 },
        mode: {
          kind: "select",
          label: "Mode",
          default: "a",
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
        },
        source: sourceField("hl2"),
      },
      plots: [],
      compute(_bars, params) {
        const length: number = params.length;
        const mode: "a" | "b" = params.mode;
        // @ts-expect-error A number is not a string.
        const wrong: string = params.length;
        return { line: [length, mode.length, wrong.length] };
      },
    });
    const { source } = fieldDefaults(definition.params);
    expect(source).toBe("hl2");
  });
});
