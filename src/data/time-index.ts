import type { Bar, Timeframe } from "../types";
import { countSteps, stepTime, timeframeMs } from "./timeframe";

/** Index of the last bar with `time <= time`, or -1. */
export const lastAtOrBefore = (bars: readonly Bar[], time: number): number => {
  let low = 0;
  let high = bars.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (bars[middle]!.time <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
};

/**
 * Bar that holds `time`. Continues in whole timeframe steps before the first and after the last.
 * `zone` is where the market counts days.
 */
export const indexOfTime = (
  bars: readonly Bar[],
  timeframe: Timeframe,
  time: number,
  zone: string,
): number => {
  const index = lastAtOrBefore(bars, time);
  if (index < 0) return bars.length ? countSteps(bars[0]!.time, time, timeframe, zone) : 0;
  if (index < bars.length - 1) return index;
  return index + countSteps(bars[index]!.time, time, timeframe, zone);
};

/** Open time of the bar at `index`, extrapolated past both ends of the data. NaN without data. */
export const timeOfIndex = (
  bars: readonly Bar[],
  timeframe: Timeframe,
  index: number,
  zone: string,
): number => {
  if (!bars.length) return NaN;
  if (index < 0) return stepTime(bars[0]!.time, timeframe, index, zone);
  const last = bars.length - 1;
  return index > last
    ? stepTime(bars[last]!.time, timeframe, index - last, zone)
    : bars[index]!.time;
};

/**
 * Average distance of the loaded bars where a market closes at night or on weekends, or null where
 * it does not. Counting whole bars back from the first one would put an anchor of last year several
 * times too far away there, and tilt the line that starts at it.
 */
const sparseStep = (bars: readonly Bar[], timeframe: Timeframe): number | null => {
  if (bars.length < 2) return null;
  const average = (bars.at(-1)!.time - bars[0]!.time) / (bars.length - 1);
  return average > 1.1 * timeframeMs(timeframe) ? average : null;
};

/**
 * Bar on which an anchor of a drawing is shown. Its time is the opening time of a bar, perhaps on
 * another timeframe. A day opens at midnight, when a stock has no hourly bars: that means the next
 * bar, which belongs to the day, and not the one before.
 */
export const indexOfAnchor = (
  bars: readonly Bar[],
  timeframe: Timeframe,
  time: number,
  zone: string,
): number => {
  const index = indexOfTime(bars, timeframe, time, zone);
  if (index < 0) {
    const step = sparseStep(bars, timeframe);
    return step ? Math.min(-1, Math.round((time - bars[0]!.time) / step)) : index;
  }
  const inGap = index < bars.length - 1 && time >= stepTime(bars[index]!.time, timeframe, 1, zone);
  return inGap ? index + 1 : index;
};

/** Time of an anchor placed at `index`. The inverse of `indexOfAnchor`. */
export const timeOfAnchor = (
  bars: readonly Bar[],
  timeframe: Timeframe,
  index: number,
  zone: string,
): number => {
  const step = index < 0 && sparseStep(bars, timeframe);
  return step
    ? Math.round(bars[0]!.time + index * step)
    : timeOfIndex(bars, timeframe, index, zone);
};

/** Continuous versions, for ranges: half way between two bars is half way between their times. */
export const timeOfLogical = (
  bars: readonly Bar[],
  timeframe: Timeframe,
  logical: number,
  zone: string,
): number => {
  const index = Math.floor(logical);
  const start = timeOfIndex(bars, timeframe, index, zone);
  return start + (logical - index) * (timeOfIndex(bars, timeframe, index + 1, zone) - start);
};

export const logicalOfTime = (
  bars: readonly Bar[],
  timeframe: Timeframe,
  time: number,
  zone: string,
): number => {
  const index = indexOfTime(bars, timeframe, time, zone);
  const start = timeOfIndex(bars, timeframe, index, zone);
  return index + (time - start) / (timeOfIndex(bars, timeframe, index + 1, zone) - start);
};
