import { describe, expect, test } from "vitest";
import { timeOfIndex } from "../src/data/time-index";
import { stepTime } from "../src/data/timeframe";
import { localParts } from "./helpers";
import { selectTicks, tickLabel, tickWeight, tickWeights } from "../src/view/time-ticks";
import type { Bar, Timeframe } from "../src/types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NEW_YORK = "America/New_York";
const utc = (text: string): number => Date.parse(`${text}Z`);

/** Deterministic, so that a failure can be repeated. */
const randomFrom = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
};

const barsAt = (times: readonly number[]): Bar[] =>
  times.map((time) => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 0 }));
const series = (start: string, timeframe: Timeframe, count: number): Bar[] =>
  barsAt(
    Array.from({ length: count }, (_, index) => stepTime(utc(start), timeframe, index, "UTC")),
  );
/** 09:30 to 16:00 in New York, Monday to Friday. */
const session = (start: string, timeframe: Timeframe, count: number): Bar[] =>
  series(start, timeframe, count).filter(({ time }) => {
    const { weekday, hour, minute } = localParts(time, NEW_YORK);
    const clock = hour + minute / 60;
    return weekday > 0 && weekday < 6 && clock >= 9.5 && clock < 16;
  });

/** Weights for any index: past the data, bars go on in whole steps. */
const weightsOf = (bars: readonly Bar[], timeframe: Timeframe, zone: string) => {
  const timeAt = (index: number): number => timeOfIndex(bars, timeframe, index, zone);
  const weights = tickWeights(bars, zone);
  const weightAt = (index: number): number =>
    weights[index] ?? tickWeight(timeAt(index - 1), timeAt(index), zone);
  return { timeAt, weightAt };
};

const labels = (
  bars: readonly Bar[],
  timeframe: Timeframe,
  zone: string,
  view: { from: number; to: number; minGap: number },
): string[] => {
  const { timeAt, weightAt } = weightsOf(bars, timeframe, zone);
  return selectTicks({ ...view, weightAt }).map((index) =>
    tickLabel(timeAt(index), weightAt(index), timeframe, zone, "en-US"),
  );
};

describe("weight of a boundary", () => {
  test("a longer calendar unit always weighs more", () => {
    const boundaries = [
      ["2025-01-14T10:00:01", "2025-01-14T10:00:02"],
      ["2025-01-14T10:00:59", "2025-01-14T10:01:00"],
      ["2025-01-14T10:04", "2025-01-14T10:05"],
      ["2025-01-14T10:14", "2025-01-14T10:15"],
      ["2025-01-14T10:29", "2025-01-14T10:30"],
      ["2025-01-14T10:59", "2025-01-14T11:00"],
      ["2025-01-14T14:59", "2025-01-14T15:00"],
      ["2025-01-14T05:59", "2025-01-14T06:00"],
      ["2025-01-14T11:59", "2025-01-14T12:00"],
      ["2025-01-14T23:59", "2025-01-15T00:00"],
      ["2025-01-12T23:59", "2025-01-13T00:00"], // Monday
      ["2025-01-31T23:59", "2025-02-01T00:00"],
      ["2025-03-31T23:59", "2025-04-01T00:00"], // quarter
      ["2025-12-31T23:59", "2026-01-01T00:00"],
      ["2024-12-31T23:59", "2025-01-01T00:00"],
      ["1989-12-31T23:59", "1990-01-01T00:00"],
      ["1949-12-31T23:59", "1950-01-01T00:00"],
      ["1999-12-31T23:59", "2000-01-01T00:00"],
    ] as const;
    const weights = boundaries.map(([from, to]) => tickWeight(utc(from), utc(to), "UTC"));
    expect(weights).toEqual([...new Set(weights)].sort((a, b) => a - b));
  });

  test("a boundary inside a gap counts, even if no bar sits on it", () => {
    const friday = utc("2025-01-31T20:59");
    const monday = utc("2025-02-03T14:30");
    expect(tickLabel(monday, tickWeight(friday, monday, NEW_YORK), "1m", NEW_YORK, "en-US")).toBe(
      "Feb",
    );
  });

  test("days begin at midnight in the chart's zone", () => {
    const midnight = utc("2025-07-15T04:00");
    const label = (zone: string): string =>
      tickLabel(midnight, tickWeight(midnight - HOUR, midnight, zone), "1h", zone, "en-US");
    expect(label(NEW_YORK)).toBe("15");
    expect(label("UTC")).toBe("04:00");
  });

  test("the first bar is judged by its own time", () => {
    const weight = (time: string): number => tickWeight(undefined, utc(time), "UTC");
    expect(weight("2025-02-01T00:00")).toBe(
      tickWeight(utc("2025-01-31T23:00"), utc("2025-02-01T00:00"), "UTC"),
    );
    expect(weight("2025-02-01T10:01")).toBeLessThan(weight("2025-02-01T10:00"));
  });

  test("weights of a whole series are those of its neighboring bars", () => {
    for (const zone of ["UTC", NEW_YORK, "Asia/Kolkata", "Australia/Lord_Howe"]) {
      const bars = series("2025-02-20T00:00", "30m", 3000);
      expect([...tickWeights(bars, zone)]).toEqual(
        bars.map(({ time }, index) => tickWeight(bars[index - 1]?.time, time, zone)),
      );
    }
    expect(tickWeights([], "UTC")).toHaveLength(0);
  });
});

describe("choice of labels", () => {
  test("a daily chart shows months and the Mondays between them", () => {
    const daily = series("2024-12-16T00:00", "1d", 70);
    const shown = labels(daily, "1d", "UTC", { from: 0, to: 69, minGap: 5 });
    expect(shown).toEqual(["16", "23", "2025", "6", "13", "20", "27", "Feb", "10", "17"]);
  });

  test("an hourly chart shows days and round hours between them", () => {
    const hourly = series("2025-01-14T00:00", "1h", 49);
    const shown = labels(hourly, "1h", "UTC", { from: 0, to: 48, minGap: 12 });
    expect(shown).toEqual(["14", "12:00", "15", "12:00", "16"]);
  });

  test("a stock's day is labelled at the first bar after the night", () => {
    const bars = session("2025-01-13T14:30", "30m", 48 * 4);
    const { weightAt } = weightsOf(bars, "30m", NEW_YORK);
    // 13 half-hour bars from 09:30 to 16:00.
    expect(selectTicks({ from: 1, to: 50, minGap: 13, weightAt })).toEqual([13, 26, 39]);
    const shown = labels(bars, "30m", NEW_YORK, { from: 1, to: 50, minGap: 13 });
    expect(shown).toEqual(["14", "15", "16"]);
  });

  test("a long monthly chart falls on round years", () => {
    const monthly = series("1970-01-01T00:00", "1M", 12 * 50 + 1);
    const shown = labels(monthly, "1M", "UTC", { from: 0, to: 600, minGap: 100 });
    expect(shown).toEqual(["1970", "1980", "1990", "2000", "2010", "2020"]);
  });

  const charts: { name: string; bars: Bar[]; timeframe: Timeframe; zone: string }[] = [
    {
      name: "seconds",
      bars: series("2025-01-14T10:00", "1s", 4000),
      timeframe: "1s",
      zone: "UTC",
    },
    {
      name: "minutes around the clock",
      bars: series("2025-03-05T00:00", "1m", 9000),
      timeframe: "1m",
      zone: NEW_YORK,
    },
    {
      name: "minutes of a trading session",
      bars: session("2025-02-24T14:30", "1m", 1440 * 21),
      timeframe: "1m",
      zone: NEW_YORK,
    },
    {
      name: "hours of a trading session",
      bars: session("2024-01-02T14:30", "1h", 24 * 700),
      timeframe: "1h",
      zone: NEW_YORK,
    },
    {
      name: "hours in India",
      bars: series("2025-01-01T00:00", "1h", 5000),
      timeframe: "1h",
      zone: "Asia/Kolkata",
    },
    { name: "days", bars: series("2005-01-01T00:00", "1d", 6000), timeframe: "1d", zone: "UTC" },
    { name: "weeks", bars: series("1980-01-07T00:00", "1w", 2300), timeframe: "1w", zone: "UTC" },
    { name: "months", bars: series("1900-01-01T00:00", "1M", 1500), timeframe: "1M", zone: "UTC" },
  ];
  // Weights that no calendar gives, and a chart so wide that every boundary is too dense.
  const patterns: { name: string; weightAt: (index: number) => number }[] = [
    { name: "all bars alike", weightAt: () => 3 },
    { name: "every other bar", weightAt: (index) => Math.abs(index % 2) },
    {
      name: "no pattern",
      weightAt: (index) => Math.floor(Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 6),
    },
  ];
  const cases = [
    ...charts.map(({ name, bars, timeframe, zone }) => ({
      name,
      count: bars.length,
      weightAt: weightsOf(bars, timeframe, zone).weightAt,
    })),
    ...patterns.map((pattern) => ({ ...pattern, count: 3000 })),
  ];

  /** Random zooms and positions, some of them past the ends of the data. */
  const views = (count: number) => {
    const random = randomFrom(count);
    return Array.from({ length: 60 }, () => {
      const minGap = 1 + random() ** 3 * 150;
      const visible = Math.ceil(minGap * (3 + random() * 15));
      const from = Math.floor(random() * (count + visible)) - visible;
      return { from, to: from + visible, minGap, random };
    });
  };

  test.each(cases)("panning never changes which visible bars are labelled: $name", (chart) => {
    const { count, weightAt } = chart;
    for (const { from, to, minGap, random } of views(count)) {
      const before = selectTicks({ from, to, minGap, weightAt });
      for (let pan = 0; pan < 8; pan += 1) {
        const moved = Math.round((random() - 0.5) * 2 * (to - from));
        const after = selectTicks({ from: from + moved, to: to + moved, minGap, weightAt });
        const inBoth = (index: number): boolean =>
          index >= Math.max(from, from + moved) && index <= Math.min(to, to + moved);
        expect({ from, to, minGap, moved, ticks: after.filter(inBoth) }).toEqual({
          from,
          to,
          minGap,
          moved,
          ticks: before.filter(inBoth),
        });
      }
    }
  });

  /** What a label names: 0 a clock time, 1 a day, 2 a month, 3 a year. */
  const named = (weight: number): number =>
    ["2025-01-02", "2025-02-01", "2026-01-01"]
      .map((date) => utc(`${date}T00:00`))
      .filter((time) => weight >= tickWeight(time - 1, time, "UTC")).length;

  test.each(cases)("labels never crowd and no label is missing: $name", ({ count, weightAt }) => {
    for (const { from, to, minGap } of views(count)) {
      const ticks = selectTicks({ from, to, minGap, weightAt });
      const gap = Math.ceil(minGap);
      const context = { from, to, minGap, ticks };
      ticks.forEach((tick, position) => {
        const distance = tick - (ticks[position - 1] ?? -Infinity);
        expect({ ...context, tick, fits: distance >= minGap }).toEqual({
          ...context,
          tick,
          fits: true,
        });
      });
      // A hole of two gaps has room for one more. It stays empty, and below three gaps, only where a
      // longer unit has begun too close to the label on the left.
      const edges = [from - 1, ...ticks, to + 1];
      edges.slice(1).forEach((edge, position) => {
        const left = edges[position]!;
        const weights = Array.from({ length: edge - left - 1 }, (_, step) =>
          named(weightAt(left + step + 1)),
        );
        const room = weights.slice(gap - 1, 1 - gap || undefined);
        const taken = Math.max(...weights.slice(0, gap - 1)) > Math.max(...room);
        const isView = position === 0 || position === ticks.length;
        const allowed = edge - left < 2 * gap || ((taken || isView) && edge - left < 3 * gap);
        expect({ ...context, left, edge, allowed }).toEqual({
          ...context,
          left,
          edge,
          allowed: true,
        });
      });
    }
  });

  test("a sparse axis has no clock times of days, or months of years, that it does not name", () => {
    const fourHours = series("2025-02-01T00:00", "4h", 200);
    expect(labels(fourHours, "4h", "UTC", { from: 0, to: 120, minGap: 26 })).toEqual([
      "Feb",
      "10",
      "17",
    ]);
    const monthly = series("1950-01-01T00:00", "1M", 500);
    expect(labels(monthly, "1M", "UTC", { from: 0, to: 200, minGap: 26 })).toEqual([
      "1950",
      "1955",
      "1960",
      "1965",
    ]);
  });

  test.each(charts)("a time or day belongs to the label on its left: $name", (chart) => {
    const { weightAt } = weightsOf(chart.bars, chart.timeframe, chart.zone);
    for (const { from, to, minGap } of views(chart.bars.length)) {
      const ticks = selectTicks({ from, to, minGap, weightAt });
      for (const [position, tick] of ticks.slice(1).entries()) {
        const left = ticks[position]!;
        const passed = Array.from({ length: tick - left }, (_, step) => weightAt(left + step + 1));
        const units = { label: named(weightAt(tick)), passed: named(Math.max(...passed)) };
        expect({ minGap, left, tick, units }).toEqual({
          minGap,
          left,
          tick,
          units: { label: units.passed, passed: units.passed },
        });
      }
    }
  });

  test.each(charts)("a boundary only gives way to one as important: $name", (chart) => {
    const { weightAt } = weightsOf(chart.bars, chart.timeframe, chart.zone);
    for (const { from, to, minGap } of views(chart.bars.length)) {
      const gap = Math.ceil(minGap);
      const ticks = selectTicks({ from: from - gap, to: to + gap, minGap, weightAt });
      for (let index = from; index <= to; index += 1) {
        const near = ticks.filter((tick) => Math.abs(tick - index) < gap);
        const heaviest = Math.max(...near.map(weightAt));
        const fair = near.length === 0 || near.includes(index) || heaviest >= weightAt(index);
        expect({ index, minGap, near, fair }).toEqual({ index, minGap, near, fair: true });
      }
    }
  });

  test.each([
    { timeframe: "1h", start: "2024-01-01T00:00", gaps: [5, 13, 25, 40, 100, 400] },
    { timeframe: "1d", start: "2005-01-01T00:00", gaps: [3, 5.5, 8, 20, 40, 100, 200] },
  ] as const)("loading older bars moves no label of a $timeframe chart", (chart) => {
    const { timeframe, start, gaps } = chart;
    const all = series(start, timeframe, 6000);
    for (const minGap of gaps) {
      const view = { from: 1500, to: 5000, minGap };
      const full = selectTicks({ ...view, weightAt: weightsOf(all, timeframe, "UTC").weightAt });
      for (const loaded of [1, 37, 137, 1000]) {
        const { weightAt } = weightsOf(all.slice(loaded), timeframe, "UTC");
        const shifted = { from: view.from - loaded, to: view.to - loaded, minGap, weightAt };
        const ticks = selectTicks(shifted).map((index) => index + loaded);
        expect({ minGap, loaded, ticks }).toEqual({ minGap, loaded, ticks: full });
      }
    }
  });
});

describe("label text", () => {
  const label = (time: string, timeframe: Timeframe, step: number, locale = "en-US"): string =>
    tickLabel(utc(time), tickWeight(utc(time) - step, utc(time), "UTC"), timeframe, "UTC", locale);

  test("shows the unit that has just begun", () => {
    expect(label("2025-01-01T00:00", "1h", HOUR)).toBe("2025");
    expect(label("2025-02-01T00:00", "1h", HOUR)).toBe("Feb");
    expect(label("2025-02-14T00:00", "1h", HOUR)).toBe("14");
    expect(label("2025-02-14T15:30", "30m", 30 * MINUTE)).toBe("15:30");
    expect(label("2025-02-01T00:00", "1h", HOUR, "de-DE")).toBe("Feb");
  });

  test("seconds appear only between whole minutes of a second chart", () => {
    expect(label("2025-02-14T15:30:05", "5s", 5000)).toBe("15:30:05");
    expect(label("2025-02-14T15:30:00", "5s", 5000)).toBe("15:30");
  });

  test("the first bar of a daily or monthly chart never shows a clock", () => {
    const first = (time: string, timeframe: Timeframe): string =>
      tickLabel(utc(time), tickWeight(undefined, utc(time), "UTC"), timeframe, "UTC", "en-US");
    expect(first("2025-02-14T14:30", "1d")).toBe("14");
    expect(first("2025-02-01T05:00", "1M")).toBe("Feb");
  });
});
