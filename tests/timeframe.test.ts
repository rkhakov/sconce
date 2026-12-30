import { describe, expect, test } from "vitest";
import {
  bucketStart,
  countSteps,
  isIntraday,
  isTimeframe,
  parseTimeframe,
  resample,
  stepTime,
  timeframeMs,
} from "../src/data/timeframe";
import { localParts } from "./helpers";
import type { Bar, Timeframe } from "../src/types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NEW_YORK = "America/New_York";
const utc = (text: string): number => Date.parse(`${text}Z`);
const iso = (time: number): string => new Date(time).toISOString().slice(0, 16);
/** Start of the bucket, written in UTC. */
const bucket = (time: string, timeframe: Timeframe, zone: string): string =>
  iso(bucketStart(utc(time), timeframe, zone));

describe("timeframe names", () => {
  test("a timeframe is a positive whole count and a unit", () => {
    for (const valid of ["1s", "5m", "90m", "4h", "1d", "2w", "1M"])
      expect([valid, isTimeframe(valid)]).toEqual([valid, true]);
    for (const invalid of ["", "m", "0m", "-1m", "1.5h", "01h", "1e2m", "1D", "1y", "5m ", 5, null])
      expect([invalid, isTimeframe(invalid)]).toEqual([invalid, false]);
  });

  test("minutes and months are told apart by case", () => {
    expect(parseTimeframe("3m")).toEqual({ count: 3, unit: "m" });
    expect(parseTimeframe("3M")).toEqual({ count: 3, unit: "M" });
  });

  test("a malformed timeframe throws and is quoted in the message", () => {
    expect(() => parseTimeframe("abc" as Timeframe)).toThrow('"abc"');
  });

  test("only seconds, minutes and hours are intraday", () => {
    const intraday = (["30s", "15m", "12h", "1d", "1w", "1M"] as const).filter(isIntraday);
    expect(intraday).toEqual(["30s", "15m", "12h"]);
  });

  test("a month counts as 30 days when only a length is needed", () => {
    expect(timeframeMs("15m")).toBe(15 * MINUTE);
    expect(timeframeMs("2w")).toBe(14 * DAY);
    expect(timeframeMs("1M")).toBe(30 * DAY);
  });
});

describe("stepping from bar to bar", () => {
  test("monthly bars on the 1st stay on the 1st, through leap years and backwards", () => {
    expect(iso(stepTime(utc("2024-01-01T00:00"), "1M", 2, "UTC"))).toBe("2024-03-01T00:00");
    expect(iso(stepTime(utc("2024-01-01T00:00"), "1M", -11, "UTC"))).toBe("2023-02-01T00:00");
    expect(iso(stepTime(utc("2024-01-01T00:00"), "3M", 5, "UTC"))).toBe("2025-04-01T00:00");
  });

  test("monthly bars dated at midnight in India stay on the 1st there", () => {
    // Midnight in India on 1 February is 18:30 UTC on 31 January.
    const february = utc("2025-01-31T18:30");
    expect(iso(stepTime(february, "1M", 1, "UTC"))).toBe("2025-02-28T18:30");
    expect(iso(stepTime(february, "1M", 2, "UTC"))).toBe("2025-03-31T18:30");
  });

  test("monthly bars dated on the last trading day do not skip February", () => {
    const steps = [0, 1, 2, 3].map((step) =>
      iso(stepTime(utc("2026-01-30T00:00"), "1M", step, "UTC")),
    );
    expect(steps.map((time) => time.slice(0, 7))).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
    ]);
  });

  test("days, weeks and months keep starting at midnight when the clocks change", () => {
    // New York is 4 hours behind UTC until 1 November 2026, then 5.
    const steps = (start: string, timeframe: Timeframe) =>
      [1, 2, 3].map((step) => iso(stepTime(utc(start), timeframe, step, NEW_YORK)));
    expect(steps("2026-10-31T04:00", "1d")).toEqual([
      "2026-11-01T04:00",
      "2026-11-02T05:00",
      "2026-11-03T05:00",
    ]);
    expect(steps("2026-10-19T04:00", "1w")).toEqual([
      "2026-10-26T04:00",
      "2026-11-02T05:00",
      "2026-11-09T05:00",
    ]);
    expect(steps("2026-10-01T04:00", "1M")).toEqual([
      "2026-11-01T04:00",
      "2026-12-01T05:00",
      "2027-01-01T05:00",
    ]);
    // In Chile the clocks skip midnight, so that day starts at 1:00.
    const chile = stepTime(utc("2025-09-06T04:00"), "1d", 1, "America/Santiago");
    expect(localParts(chile, "America/Santiago")).toMatchObject({ day: 7, hour: 1 });
  });

  const starts = [
    ["1969-11-01T00:00", "UTC"],
    ["2024-02-29T00:00", "UTC"],
    ["2025-01-31T18:30", "Asia/Kolkata"],
    ["2025-01-31T18:30", "UTC"],
    ["2025-01-14T14:30", NEW_YORK],
    ["2026-07-01T04:00", NEW_YORK],
    ["2026-01-30T05:00", NEW_YORK],
    ["2025-06-01T14:00", "Australia/Sydney"],
    ["2025-06-01T04:00", "America/Santiago"],
  ] as const;
  const timeframes = ["1s", "5m", "4h", "1d", "3d", "1w", "1M", "3M", "7M"] as const;

  test("counting steps undoes stepping, in both directions", () => {
    for (const [start, zone] of starts)
      for (const timeframe of timeframes)
        for (let steps = -60; steps <= 60; steps += 1) {
          const time = stepTime(utc(start), timeframe, steps, zone);
          const counted = countSteps(utc(start), time, timeframe, zone);
          expect([start, zone, timeframe, counted]).toEqual([start, zone, timeframe, steps]);
        }
  });

  test("a time inside a bar belongs to that bar until the next one opens", () => {
    for (const [start, zone] of starts)
      for (const timeframe of timeframes)
        for (let steps = -60; steps <= 60; steps += 1) {
          const next = stepTime(utc(start), timeframe, steps + 1, zone);
          const counted = countSteps(utc(start), next - 1, timeframe, zone);
          expect([start, zone, timeframe, counted]).toEqual([start, zone, timeframe, steps]);
        }
  });
});

describe("buckets", () => {
  test("a week starts on Monday", () => {
    // 12 January 2025 is a Sunday, the 13th a Monday.
    expect(bucket("2025-01-12T23:59", "1w", "UTC")).toBe("2025-01-06T00:00");
    expect(bucket("2025-01-13T00:00", "1w", "UTC")).toBe("2025-01-13T00:00");
  });

  test("a day starts at local midnight", () => {
    expect(bucket("2025-01-15T03:00", "1d", NEW_YORK)).toBe("2025-01-14T05:00");
    expect(bucket("2025-01-15T03:00", "1d", "Asia/Kolkata")).toBe("2025-01-14T18:30");
  });

  test("a month starts on the 1st, local time, also when the clocks changed since", () => {
    expect(bucket("2025-03-20T12:00", "1M", NEW_YORK)).toBe("2025-03-01T05:00");
    expect(bucket("2025-11-20T12:00", "1M", NEW_YORK)).toBe("2025-11-01T04:00");
    expect(bucket("2025-03-20T12:00", "1M", "UTC")).toBe("2025-03-01T00:00");
  });

  test("quarters start in January, April, July and October", () => {
    expect(bucket("2025-03-31T12:00", "3M", "UTC")).toBe("2025-01-01T00:00");
    expect(bucket("1968-12-31T12:00", "3M", "UTC")).toBe("1968-10-01T00:00");
    expect(bucket("2025-08-15T12:00", "12M", "UTC")).toBe("2025-01-01T00:00");
  });

  test("groups of days and weeks are of equal length and do not restart with the month", () => {
    for (const timeframe of ["3d", "2w"] as const) {
      const first = bucketStart(utc("2025-01-30T00:00"), timeframe, "UTC");
      const next = first + timeframeMs(timeframe);
      expect(bucketStart(next - 1, timeframe, "UTC")).toBe(first);
      expect(bucketStart(next, timeframe, "UTC")).toBe(next);
    }
    expect(localParts(bucketStart(utc("2025-01-30T00:00"), "2w", "UTC"), "UTC").weekday).toBe(1);
  });

  test("4h buckets sit at 0, 4, 8, 12, 16 and 20 o'clock local time all year", () => {
    expect(bucket("2025-01-14T14:30", "4h", NEW_YORK)).toBe("2025-01-14T13:00");
    expect(bucket("2025-07-14T14:30", "4h", NEW_YORK)).toBe("2025-07-14T12:00");
    expect(bucket("2025-07-14T14:30", "4h", "Asia/Kolkata")).toBe("2025-07-14T14:30");
  });

  test("sizes that do not divide a day start over at midnight", () => {
    expect(bucket("2025-01-14T22:00", "7h", "UTC")).toBe("2025-01-14T21:00");
    expect(bucket("2025-01-15T00:00", "7h", "UTC")).toBe("2025-01-15T00:00");
    expect(bucket("2025-01-15T07:00", "7h", "UTC")).toBe("2025-01-15T07:00");
  });

  test("the hour that is repeated in autumn gives two hourly bars", () => {
    expect(bucket("2025-11-02T05:30", "1h", NEW_YORK)).toBe("2025-11-02T05:00");
    expect(bucket("2025-11-02T06:30", "1h", NEW_YORK)).toBe("2025-11-02T06:00");
  });

  test("the 4h bar over a clock change is an hour longer or shorter", () => {
    expect(bucket("2025-11-02T08:59", "4h", NEW_YORK)).toBe("2025-11-02T04:00");
    expect(bucket("2025-11-02T09:00", "4h", NEW_YORK)).toBe("2025-11-02T09:00");
    expect(bucket("2025-03-09T07:59", "4h", NEW_YORK)).toBe("2025-03-09T05:00");
    expect(bucket("2025-03-09T08:00", "4h", NEW_YORK)).toBe("2025-03-09T08:00");
  });

  test("a day whose midnight is skipped starts when the clocks change", () => {
    // Beirut went from 00:00 to 01:00 on 31 March 2024.
    expect(bucket("2024-03-31T12:00", "1d", "Asia/Beirut")).toBe("2024-03-30T22:00");
    expect(bucket("2024-03-30T21:59", "1d", "Asia/Beirut")).toBe("2024-03-29T22:00");
  });

  test("a day has one bar, also where the clocks go back from 01:00 to 00:00", () => {
    for (const [zone, midnight] of [
      ["America/Havana", "2025-11-02T04:00"],
      ["Atlantic/Azores", "2025-10-26T00:00"],
    ] as const)
      for (const hour of [0, 0.5, 1, 1.5, 12, 24.5]) {
        const time = iso(utc(midnight) + hour * HOUR);
        expect([zone, time, bucket(time, "1d", zone)]).toEqual([zone, time, midnight]);
      }
  });

  test("buckets follow each other without gaps or overlaps through every clock change", () => {
    const changes = [
      [NEW_YORK, "2025-03-09T07:00"],
      [NEW_YORK, "2025-11-02T06:00"],
      ["Australia/Lord_Howe", "2025-04-05T15:00"],
      ["Australia/Lord_Howe", "2025-10-04T15:30"],
      ["Africa/Casablanca", "2025-02-23T02:00"],
      ["Africa/Casablanca", "2025-04-06T02:00"],
      ["Asia/Kolkata", "2025-04-06T02:00"],
    ] as const;
    const timeframes = ["5m", "15m", "45m", "50m", "1h", "90m", "2h", "4h", "7h", "1d"] as const;
    for (const [zone, change] of changes)
      for (const timeframe of timeframes) {
        let start = -Infinity;
        for (let time = utc(change) - DAY; time < utc(change) + DAY; time += 5 * MINUTE) {
          const next = bucketStart(time, timeframe, zone);
          if (next !== start) {
            // A new bucket opens at the first moment that belongs to it, and it is its own start.
            expect([zone, timeframe, iso(time), next > start]).toEqual([
              zone,
              timeframe,
              iso(time),
              true,
            ]);
            expect(bucketStart(next, timeframe, zone)).toBe(next);
            expect(time - next).toBeLessThan(start === -Infinity ? 2 * DAY : 5 * MINUTE);
          }
          start = next;
        }
      }
  });
});

describe("resampling", () => {
  const bar = (time: string, open: number, high: number, low: number, close: number): Bar => ({
    time: utc(time),
    open,
    high,
    low,
    close,
    volume: 10,
  });

  test("a longer bar opens with its first bar, closes with its last and spans them all", () => {
    const bars = [
      bar("2025-01-14T10:30", 5, 6, 4, 5.5),
      bar("2025-01-14T10:45", 5.5, 9, 5, 8),
      bar("2025-01-14T11:00", 8, 8.5, 2, 3),
    ];
    expect(resample(bars, "1h", "UTC")).toEqual([
      { ...bar("2025-01-14T10:00", 5, 9, 4, 8), volume: 20 },
      bar("2025-01-14T11:00", 8, 8.5, 2, 3),
    ]);
  });

  test("the source bars are left as they were", () => {
    const bars = [bar("2025-01-14T10:00", 1, 2, 1, 2), bar("2025-01-14T10:30", 2, 3, 2, 3)];
    const copy = structuredClone(bars);
    resample(bars, "1h", "UTC");
    expect(bars).toEqual(copy);
  });

  test("days are cut at midnight in the given zone and nothing is lost", () => {
    const hourly = Array.from({ length: 24 * 400 }, (_, hour) => ({
      time: utc("2024-12-01T00:00") + hour * HOUR,
      open: hour,
      high: hour + 1,
      low: hour - 1,
      close: hour,
      volume: 1,
    }));
    const daily = resample(hourly, "1d", NEW_YORK);
    expect(daily.reduce((sum, { volume }) => sum + volume, 0)).toBe(hourly.length);
    expect(new Set(daily.slice(1).map(({ time }) => localParts(time, NEW_YORK).hour))).toEqual(
      new Set([0]),
    );
    // The days on which the clocks change have 23 and 25 hours.
    const lengths = new Set(daily.slice(1, -1).map(({ volume }) => volume));
    expect(lengths).toEqual(new Set([23, 24, 25]));
  });
});
