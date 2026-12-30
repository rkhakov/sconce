import { defineIndicator, lengthField, sourceValues } from "./define";
import { highest, lowest } from "./math";

export const ichimokuIndicator = defineIndicator({
  type: "ichimoku",
  name: "Ichimoku Cloud",
  shortName: "Ichimoku",
  placement: "overlay",
  params: {
    conversion: lengthField(9, "Conversion line length"),
    base: lengthField(26, "Base line length"),
    span: lengthField(52, "Leading span B length"),
    displacement: lengthField(26, "Displacement"),
  },
  plots({ displacement }) {
    // The current bar counts as the first of the displacement, so 26 moves a line by 25 bars.
    const offset = displacement - 1;
    return [
      {
        kind: "fill",
        id: "cloud",
        label: "Cloud",
        between: ["leadingA", "leadingB"],
        color: "up",
        colorBelow: "down",
      },
      { kind: "line", id: "conversion", label: "Conversion line", color: "series1", width: 1.5 },
      { kind: "line", id: "base", label: "Base line", color: "series8", width: 1.5 },
      {
        kind: "line",
        id: "lagging",
        label: "Lagging span",
        color: "series6",
        width: 1.5,
        offset: -offset,
      },
      { kind: "line", id: "leadingA", label: "Leading span A", color: "up", width: 1.5, offset },
      { kind: "line", id: "leadingB", label: "Leading span B", color: "down", width: 1.5, offset },
    ];
  },
  compute(bars, params) {
    const highs = sourceValues(bars, "high");
    const lows = sourceValues(bars, "low");
    const middle = (length: number): Float64Array => {
      const low = lowest(lows, length);
      return highest(highs, length).map((high, i) => (high + low[i]!) / 2);
    };
    const conversion = middle(params.conversion);
    const base = middle(params.base);
    return {
      conversion,
      base,
      lagging: sourceValues(bars, "close"),
      leadingA: conversion.map((value, i) => (value + base[i]!) / 2),
      leadingB: middle(params.span),
    };
  },
});
