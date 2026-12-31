import { defineIndicator, highest, lowest, sourceValues } from "svechka";

/** The highest high and the lowest low of the last bars, and the line half way between them. */
export const donchian = defineIndicator({
  type: "donchian",
  name: "Donchian Channels",
  shortName: "DC",
  placement: "overlay",
  params: {
    length: { kind: "number", label: "Length", default: 20, min: 1, max: 500, step: 1 },
  },
  plots: [
    { kind: "fill", id: "band", label: "Band", between: ["upper", "lower"], color: "series1" },
    { kind: "line", id: "upper", label: "Upper", color: "series1" },
    { kind: "line", id: "lower", label: "Lower", color: "series1" },
    { kind: "line", id: "middle", label: "Middle", color: "series2", dash: "dashed" },
  ],
  compute(bars, { length }) {
    const upper = highest(sourceValues(bars, "high"), length);
    const lower = lowest(sourceValues(bars, "low"), length);
    return { upper, lower, middle: upper.map((high, i) => (high + lower[i]!) / 2) };
  },
});
