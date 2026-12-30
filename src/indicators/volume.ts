import { defineIndicator, lengthField } from "./define";
import { sma } from "./math";
import type { Plot, PlotOutput } from "./types";

const volume: Plot = {
  kind: "histogram",
  id: "volume",
  label: "Volume",
  colors: ["up", "down"],
  opacity: 0.5,
};
const average: Plot = {
  kind: "line",
  id: "average",
  label: "Average",
  color: "series1",
  width: 1.5,
};

export const volumeIndicator = defineIndicator({
  type: "volume",
  name: "Volume",
  shortName: "Vol",
  placement: "overlay",
  params: {
    showAverage: { kind: "boolean", label: "Show average", default: false },
    length: lengthField(20, "Average length"),
  },
  plots: ({ showAverage }) => (showAverage ? [volume, average] : [volume]),
  ownScale: 0.2,
  compact: true,
  compute(bars, { showAverage, length }): Record<string, PlotOutput> {
    const values = new Float64Array(bars.length);
    const colors = new Uint8Array(bars.length);
    bars.forEach((bar, i) => {
      values[i] = bar.volume;
      colors[i] = bar.close >= bar.open ? 0 : 1;
    });
    const histogram = { values, colors };
    return showAverage
      ? { volume: histogram, average: sma(values, length) }
      : { volume: histogram };
  },
});
