import type { Bar, Timeframe, TimeframeUnit } from "../types";
import { findOffsetChange, wallTime, zoneOffset } from "./timezone";

const DAY = 86_400_000;

const UNIT_MS: Record<TimeframeUnit, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: DAY,
  w: 7 * DAY,
  M: 30 * DAY,
};

const PATTERN = /^([1-9]\d*)([smhdwM])$/;

interface TimeframeParts {
  count: number;
  unit: TimeframeUnit;
}

export const isTimeframe = (value: unknown): value is Timeframe =>
  typeof value === "string" && PATTERN.test(value);

/** Throws when `timeframe` is not a positive whole count followed by a unit. */
export const parseTimeframe = (timeframe: Timeframe): TimeframeParts => {
  const match = PATTERN.exec(timeframe);
  if (!match) {
    throw new Error(`Invalid timeframe "${timeframe}". Expected a form like 5m, 4h, 1d, 1w or 1M.`);
  }
  return { count: Number(match[1]), unit: match[2] as TimeframeUnit };
};

/** Nominal length. A month counts as 30 days. */
export const timeframeMs = (timeframe: Timeframe): number => {
  const { count, unit } = parseTimeframe(timeframe);
  return count * UNIT_MS[unit];
};

/** True for seconds, minutes and hours. */
export const isIntraday = (timeframe: Timeframe): boolean =>
  UNIT_MS[parseTimeframe(timeframe).unit] < DAY;

/** Calendar months since January 1900, and the start of such a month. Both in UTC. */
export const monthIndex = (time: number): number => {
  const date = new Date(time);
  return (date.getUTCFullYear() - 1900) * 12 + date.getUTCMonth();
};
const monthStart = (index: number): number => Date.UTC(1900, index);

// Midnight on the 1st east of Greenwich is still the last day of the previous month in UTC. Looking
// a day ahead finds the month the bar is meant for.
const barMonth = (time: number): number => monthIndex(time + DAY);

/** The instant at which clocks in `zone` show `wall`. `near` is an instant not far from it. */
const timeAtWall = (wall: number, near: number, zone: string): number => {
  const time = wall - zoneOffset(wall - zoneOffset(near, zone), zone);
  // Clocks that go forward at midnight skip it. The day then starts with the first time they show.
  return time + Math.max(0, wall - wallTime(time, zone));
};

/**
 * Time of the bar `steps` bars later, or earlier when negative. Days and longer follow the calendar
 * of `zone`: they are not always 24 hours apart.
 */
export const stepTime = (
  time: number,
  timeframe: Timeframe,
  steps: number,
  zone: string,
): number => {
  const { count, unit } = parseTimeframe(timeframe);
  const length = count * UNIT_MS[unit];
  if (UNIT_MS[unit] < DAY) return time + steps * length;
  const wall = wallTime(time, zone);
  if (unit !== "M") return timeAtWall(wall + steps * length, time + steps * length, zone);
  const month = barMonth(wall);
  const target = month + steps * count;
  // The 30th of January is followed by the last day of February.
  const day = Math.min(monthStart(target) + wall - monthStart(month), monthStart(target + 1) - DAY);
  return timeAtWall(day, day, zone);
};

/** How many whole bars lie between two times. The inverse of `stepTime`; rounds down. */
export const countSteps = (
  from: number,
  to: number,
  timeframe: Timeframe,
  zone: string,
): number => {
  const { count, unit } = parseTimeframe(timeframe);
  const length = count * UNIT_MS[unit];
  if (UNIT_MS[unit] < DAY) return Math.floor((to - from) / length);
  const [start, end] = [wallTime(from, zone), wallTime(to, zone)];
  if (unit !== "M") return Math.floor((end - start) / length);
  let steps = Math.floor((barMonth(end) - barMonth(start)) / count);
  while (stepTime(from, timeframe, steps, zone) > to) steps -= 1;
  return steps;
};

/** Start of the bucket that holds `wall`, both in local wall time. */
const floorWall = (wall: number, { count, unit }: TimeframeParts): number => {
  const day = Math.floor(wall / DAY);
  switch (unit) {
    case "s":
    case "m":
    case "h": {
      const size = count * UNIT_MS[unit];
      // Sizes that do not divide a day, such as 7h, start over at midnight.
      const origin = size < DAY ? day * DAY : 0;
      return origin + Math.floor((wall - origin) / size) * size;
    }
    case "d":
      return Math.floor(day / count) * count * DAY;
    case "w": {
      // Day 4, 5 January 1970, was a Monday.
      const days = 7 * count;
      return (4 + Math.floor((day - 4) / days) * days) * DAY;
    }
    case "M":
      return monthStart(Math.floor(monthIndex(wall) / count) * count);
  }
};

/**
 * The last instant up to `time` at which the wall clock reached the start of a bucket. Clocks that go
 * back can reach it twice: that makes two intraday bars, but still one day.
 */
const floorTime = (time: number, parts: TimeframeParts, zone: string): number => {
  const offset = zoneOffset(time, zone);
  const start = floorWall(time + offset, parts) - offset;
  if (zoneOffset(start, zone) === offset) {
    const last = start - 1;
    const again = UNIT_MS[parts.unit] >= DAY && last + zoneOffset(last, zone) >= start + offset;
    return again ? floorTime(last, parts, zone) : start;
  }

  // The clocks changed since the bucket started. If they skipped its start, it starts at the change.
  const change = findOffsetChange(start, time, (at) => zoneOffset(at, zone));
  const last = change - 1;
  const skipped = floorWall(change + offset, parts) > last + zoneOffset(last, zone);
  return skipped ? change : floorTime(last, parts, zone);
};

/**
 * Start (UTC) of the bucket that holds `time`, on the wall clock of `zone`. Intraday buckets count
 * from local midnight, weeks start on Monday, months on the 1st. Longer counts do not restart every
 * year: `3d` and `2w` are counted from 1970 and `3M` from January 1900, so quarters are calendar ones.
 */
export const bucketStart = (time: number, timeframe: Timeframe, zone: string): number =>
  floorTime(time, parseTimeframe(timeframe), zone);

/** Merges ascending bars into a longer timeframe. */
export const resample = (bars: readonly Bar[], timeframe: Timeframe, zone: string): Bar[] => {
  const parts = parseTimeframe(timeframe);
  const merged: Bar[] = [];
  let current: Bar | undefined;
  for (const bar of bars) {
    const time = floorTime(bar.time, parts, zone);
    if (current?.time === time) {
      current.high = Math.max(current.high, bar.high);
      current.low = Math.min(current.low, bar.low);
      current.close = bar.close;
      current.volume += bar.volume;
    } else {
      current = { ...bar, time };
      merged.push(current);
    }
  }
  return merged;
};
