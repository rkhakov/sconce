import { defineIndicator, lengthField } from "./define";
import { gaps, rma, trueRange } from "./math";

export const supertrendIndicator = defineIndicator({
  type: "supertrend",
  name: "Supertrend",
  shortName: "Supertrend",
  placement: "overlay",
  params: {
    length: lengthField(10, "ATR length"),
    multiplier: { kind: "number", label: "ATR multiplier", default: 3, min: 0, step: 0.1 },
  },
  plots: [
    { kind: "line", id: "up", label: "Up trend", color: "up", width: 2 },
    { kind: "line", id: "down", label: "Down trend", color: "down", width: 2 },
  ],
  compute(bars, { length, multiplier }) {
    const atr = rma(trueRange(bars), length);
    const up = gaps(bars.length);
    const down = gaps(bars.length);
    let upper = Infinity;
    let lower = -Infinity;
    let rising = false;
    for (let i = length - 1; i < bars.length; i++) {
      const { high, low, close } = bars[i]!;
      const middle = (high + low) / 2;
      const reach = multiplier * atr[i]!;
      // A band only moves towards price, until the previous close has broken through it.
      if (middle + reach < upper || bars[i - 1]!.close > upper) upper = middle + reach;
      if (middle - reach > lower || bars[i - 1]!.close < lower) lower = middle - reach;
      // The first bar with an ATR always counts as falling.
      rising = rising ? close >= lower : i >= length && close > upper;
      if (rising) up[i] = lower;
      else down[i] = upper;
    }
    return { up, down };
  },
});
