import type { Bar, BarInput } from "../types";

/**
 * Checks bars that come from the host and copies them, so later changes to the host's array have no
 * effect. Bars without a finite time and prices are left out and counted in `dropped`. Unsorted
 * input is sorted, and of several bars with the same time the last one stays.
 */
export const normalizeBars = (input: readonly BarInput[]): { bars: Bar[]; dropped: number } => {
  const bars: Bar[] = [];
  let ascending = true;
  let previous = -Infinity;
  for (const { time, open, high, low, close, volume } of input) {
    const valid =
      Number.isFinite(time) &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close);
    if (!valid) continue;
    if (time <= previous) ascending = false;
    previous = time;
    bars.push({ time, open, high, low, close, volume: Number.isFinite(volume) ? volume! : 0 });
  }
  const dropped = input.length - bars.length;
  if (ascending) return { bars, dropped };
  bars.sort((a, b) => a.time - b.time);
  return { bars: bars.filter((bar, index) => bar.time !== bars[index + 1]?.time), dropped };
};
