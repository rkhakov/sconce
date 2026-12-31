import { defineChartType } from "svechka";

/** The close as a line, shaded up to the highs in one color and down to the lows in the other. */
export const hlcArea = defineChartType({
  type: "hlcArea",
  name: "HLC area",
  icon: '<path d="m3 15 6-5 5 3 7-7"/><path stroke-dasharray="2 2" d="m3 9 6-5 5 3 7-4M3 21l6-5 5 3 7-8"/>',
  options: {
    width: { kind: "number", label: "Width", default: 2, min: 1, max: 8, step: 1 },
  },
  extent: "range",
  paint({ canvas, bars, from, to, theme, options, x, y }) {
    // One bar past each end, so that the lines run off the edges of the pane.
    const first = Math.max(0, from - 1);
    const shown = bars.slice(first, to + 2);
    const trace = (price: "high" | "low" | "close", backwards = false) => {
      const points = shown.map((bar, i) => [x(first + i), y(bar[price])] as const);
      for (const [left, top] of backwards ? points.reverse() : points) canvas.lineTo(left, top);
    };
    for (const [price, color] of [
      ["high", theme.up],
      ["low", theme.down],
    ] as const) {
      canvas.beginPath();
      trace(price);
      trace("close", true);
      canvas.globalAlpha = 0.25;
      canvas.fillStyle = color;
      canvas.fill();
    }
    canvas.globalAlpha = 1;
    canvas.beginPath();
    trace("close");
    canvas.lineWidth = options.width;
    canvas.lineJoin = "round";
    canvas.strokeStyle = theme.text;
    canvas.stroke();
  },
});
