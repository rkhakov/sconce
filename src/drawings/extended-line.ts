import { color, dash, defineDrawing, stroke, width } from "./define";
import { extend } from "./extend";

export const extendedLine = defineDrawing({
  type: "extendedLine",
  name: "Extended line",
  icon: '<circle cx="8.5" cy="15.5" r="2"/><circle cx="15.5" cy="8.5" r="2"/><path d="M3 21l4-4M10 14l4-4M17 7l4-4"/>',
  points: 2,
  style: { color, width, dash },
  shapes: ({ points: [a, b], style, view }) => [
    { kind: "path", points: [extend(b!, a!, view), extend(a!, b!, view)], ...stroke(style) },
  ],
});
