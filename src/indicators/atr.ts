import { defineIndicator, lengthField } from "./define";
import { rma, trueRange } from "./math";

export const atrIndicator = defineIndicator({
  type: "atr",
  name: "Average True Range",
  shortName: "ATR",
  placement: "pane",
  params: { length: lengthField(14) },
  plots: [{ kind: "line", id: "atr", label: "ATR", color: "series8", width: 1.5 }],
  compute: (bars, { length }) => ({ atr: rma(trueRange(bars), length) }),
});
