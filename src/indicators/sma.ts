import { defineIndicator, lengthField, sourceField, sourceValues } from "./define";
import { sma } from "./math";

export const smaIndicator = defineIndicator({
  type: "sma",
  name: "Moving Average",
  shortName: "SMA",
  placement: "overlay",
  params: { length: lengthField(20), source: sourceField() },
  plots: [{ kind: "line", id: "sma", label: "Average", color: "series1", width: 1.5 }],
  compute: (bars, { length, source }) => ({ sma: sma(sourceValues(bars, source), length) }),
});
