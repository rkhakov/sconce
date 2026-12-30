import { bucketStart, timeframeMs } from "../data/timeframe";
import { defineIndicator, sourceField, sourceValues } from "./define";
import { gaps } from "./math";
import type { Plot, Values } from "./types";

const periods = { session: "1d", week: "1w", month: "1M" } as const;

const vwap: Plot = { kind: "line", id: "vwap", label: "VWAP", color: "series7", width: 2 };
const bands: readonly Plot[] = [
  { kind: "fill", id: "band", label: "Band", between: ["upper", "lower"], color: "series7" },
  { kind: "line", id: "upper", label: "Upper band", color: "series7", width: 1.5, dash: "dashed" },
  { kind: "line", id: "lower", label: "Lower band", color: "series7", width: 1.5, dash: "dashed" },
];

export const vwapIndicator = defineIndicator({
  type: "vwap",
  name: "Volume Weighted Average Price",
  shortName: "VWAP",
  placement: "overlay",
  params: {
    anchor: {
      kind: "select",
      label: "Restarts every",
      default: "session",
      options: [
        { value: "session", label: "Session" },
        { value: "week", label: "Week" },
        { value: "month", label: "Month" },
      ],
    },
    source: sourceField("hlc3"),
    showBands: { kind: "boolean", label: "Show bands", default: false },
    multiplier: { kind: "number", label: "Standard deviations", default: 1, min: 0, step: 0.1 },
  },
  plots: ({ showBands }) => (showBands ? [...bands, vwap] : [vwap]),
  compute(bars, { anchor, source, showBands, multiplier }, { timezone }): Record<string, Values> {
    const prices = sourceValues(bars, source);
    const average = gaps(bars.length);
    const deviation = gaps(bars.length);
    let end = -Infinity;
    let volume = 0;
    let mean = 0;
    let spread = 0;
    bars.forEach((bar, i) => {
      if (bar.time >= end) {
        const period = periods[anchor];
        const start = bucketStart(bar.time, period, timezone);
        // Days and months differ in length, but half a period too far is always in the next one.
        end = bucketStart(start + 1.5 * timeframeMs(period), period, timezone);
        volume = mean = spread = 0;
      }
      const before = volume;
      volume += bar.volume;
      // Nothing has traded yet, so there is no average.
      if (volume === 0) return;
      const distance = prices[i]! - mean;
      const share = bar.volume / volume;
      mean += distance * share;
      // Only positive terms are added, so the root below always exists.
      spread += distance * distance * before * share;
      average[i] = mean;
      deviation[i] = Math.sqrt(spread / volume);
    });
    if (!showBands) return { vwap: average };
    return {
      vwap: average,
      upper: average.map((value, i) => value + multiplier * deviation[i]!),
      lower: average.map((value, i) => value - multiplier * deviation[i]!),
    };
  },
});
