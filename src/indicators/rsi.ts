import { defineIndicator, lengthField, sourceField, sourceValues } from "./define";
import { rma } from "./math";

export const rsiIndicator = defineIndicator({
  type: "rsi",
  name: "Relative Strength Index",
  shortName: "RSI",
  placement: "pane",
  params: {
    length: lengthField(14),
    source: sourceField(),
    overbought: { kind: "number", label: "Overbought level", default: 70, min: 0, max: 100 },
    oversold: { kind: "number", label: "Oversold level", default: 30, min: 0, max: 100 },
  },
  plots: [
    {
      kind: "level",
      id: "overboughtLevel",
      label: "Overbought",
      value: "overbought",
      color: "muted",
      dash: "dashed",
    },
    {
      kind: "level",
      id: "middleLevel",
      label: "Middle",
      value: 50,
      color: "muted",
      dash: "dotted",
    },
    {
      kind: "level",
      id: "oversoldLevel",
      label: "Oversold",
      value: "oversold",
      color: "muted",
      dash: "dashed",
    },
    { kind: "line", id: "rsi", label: "RSI", color: "series7", width: 1.5 },
  ],
  range: { min: 0, max: 100 },
  compute(bars, { length, source }) {
    const values = sourceValues(bars, source);
    const changes = values.map((value, i) => value - (values[i - 1] ?? NaN));
    const gains = rma(
      changes.map((change) => Math.max(change, 0)),
      length,
    );
    const losses = rma(
      changes.map((change) => Math.max(-change, 0)),
      length,
    );
    return {
      // No losses reads as 100, and so does a price that has not moved at all.
      rsi: gains.map((gain, i) => (losses[i] === 0 ? 100 : 100 - 100 / (1 + gain / losses[i]!))),
    };
  },
});
