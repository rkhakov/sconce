import { describe, expect, test } from "vitest";
import { zoneOffset } from "../src/data/timezone";
import { localParts } from "./helpers";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const ZONES = [
  "UTC",
  "America/New_York",
  "Asia/Kolkata",
  "Asia/Kathmandu",
  "Australia/Lord_Howe",
  "Africa/Casablanca",
];

/** What a wall clock in the zone shows, straight from the platform. */
const wallClock = (zone: string) => {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  return (time: number) => {
    const parts = Object.fromEntries(
      format.formatToParts(time).map(({ type, value }) => [type, Number(value)]),
    );
    const { year, month, day, hour, minute, second } = parts as Record<string, number>;
    return { year, month, day, hour, minute, second };
  };
};

/** Deterministic, so that a failure can be repeated. */
const randomFrom = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
};

describe("time zones", () => {
  test.each(ZONES)("%s shows the same clock as the platform at any time", (zone) => {
    const expected = wallClock(zone);
    const random = randomFrom(7);
    const start = Date.UTC(1900, 0, 1);
    const end = Date.UTC(2040, 0, 1);
    for (let run = 0; run < 4000; run += 1) {
      const time = Math.floor(start + random() * (end - start));
      const { weekday, ...clock } = localParts(time, zone);
      expect({ time, ...clock }).toEqual({ time, ...expected(time) });
    }
  });

  test("the clock changes at the exact moment daylight saving time starts and ends", () => {
    const changes = [
      ["America/New_York", Date.UTC(2025, 2, 9, 7), -5 * HOUR, -4 * HOUR],
      ["America/New_York", Date.UTC(2025, 10, 2, 6), -4 * HOUR, -5 * HOUR],
      ["Australia/Lord_Howe", Date.UTC(2025, 3, 5, 15), 11 * HOUR, 10.5 * HOUR],
      ["Australia/Lord_Howe", Date.UTC(2025, 9, 4, 15, 30), 10.5 * HOUR, 11 * HOUR],
      // Morocco turns its clocks back for Ramadan.
      ["Africa/Casablanca", Date.UTC(2025, 1, 23, 2), HOUR, 0],
      ["Africa/Casablanca", Date.UTC(2025, 3, 6, 2), 0, HOUR],
    ] as const;
    for (const [zone, change, before, after] of changes) {
      expect([zone, zoneOffset(change - 1, zone), zoneOffset(change, zone)]).toEqual([
        zone,
        before,
        after,
      ]);
    }
  });

  test("zones may be half or three quarters of an hour apart", () => {
    const time = Date.UTC(2025, 0, 14);
    expect(zoneOffset(time, "Asia/Kolkata")).toBe(5.5 * HOUR);
    expect(zoneOffset(time, "Asia/Kathmandu")).toBe(5 * HOUR + 45 * MINUTE);
    expect(zoneOffset(time, "UTC")).toBe(0);
  });

  test("the local date and weekday can differ from the UTC ones", () => {
    // Wednesday 01:30 in London is still Tuesday evening in New York.
    expect(localParts(Date.UTC(2025, 0, 15, 1, 30, 5), "America/New_York")).toEqual({
      year: 2025,
      month: 1,
      day: 14,
      hour: 20,
      minute: 30,
      second: 5,
      weekday: 2,
    });
  });

  test("an unknown zone is refused", () => {
    expect(() => zoneOffset(0, "Mars/Olympus")).toThrow(RangeError);
  });
});
