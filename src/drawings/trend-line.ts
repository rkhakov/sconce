import { color, dash, defineDrawing, stroke, width } from "./define";

export const trendLine = defineDrawing({
  type: "trendLine",
  name: "Trend line",
  icon: '<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M6.5 17.5l11-11"/>',
  points: 2,
  style: { color, width, dash },
  shapes: ({ points, style }) => [{ kind: "path", points, ...stroke(style) }],
});
