import { defineIndicator, lengthField, sourceField, sourceValues } from "./define";
import { ema } from "./math";

export const macdIndicator = defineIndicator({
  type: "macd",
  name: "Moving Average Convergence Divergence",
  shortName: "MACD",
  placement: "pane",
  params: {
    fast: lengthField(12, "Fast length"),
    slow: lengthField(26, "Slow length"),
    signal: lengthField(9, "Signal length"),
    source: sourceField(),
  },
  plots: [
    {
      kind: "histogram",
      id: "histogram",
      label: "Histogram",
      // Rising and falling above zero, then rising and falling below it. Faded: losing momentum.
      colors: ["up", "up/50", "down/50", "down"],
    },
    { kind: "line", id: "macd", label: "MACD", color: "series1", width: 1.5 },
    { kind: "line", id: "signal", label: "Signal", color: "series2", width: 1.5 },
  ],
  compute(bars, params) {
    const values = sourceValues(bars, params.source);
    const slow = ema(values, params.slow);
    const macd = ema(values, params.fast).map((value, i) => value - slow[i]!);
    const signal = ema(macd, params.signal);
    const histogram = macd.map((value, i) => value - signal[i]!);
    const colors = histogram.map((value, i) => {
      const rising = value > histogram[i - 1]!;
      if (value >= 0) return rising ? 0 : 1;
      return rising ? 2 : 3;
    });
    return { macd, signal, histogram: { values: histogram, colors } };
  },
});
