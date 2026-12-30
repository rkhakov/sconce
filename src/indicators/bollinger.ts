import { defineIndicator, lengthField, sourceField, sourceValues } from "./define";
import { sma, stdev } from "./math";

export const bollingerIndicator = defineIndicator({
  type: "bollinger",
  name: "Bollinger Bands",
  shortName: "BB",
  placement: "overlay",
  params: {
    length: lengthField(20),
    multiplier: { kind: "number", label: "Standard deviations", default: 2, min: 0, step: 0.1 },
    source: sourceField(),
  },
  plots: [
    { kind: "fill", id: "band", label: "Band", between: ["upper", "lower"], color: "series1" },
    { kind: "line", id: "basis", label: "Basis", color: "series2", width: 1.5 },
    { kind: "line", id: "upper", label: "Upper band", color: "series1", width: 1.5 },
    { kind: "line", id: "lower", label: "Lower band", color: "series1", width: 1.5 },
  ],
  compute(bars, { length, multiplier, source }) {
    const values = sourceValues(bars, source);
    const basis = sma(values, length);
    const deviation = stdev(values, length);
    return {
      basis,
      upper: basis.map((value, i) => value + multiplier * deviation[i]!),
      lower: basis.map((value, i) => value - multiplier * deviation[i]!),
    };
  },
});
