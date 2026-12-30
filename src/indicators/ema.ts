import { defineIndicator, lengthField, sourceField, sourceValues } from "./define";
import { ema } from "./math";

export const emaIndicator = defineIndicator({
  type: "ema",
  name: "Exponential Moving Average",
  shortName: "EMA",
  placement: "overlay",
  params: { length: lengthField(20), source: sourceField() },
  plots: [{ kind: "line", id: "ema", label: "Average", color: "series2", width: 1.5 }],
  compute: (bars, { length, source }) => ({ ema: ema(sourceValues(bars, source), length) }),
});
