import { defineIndicator, lengthField, sourceValues } from "./define";
import { highest, lowest, sma } from "./math";

export const stochasticIndicator = defineIndicator({
  type: "stochastic",
  name: "Stochastic",
  shortName: "Stoch",
  placement: "pane",
  params: {
    length: lengthField(14, "%K length"),
    smoothing: lengthField(1, "%K smoothing"),
    signal: lengthField(3, "%D smoothing"),
  },
  plots: [
    { kind: "level", id: "upper", label: "Overbought", value: 80, color: "muted", dash: "dashed" },
    { kind: "level", id: "lower", label: "Oversold", value: 20, color: "muted", dash: "dashed" },
    { kind: "line", id: "k", label: "%K", color: "series1", width: 1.5 },
    { kind: "line", id: "d", label: "%D", color: "series2", width: 1.5 },
  ],
  range: { min: 0, max: 100 },
  compute(bars, { length, smoothing, signal }) {
    const high = highest(sourceValues(bars, "high"), length);
    const low = lowest(sourceValues(bars, "low"), length);
    let last = NaN;
    const position = sourceValues(bars, "close").map((close, i) => {
      const range = high[i]! - low[i]!;
      // Without a range there is no position inside it. Like Pine's ta.stoch, repeat the last one.
      if (range > 0) last = (100 * (close - low[i]!)) / range;
      return last;
    });
    const k = sma(position, smoothing);
    return { k, d: sma(k, signal) };
  },
});
