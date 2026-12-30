import { monthIndex, parseTimeframe } from "../data/timeframe";
import { wallTime } from "../data/timezone";
import type { Bar, Timeframe, TimeframeUnit } from "../types";
import { formatDate } from "./format";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Boundaries by weight, lightest first. Each one is also a boundary of all those before it. */
const CLOCK_STEPS = [
  5 * SECOND,
  15 * SECOND,
  30 * SECOND,
  MINUTE,
  5 * MINUTE,
  15 * MINUTE,
  30 * MINUTE,
  HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  DAY,
];
/** Months, quarters, then 1, 5, 10, 50 and 100 years, so that a zoomed-out axis has round dates. */
const MONTH_STEPS = [1, 3, 12, 60, 120, 600, 1200];

const MINUTE_WEIGHT = CLOCK_STEPS.indexOf(MINUTE) + 1;
const DAY_WEIGHT = CLOCK_STEPS.length;
const WEEK_WEIGHT = DAY_WEIGHT + 1;
const MONTH_WEIGHT = WEEK_WEIGHT + 1;
const YEAR_WEIGHT = MONTH_WEIGHT + MONTH_STEPS.indexOf(12);

/** What a label of this weight names, see `tickLabel`. A longer unit has a higher number. */
const labelUnit = (weight: number): number =>
  [DAY_WEIGHT, MONTH_WEIGHT, YEAR_WEIGHT].filter((lightest) => weight >= lightest).length;

const crosses = (from: number, to: number, step: number): boolean =>
  Math.floor(from / step) !== Math.floor(to / step);

/** Both arguments are local wall time. */
const wallWeight = (previous: number, wall: number): number => {
  let weight = 0;
  while (weight < DAY_WEIGHT && crosses(previous, wall, CLOCK_STEPS[weight]!)) weight += 1;
  if (weight < DAY_WEIGHT) return weight;

  const month = monthIndex(wall);
  const previousMonth = monthIndex(previous);
  let steps = 0;
  while (steps < MONTH_STEPS.length && crosses(previousMonth, month, MONTH_STEPS[steps]!)) {
    steps += 1;
  }
  if (steps > 0) return WEEK_WEIGHT + steps;
  // Day 4, 5 January 1970, was a Monday.
  return crosses(previous - 4 * DAY, wall - 4 * DAY, 7 * DAY) ? WEEK_WEIGHT : DAY_WEIGHT;
};

/**
 * How important the calendar boundary between two neighboring bars is: 0 for none, then rising from
 * 5 seconds up to a century. Without a previous bar, `time` counts if it is on a boundary itself.
 */
export const tickWeight = (previous: number | undefined, time: number, zone: string): number =>
  wallWeight(wallTime(previous ?? time - 1, zone), wallTime(time, zone));

/** `tickWeight` of every bar. */
export const tickWeights = (bars: readonly Bar[], zone: string): Uint8Array => {
  const weights = new Uint8Array(bars.length);
  if (!bars.length) return weights;
  let previous = wallTime(bars[0]!.time - 1, zone);
  for (let index = 0; index < bars.length; index += 1) {
    const wall = wallTime(bars[index]!.time, zone);
    weights[index] = wallWeight(previous, wall);
    previous = wall;
  }
  return weights;
};

interface TickQuery {
  /** Visible bar indexes, both ends inclusive. May lie outside the data. */
  from: number;
  to: number;
  /** Least distance between two labels, in bars. */
  minGap: number;
  /** Must answer for any index, also a few label widths outside `from` and `to`. */
  weightAt(index: number): number;
}

/** Wider than any stretch without a peak on a real calendar. The longest is a week of dense days. */
const CELL_GAPS = 10;
const UNREAD = 255;

/**
 * Picks the bars that get a label: the heaviest boundaries first, from left to right, then lighter
 * ones wherever a label still fits and cannot be misread.
 *
 * Labels would flicker while panning if the result depended on `from` and `to`, so the selection
 * starts from anchors, bars that have a label in any view. What goes between two anchors depends on
 * nothing outside them. An anchor is a peak: a bar without an equal or heavier one closer than
 * `minGap`. Where even the heaviest boundaries are too dense for peaks, every 10th gap has one.
 */
export const selectTicks = ({ from, to, minGap, weightAt }: TickQuery): number[] => {
  const gap = Math.max(1, Math.ceil(minGap));
  const cell = CELL_GAPS * gap;
  const ticks: number[] = [];

  // Weights past the data are slow to get and needed several times. An anchor is at most 3 cells away.
  const first = Math.floor(from) - 3 * cell;
  const weights = new Uint8Array(Math.ceil(to) + 3 * cell - first).fill(UNREAD);
  const read = (index: number): number => {
    const weight = weights[index - first]!;
    return weight === UNREAD ? (weights[index - first] = weightAt(index)) : weight;
  };

  const isPeak = (index: number): boolean => {
    const weight = read(index);
    for (let distance = 1; distance < gap; distance += 1) {
      if (read(index - distance) >= weight || read(index + distance) >= weight) return false;
    }
    return true;
  };

  /** The leftmost of the heaviest bars. The caller knows that none is heavier than `limit`. */
  const heaviest = (start: number, end: number, limit: number): number => {
    let best = start;
    for (let index = start + 1; index <= end && read(best) < limit; index += 1) {
      if (read(index) > read(best)) best = index;
    }
    return best;
  };

  /** The anchor that belongs to `index`, if any: a peak itself, or the one of a cell without peaks. */
  const anchorAt = (index: number): number | undefined => {
    if (isPeak(index)) return index;
    if (index % cell !== 0) return undefined;
    for (let near = index - cell / 2; near < index + cell / 2; near += 1) {
      if (isPeak(near)) return undefined;
    }
    return heaviest(index, index + gap - 1, Infinity);
  };

  const add = (index: number): void => {
    if (index >= from && index <= to) ticks.push(index);
  };
  const fill = (left: number, right: number, limit: number): void => {
    if (right - left < 2 * gap || right <= from || left >= to) return;
    const middle = heaviest(left + gap, right - gap, limit);
    // After a midnight that got no label, a clock time would read as one of the day before. The same
    // goes for days and months. A hole of less than 3 gaps is better.
    const skipped = heaviest(left + 1, left + gap - 1, Infinity);
    if (labelUnit(read(skipped)) > labelUnit(read(middle))) return;
    fill(left, middle, read(middle));
    add(middle);
    fill(middle, right, read(middle));
  };

  let index = Math.floor(from);
  let left = anchorAt(index);
  while (left === undefined || left > from) left = anchorAt((index -= 1));
  while (left <= to) {
    const right = anchorAt((index += 1));
    if (right === undefined || right <= left) continue;
    add(left);
    fill(left, right, Infinity);
    left = right;
  }
  return ticks;
};

const lightestWeight = (unit: TimeframeUnit): number => {
  if (unit === "M") return MONTH_WEIGHT;
  return unit === "d" || unit === "w" ? DAY_WEIGHT : 0;
};

/** `2025` on a year boundary, `Feb` on a month, `14` on a day, `15:30` below that. */
export const tickLabel = (
  time: number,
  weight: number,
  timeframe: Timeframe,
  zone: string,
  locale: string,
): string => {
  const { unit } = parseTimeframe(timeframe);
  const shown = Math.max(weight, lightestWeight(unit));
  if (shown >= YEAR_WEIGHT) return formatDate(time, "year", zone, locale);
  if (shown >= MONTH_WEIGHT) return formatDate(time, "month", zone, locale);
  if (shown >= DAY_WEIGHT) return formatDate(time, "day", zone, locale);
  const seconds = unit === "s" && shown < MINUTE_WEIGHT;
  return formatDate(time, seconds ? "clockSeconds" : "clock", zone, locale);
};
